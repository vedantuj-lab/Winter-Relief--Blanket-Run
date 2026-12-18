# System Architecture — WINTER RELIEF

## Overview

WINTER RELIEF uses a modular TypeScript architecture designed to run seamlessly in local development (Express + Vite SPA on port `3000`) while mapping 1:1 to a serverless AWS production topology (Amplify, API Gateway HTTP API, AWS Lambda, Cognito, DynamoDB, S3, SNS, and CloudWatch).

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          Frontend (React 19 + Vite)                     │
│  Landing · Role Login/Register · 6 Role Dashboards · MapLibre · Network │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ HTTPS / Fetch (Bearer + HttpOnly Cookie)
┌───────────────────────────────────▼─────────────────────────────────────┐
│        API Layer: Express (server.ts) / AWS Lambda (lambdaAdapter.ts)   │
│  Origin CSRF Check · Zod Validation · Auth Middleware · RBAC Policies   │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │
┌───────────────────────────────────▼─────────────────────────────────────┐
│                         Domain Service Layer                            │
│  AuthService · OrganisationService · DonationService · InventoryService │
│  ShelterRequestService · NeedEquityEngine · AllocationService           │
│  TransferService · VolunteerAndHandoverService · AnalyticsAndMapService │
└─────────┬───────────────────────────────────────────────┬───────────────┘
          │ Atomic Read-Check-Write                       │ AWS SDK v3 Adapters
┌─────────▼──────────────────────────┐    ┌───────────────▼───────────────┐
│ TransactionalStore                 │    │ Cognito · DynamoDB · S3 · SNS   │
│ (.data/winter-relief-db.json)      │    │ (Reports LOCAL_DEV_ADAPTER    │
│ Mirrors TransactWriteItems lock    │    │  honestly when unconfigured)    │
└────────────────────────────────────┘    └───────────────────────────────┘
```

## Runtime Modes: Local Dev Adapter vs AWS SDK v3

The system inspects environment configuration in `backend/src/services/awsClients.ts` (`getAwsIntegrationStatus()`) and exposes live readiness via `GET /api/system/aws-status` without leaking credentials:

| Service | Local Development Mode | Production AWS Mode |
| --- | --- | --- |
| Authentication | `scryptSync` + HMAC-SHA256 `wr_session` cookie / memory Bearer | Amazon Cognito User Pool (`@aws-sdk/client-cognito-identity-provider`) |
| Persistence | `TransactionalStore` (serialized mutex + deep-clone rollback) | Amazon DynamoDB (`@aws-sdk/lib-dynamodb`) |
| Media Uploads | `LOCAL_DEV_ADAPTER` attachment descriptor | Private Amazon S3 (`@aws-sdk/client-s3`) |
| Notifications | In-app `NotificationRecord` ledger | Amazon SNS (`@aws-sdk/client-sns`) + in-app ledger |
| Compute | Express `server.ts` on port `3000` | AWS API Gateway HTTP API + AWS Lambda (`lambdaAdapter.ts`) |

## Core Workflow Engines

1. **Physical Receipt & Quality Inspection (`DonationService`)**
   - Pledges start as `PLEDGED` or `SCHEDULED` with `receivedQuantity: 0`.
   - Receiving captures physical count and any pledge-to-receipt discrepancy.
   - Inspection evaluates category checklists; only `ACCEPTED` (`READY`) units enter `availableQuantity`. `REJECTED` units are isolated into `REJECTED_QUARANTINE` lots with `availableQuantity: 0`.
2. **Explainable Need Equity Engine (`NeedEquityEngine`)**
   - Evaluates active requests from `VERIFIED` shelters.
   - Sorts strictly by urgency (`URGENT` → `HIGH` → `NORMAL`), waiting duration (`createdAt`), unmet quantity, and deterministic ID.
   - Produces transparent `explanation` strings and structured factor objects.
3. **Concurrency-Safe Reservation (`AllocationService`)**
   - Serialized transaction prevents race conditions on `availableQuantity` and `remainingQuantity`.
   - Supports `Idempotency-Key` headers stored with 24-hour TTL.
   - Overrides require a written `overrideReason` (≥5 chars) recorded in `AuditEventRecord`.
4. **Change-Aware Redistribution (`ShelterRequestService` + `AllocationService`)**
   - Triggered automatically when a shelter reduces `requiredQuantity` on `PATCH /api/shelter-requests/:id`.
   - Protects `IN_TRANSIT`, `PICKUP_CONFIRMED`, and `DELIVERED` allocations.
   - Recommends reallocating un-dispatched excess to the highest-priority compatible verified shelter.
