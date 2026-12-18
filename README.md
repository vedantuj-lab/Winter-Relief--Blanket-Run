# WINTER RELIEF — *Blanket Run*

> **Every Donation Counts. Every Winter Need Matters.**

**Hackathon:** WeMakeDevs × AWS Winter Hacks 2026  
**Team:** **Tech Dynamites** — **Vedant Dalvi** (Team Leader) & **Prince Gupta** (Team Member)  
**License:** Apache-2.0 (see [LICENSE](LICENSE))

**Winter Relief (*Blanket Run*)** is a full-stack, AWS-serverless humanitarian logistics platform that coordinates winter-essential donations, physical receiving, quality inspection, batch inventory control, shelter need prioritisation, volunteer last-mile delivery, one-time handover verification, and inter-organisation supply transfers across donors, shelters, collection centres, NGOs, volunteers, and platform administrators.

---

## Table of Contents

1. [Problem Statement & Solution Principles](#1-problem-statement--solution-principles)
2. [Technology Stack](#2-technology-stack)
3. [System Architecture](#3-system-architecture)
4. [AWS Serverless Infrastructure](#4-aws-serverless-infrastructure)
5. [User Roles, Portals & Application Routes](#5-user-roles-portals--application-routes)
6. [Core Workflows & Business Invariants](#6-core-workflows--business-invariants)
7. [API Surface Reference](#7-api-surface-reference)
8. [Repository Structure](#8-repository-structure)
9. [Local Development Setup & Demo Accounts](#9-local-development-setup--demo-accounts)
10. [Environment Variables](#10-environment-variables)
11. [AWS SAM & Amplify Deployment](#11-aws-sam--amplify-deployment)
12. [Automated Testing & Verification](#12-automated-testing--verification)
13. [Documentation Index](#13-documentation-index)

---

## 1. Problem Statement & Solution Principles

Informal winter relief drives frequently break down between donor goodwill and shelter delivery:

| Operational Gap | How Winter Relief Solves It |
| :--- | :--- |
| **Unverified pledges treated as live inventory** | Pledged donations remain `PLEDGED` until physically received at a collection centre and approved through a quality inspection checklist; only `READY` items enter allocatable inventory, while damaged items are quarantined as `REJECTED_QUARANTINE` with `availableQuantity: 0`. |
| **Double-allocation / negative stock under concurrency** | Allocations run inside atomic transactions (`DynamoDB TransactWriteCommand` with optimistic `version` + `availableQuantity` conditions, mirrored by the local serialized transactional store) with `Idempotency-Key` replay protection. |
| **Opaque shelter prioritisation** | The deterministic **Need Equity Engine** ranks verified shelters by urgency (`CRITICAL`/`URGENT` → `HIGH` → `MEDIUM`/`NORMAL`), longest waiting time, unmet demand, and item/size compatibility—with human-readable explanations and audited manual overrides. |
| **Idle stock when shelter requirements change** | **Change-Aware Redistribution** protects `PICKUP_CONFIRMED` / `IN_TRANSIT` / `DELIVERED` stock and surfaces verified reallocation recommendations when un-dispatched shelter needs shrink or cancel. |
| **Unconfirmed last-mile handovers & donor address exposure** | Deliveries are confirmed with **SHA-256 hashed, 8-character, single-use, expiring handover codes**; private donor home addresses are never exposed on public operational maps. |
| **Unreconciled inter-organisation transfers** | Partner transfers enforce `PRIVATE` / `APPROVED_PARTNERS` / `ALL_VERIFIED` / `ADMIN_ONLY` visibility, formal approval/dispatch/receipt, and `RECONCILIATION_REQUIRED` discrepancy resolution preserving original counts. |

---

## 2. Technology Stack

- **Frontend:** React 19, TypeScript, Vite 8, React Router v7, Tailwind CSS v4, Framer Motion, Lucide React, MapLibre GL JS (with built-in offline vector fallback), `vite-plugin-pwa`.
- **Backend / API:** Node.js 22+, TypeScript, Express 4 (local unified server), AWS Lambda handlers (`@types/aws-lambda`, bundled via `esbuild`), Zod v4 schema validation.
- **AWS SDK v3 & Infrastructure as Code:**
  - `@aws-sdk/client-cognito-identity-provider` (User authentication, email confirmation, password reset, admin provisioning)
  - `@aws-sdk/client-dynamodb` & `@aws-sdk/lib-dynamodb` (18 persistent tables + `TransactWriteCommand`)
  - `@aws-sdk/client-s3` & `@aws-sdk/s3-request-presigner` (Private AES-256 bucket presigned `PUT` and authorized `GET`)
  - `@aws-sdk/client-sns` (Operational event publishing)
  - AWS SAM (`/template.yaml` and `/infrastructure/template.yaml`) + AWS Amplify Hosting (`/amplify.yml`)

---

## 3. System Architecture

Winter Relief runs cleanly in two symmetrical modes backed by the same domain services (`backend/src/services/*.ts`), Zod validators, RBAC policies, and transactional store abstraction:

1. **AWS Serverless Production Mode:**
   - **Frontend SPA** hosted on **AWS Amplify Hosting** (`/amplify.yml`), communicating with **Amazon API Gateway HTTP API** (`VITE_API_BASE_URL`).
   - **API Gateway HTTP API** validates JWTs via `CognitoJwtAuthorizer` and invokes **9 logically separated AWS Lambda functions** (`backend/dist/handlers/*.mjs`).
   - **Transactional Store** detects AWS credentials/region and persists all state atomically into **18 Amazon DynamoDB tables** via `TransactWriteCommand`, stores donation photos in a private **Amazon S3** bucket, emits redacted JSON logs to **Amazon CloudWatch Logs**, and publishes alerts to **Amazon SNS**.
2. **Local Full-Stack Development Mode:**
   - `server.ts` serves the Express `/api/*` router (`backend/src/routes/apiRouter.ts`) alongside the Vite dev middleware on port `3000`.
   - When AWS credentials/IDs are unset, `TransactionalStore` persists transactions atomically to `.data/winter-relief-db.json` and `authService` / `awsClients` use local scrypt + HMAC-SHA256 / local adapter fallbacks transparently without fabricating cloud telemetry (`GET /api/system/aws-status` accurately reports `AWS_SDK_V3` vs `LOCAL_DEV_ADAPTER`).

---

## 4. AWS Serverless Infrastructure

Defined in `/template.yaml` (synced with `/infrastructure/template.yaml`):

### Amazon Cognito
- **`WinterReliefUserPool` & `WinterReliefUserPoolClient`**: Email-verified sign-up, strong password policy, `custom:role` & `custom:organisationId` attributes, and `ALLOW_USER_PASSWORD_AUTH`, `ALLOW_USER_SRP_AUTH`, and `ALLOW_REFRESH_TOKEN_AUTH` flows.
- Backend verifies Cognito RS256 JWTs directly against the User Pool JWKS endpoint (`backend/src/services/cognitoProvider.ts`) and **always** resolves authoritative role and organisation membership from the database (`backend/src/middleware/auth.ts`), rejecting any client-side role spoofing.

### Amazon API Gateway HTTP API & 9 Separated Lambda Functions
| Lambda Function | Handler (`backend/src/handlers/`) | Responsibilities |
| :--- | :--- | :--- |
| `AuthAndProfileFunction` | `authAndProfileHandler.ts` | Health, AWS status, public snapshot/locations/centres, auth lifecycle (`register`, `verify`, `login`, `refresh`, `logout`, `forgot-password`, `reset-password`, `bootstrap-admin`), `/users/me`, admin `/users` |
| `DonationsFunction` | `donationsHandler.ts` | Donor pledges, physical receiving, quality inspection split (`READY` / `CONDITIONAL` / `REJECTED`) |
| `InventoryFunction` | `inventoryHandler.ts` | Inventory lot listing, lot detail, immutable stock movement ledger |
| `ShelterRequestsFunction` | `shelterRequestsHandler.ts` | Shelter requirement creation, listing, urgency/quantity updates (triggering redistribution checks) |
| `AllocationsFunction` | `allocationsHandler.ts` | Need Equity Engine recommendations, atomic `Idempotency-Key` reservations, allocation release, change-aware redistributions |
| `TransfersFunction` | `transfersHandler.ts` | Partner network visibility, inter-organisation transfer lifecycle (request, approve, dispatch, receive, discrepancy reconciliation) |
| `VolunteerAndHandoverFunction` | `volunteerAndHandoverHandler.ts` | Volunteer task acceptance, decline (reopening task), pickup/transit transitions, 8-char handover code issuance & verification |
| `AdminAndAuditFunction` | `adminAndAuditHandler.ts` | Organisation onboarding/verification, collection centres, operational map, notifications, analytics, audit logs, gated demo seed controls |
| `UploadsFunction` | `uploadsHandler.ts` | Non-PII presigned S3 upload preparation & ownership-verified view URLs |

### Amazon DynamoDB (18 Persistent Tables)
All tables use `PAY_PER_REQUEST` billing, named `winter-relief-<EnvironmentName>-<suffix>` (matching `DYNAMO_TABLES` in `backend/src/repositories/dynamoRepository.ts`):

1. `users` (`userId`, GSI `EmailIndex`)
2. `organisations` (`organisationId`)
3. `memberships` (`membershipId`, GSI `OrgMembersIndex`)
4. `centres` (`centreId`, GSI `OrgCentresIndex`)
5. `donations` (`donationId`, GSI `DonorDonationsIndex`, `CentreDonationsIndex`)
6. `inspections` (`inspectionId`)
7. `inventory-lots` (`lotId`, GSI `OrgInventoryIndex`) — conditional optimistic locking `#ver = :expectedVersion AND #avail = :expectedPrevAvail` + non-negative validation
8. `inventory-movements` (`movementId`, GSI `LotMovementsIndex`)
9. `shelter-requests` (`requestId`, GSI `ShelterRequestsIndex`) — conditional optimistic locking `#ver = :expectedVersion`
10. `allocations` (`allocationId`)
11. `redistributions` (`recommendationId`)
12. `volunteer-tasks` (`taskId`, GSI `VolunteerTasksIndex`)
13. `handover-events` (`handoverId`)
14. `transfers` (`transferId`)
15. `discrepancies` (`discrepancyId`)
16. `audit-events` (`auditId`, GSI `OrgAuditIndex`)
17. `notifications` (`notificationId`)
18. `idempotency` (`idempotencyKey`) — `attribute_not_exists(idempotencyKey)` atomic guard + `expiresAtEpoch` DynamoDB TTL

### Amazon S3, CloudWatch & SNS
- **Amazon S3 (`DonationMediaBucket`)**: `BlockPublicAccess: ALL`, `AES256` default encryption, non-PII object keys (`donations/YYYY/MM/<uuid>.<ext>`), strict `image/jpeg | image/png | image/webp` allowlist, 5 MB limit, 180s presigned `PUT`, and authorization-checked 120s presigned `GET` (donor owner, target centre/org staff, or Platform Admin).
- **Amazon CloudWatch**: Dedicated 90-day `AWS::Logs::LogGroup` per Lambda function, automatic redaction of passwords, tokens, cookies, hashes, OTPs, and `privatePickupAddress` (`backend/src/utils/logger.ts`), metric filters (`AuthFailures`, `InventoryReservationFailures`, `TransferFailures`, `HandoverFailures` matching `HANDOVER_VERIFICATION_FAILURE`), and alarms (`Api5xxAlarm`, `AuthFailureSpikeAlarm`).
- **Amazon SNS (`ReliefNotificationsTopic`)**: Publishes critical operational notifications and CloudWatch alarm triggers.

---

## 5. User Roles, Portals & Application Routes

| Route | Role(s) Allowed | Purpose |
| :--- | :--- | :--- |
| `/` | Public | Humanitarian landing page with live non-PII operational snapshot (`GET /api/public/snapshot`) |
| `/login` | Public | Role-aware sign-in portal, Cognito email verification prompt, one-time initial Platform Admin bootstrap, and demo quick-fill (only when `DEMO_MODE=true`) |
| `/register` | Public | Multi-step registration for `DONOR`, `SHELTER`, `COLLECTION_MANAGER`, `ORGANISATION_ADMIN` / `NGO_ADMIN`, and `VOLUNTEER` (`PLATFORM_ADMIN` is excluded from public registration) |
| `/verify-email` | Public | Email verification code confirmation |
| `/forgot-password` | Public | Password reset request & confirmation flow |
| `/map` | Public / Authenticated | Interactive MapLibre logistics map showing verified hubs/shelters and unmet needs (donor street addresses never shown) |
| `/network` | `SHELTER`, `COLLECTION_MANAGER`, `ORGANISATION_ADMIN`, `NGO_ADMIN`, `PLATFORM_ADMIN` | Partner directory, stock sharing controls, inter-organisation transfer requests, and discrepancy reconciliation |
| `/analytics` | All roles except `DONOR` | Fulfilment rate, category supply-vs-need breakdown, waiting hours, and transfer success/discrepancy metrics |
| `/dashboard/donor` | `DONOR` | Submit winter pledges, upload item photographs, and track pledge → inspection → delivery progress |
| `/dashboard/shelter` | `SHELTER` | Submit urgent/normal winter requests, view ranked recommendations, issue 8-char handover codes, and confirm deliveries |
| `/dashboard/collection-centre` | `COLLECTION_MANAGER` | Receive pledges, execute quality inspection splits, inspect inventory & movements, allocate via Need Equity Engine, and manage transfers |
| `/dashboard/volunteer` | `VOLUNTEER` | Toggle availability, accept/decline assignments, confirm pickup & transit, and verify handovers |
| `/dashboard/organisation` | `ORGANISATION_ADMIN` / `NGO_ADMIN` | Manage centres, invite staff, set partner sharing visibility, and coordinate organisation inventory & transfers |
| `/dashboard/admin` | `PLATFORM_ADMIN` | Verify organisations, review allocation overrides & redistributions, reconcile discrepancies, inspect audit logs, and manage demo data |

---

## 6. Core Workflows & Business Invariants

1. **Donation Lifecycle (`PLEDGED` → `RECEIVED` → `INSPECTED` → `ALLOCATED` → `DELIVERED`):**
   - Pledged items never contribute to `availableQuantity`.
   - Physical receiving captures actual arrival counts and logs any pledge-vs-received discrepancy.
   - Inspection enforces `acceptedQuantity + conditionalQuantity + rejectedQuantity === receivedQuantity` and logs category-specific checklist criteria. `READY` units enter allocatable stock; `REJECTED` units are quarantined (`REJECTED_QUARANTINE`, `availableQuantity: 0`).
2. **Need Equity Engine & Atomic Allocation:**
   - Eligible requests from `VERIFIED` shelters are deterministically ranked: Urgency → Longest wait (`createdAt`) → Highest `remainingQuantity` → Deterministic ID.
   - Coordinator overrides require a written reason (minimum 5 characters) stored permanently in `audit-events`.
   - `POST /api/allocations` supports `Idempotency-Key` headers (returning HTTP `200` with `idempotentReplay: true` on safe retries without double-decrementing inventory).
3. **Change-Aware Redistribution:**
   - Reducing a shelter's `requiredQuantity` never affects `PICKUP_CONFIRMED`, `IN_TRANSIT`, or `DELIVERED` allocations. Excess un-dispatched `RESERVED` / `PICKUP_SCHEDULED` quantities create `RedistributionRecommendation` records for admin approval (`POST /api/redistributions/:id/approve`).
4. **Volunteer Dispatch & One-Time Handover Codes:**
   - Volunteers enforce availability and `maxActiveAssignments` limits. Declining a task reopens it to `AVAILABLE` while preserving `declineHistory`.
   - Handover verification requires a valid, unexpired, unused 8-character alphanumeric code compared via SHA-256 hash. Reuse returns `409 Conflict` and logs `HANDOVER_VERIFICATION_FAILURE`.
5. **Inter-Organisation Transfers:**
   - Flow: `REQUESTED` → `APPROVED` / `REJECTED` → `DISPATCHED` → `COMPLETED` (or `RECONCILIATION_REQUIRED` when received quantity differs from dispatched quantity, creating an open `TransferDiscrepancy` resolved only via audited reconciliation).

---

## 7. API Surface Reference

All endpoints are mounted under `/api` (documented in detail in [docs/api/REST_API.md](docs/api/REST_API.md)):

- **Public & System:** `GET /health`, `GET /system/aws-status`, `GET /public/snapshot`, `GET /public/locations`, `GET /public/organisations`, `GET /public/centres`
- **Auth & Profile:** `GET /auth/session`, `POST /auth/bootstrap-admin`, `POST /auth/register`, `POST /auth/verify`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `GET|PATCH /users/me`, `GET /users`
- **Organisations & Centres:** `GET|POST /organisations`, `GET|PATCH /organisations/:id`, `PATCH /organisations/:id/verify`, `POST /organisations/:id/members`, `GET|POST /centres`, `GET /centres/:id`
- **Uploads (S3):** `POST /uploads/prepare`, `GET /uploads/view?key=...`
- **Donations & Inventory:** `GET|POST /donations`, `GET /donations/:id`, `POST /donations/:id/receive`, `POST /donations/:id/inspect`, `GET /inventory`, `GET /inventory/:id`, `GET /inventory/movements`, `GET /inventory/:id/movements`
- **Requests, Allocations & Redistributions:** `GET|POST /shelter-requests`, `PATCH /shelter-requests/:id`, `GET /allocations/recommendations`, `GET|POST /allocations`, `GET /allocations/:id`, `POST /allocations/:id/release`, `GET|POST /redistributions/recommendations`, `POST /redistributions/:id/approve`
- **Transfers & Network:** `GET /organisation-network`, `GET|POST /transfers` (and `/organisation-transfers`), `POST /transfers/:id/approve`, `POST /transfers/:id/dispatch`, `POST /transfers/:id/receive`, `POST /transfers/:id/reconcile`
- **Volunteer & Handover:** `GET /volunteer/tasks`, `POST /volunteer/tasks/:id/{accept,decline,pickup,transit,complete}`, `POST /handovers/issue-code/:taskId`, `POST /handovers/verify`, `GET /handovers/:id`
- **Analytics, Map, Notifications & Admin:** `GET /maps/locations`, `GET /notifications`, `PATCH /notifications/:id/read`, `GET /analytics/{overview,inventory,fulfilment,organisations}`, `GET /audit-events`, `GET /admin/organisations`, `PATCH /admin/organisations/:id/verify`, `GET /admin/analytics`, `GET /admin/audit`, `POST|DELETE /admin/demo-seed`

---

## 8. Repository Structure

```text
├── README.md                          # Complete solution documentation
├── template.yaml                      # Root AWS SAM template (Cognito, API GW, 9 Lambdas, 18 DDB tables, S3, CW, SNS)
├── amplify.yml                        # AWS Amplify Hosting build & security headers config
├── server.ts                          # Express + Vite unified local runtime (port 3000)
├── package.json                       # Build, test, seed, and Lambda bundling scripts
├── .env.example                       # Documented environment variable template
├── backend/
│   └── src/
│       ├── handlers/                  # 9 separated AWS Lambda entry points + shared API GW adapter
│       ├── middleware/                # Cognito JWKS / HMAC JWT verification & RBAC middleware
│       ├── models/                    # Canonical TypeScript domain models & state schemas
│       ├── policies/                  # Server-side role & organisation isolation policies
│       ├── repositories/              # TransactionalStore + DynamoDB TransactWriteItems adapter
│       ├── routes/                    # Express /api router (local runtime parity with Lambda handlers)
│       ├── seed/                      # Interconnected Mumbai demo dataset & Cognito/DDB seeder
│       ├── services/                  # Auth, Cognito, AWS clients, Need Equity Engine, core logistics services
│       ├── utils/                     # Errors, SHA-256 helpers, CloudWatch PII-redacted structured logger
│       └── validators/                # Zod v4 request validation schemas
├── src/
│   ├── App.tsx                        # Protected role-based routing
│   ├── components/ui/                 # Brand logo, layout shell, status badges, skeletons, toasts
│   ├── contexts/                      # AuthContext & OfflineContext (read cache)
│   ├── pages/                         # Landing, Auth flows, Map, Network, Analytics
│   │   └── dashboards/                # Donor, Shelter, CollectionCentre, Volunteer, OrgAdmin, PlatformAdmin
│   ├── services/                      # apiClient with bearer/cookie/idempotency support
│   └── types/                         # Frontend TypeScript domain types
├── infrastructure/
│   ├── template.yaml                  # Synced AWS SAM template
│   └── policies/                      # Reference least-privilege Lambda IAM execution policy
├── docs/                              # Architecture, DynamoDB, API, Security, Deployment, Testing guides
└── tests/
    ├── unit/                          # Business invariants, RBAC, DynamoDB diff, S3, CloudWatch redaction
    ├── integration/                   # Express HTTP API & all 9 Lambda handler integration tests
    └── concurrency/                   # Concurrent atomic reservation & negative-stock prevention tests
```

---

## 9. Local Development Setup & Demo Accounts

### Prerequisites
- **Node.js 22+** (Node 20+ supported)
- **npm**

### Quick Start
```bash
# 1. Install dependencies
npm install

# 2. Seed interconnected Mumbai demo dataset (writes to .data/winter-relief-db.json locally)
npm run seed

# 3. Start unified Express + Vite server on http://localhost:3000
npm run dev
```

### Seeded Demo Accounts (`DEMO_MODE=true` only)
> Demo accounts are strictly blocked when `DEMO_MODE=false`. Use the **Demo Accounts** drawer on `/login` or sign in directly with these credentials:

| Portal / Role | Email | Password |
| :--- | :--- | :--- |
| **Donor** (`DONOR`) | `donor@winterrelief.demo` | `Donor@2026Demo` |
| **Shelter / NGO** (`SHELTER`) | `shelter@winterrelief.demo` | `Shelter@2026Demo` |
| **Operations** (`COLLECTION_MANAGER`) | `operations@winterrelief.demo` | `Operations@2026Demo` |
| **Volunteer** (`VOLUNTEER`) | `volunteer@winterrelief.demo` | `Volunteer@2026Demo` |
| **Platform Administrator** (`PLATFORM_ADMIN`) | `admin@winterrelief.demo` | `Admin@2026Demo` |

To reset or remove demo data cleanly in local development:
- From the Platform Administrator dashboard (`System & Sample Data` tab) call **Clear Sample Data** / **Load Sample Data** (`DELETE` / `POST /api/admin/demo-seed`), or delete `.data/winter-relief-db.json` and run `npm run seed`.

---

## 10. Environment Variables

Copy `.env.example` to `.env` for custom local or AWS runs (never commit real secrets):

| Variable | Required In | Purpose |
| :--- | :--- | :--- |
| `PORT` | Local / Server | Dev server port (must be `3000` in AI Studio / default Express) |
| `APP_URL`, `APP_ORIGIN_URL` | All | Origin URL for CORS and secure cookie flags |
| `VITE_API_BASE_URL` | Frontend | `/api` locally; `<ApiEndpointUrl>/api` on AWS Amplify Hosting |
| `SESSION_SECRET` | Local / Non-Cognito | HMAC-SHA256 signing key (ephemeral random key generated if unset locally) |
| `PLATFORM_ADMIN_PASSCODE` | Optional Prod | Passcode guarding `POST /api/auth/bootstrap-admin` |
| `DEMO_MODE` | All | `true` for demo/local environments; set `false` in production |
| `AWS_REGION` | AWS Mode | Target AWS region (e.g., `ap-south-1`) |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Local→AWS CLI/Seed | Credentials when seeding or connecting locally to AWS (unused inside IAM-roled Lambdas) |
| `DYNAMODB_TABLE_PREFIX` | AWS Mode | Prefix for the 18 DynamoDB tables (e.g., `winter-relief-prod`) |
| `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID` | AWS Mode | Amazon Cognito User Pool and App Client IDs |
| `S3_BUCKET_NAME` | AWS Mode | Private `DonationMediaBucket` name |
| `SNS_TOPIC_ARN` | AWS Mode | `ReliefNotificationsTopic` ARN |
| `VITE_MAP_STYLE_URL`, `VITE_MAP_API_KEY` | Optional | Optional external MapLibre tile style; built-in vector fallback activates automatically if unset |

---

## 11. AWS SAM & Amplify Deployment

Prerequisites: **AWS CLI v2**, **AWS SAM CLI**, and **Node.js 22+**.

```bash
# 1. Install dependencies & bundle all 9 Lambda handlers + frontend
npm ci
npm run build:lambdas
npm run build

# 2. Validate SAM template
sam validate --template-file template.yaml --lint

# 3. Deploy Serverless Backend Stack
sam deploy \
  --template-file template.yaml \
  --stack-name winter-relief-prod \
  --parameter-overrides EnvironmentName=prod AppOriginUrl=https://main.your-amplify-domain.amplifyapp.com DemoMode=false \
  --capabilities CAPABILITY_IAM \
  --resolve-s3
```

Post-deployment steps:
1. Connect the repository in **AWS Amplify Hosting** (`/amplify.yml`) and set `VITE_API_BASE_URL=<ApiEndpointUrl>/api`.
2. Update SAM `AppOriginUrl` to the deployed Amplify HTTPS domain so API Gateway and S3 CORS permit only your frontend origin.
3. Confirm email/SMS subscriptions on **Amazon SNS** topic `winter-relief-notifications-prod`.
4. For staging/demo stacks (`DemoMode=true`), export `AWS_REGION`, `DYNAMODB_TABLE_PREFIX`, `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, and `DEMO_MODE=true`, then run `npm run seed`.

See [docs/deployment/AWS_DEPLOYMENT.md](docs/deployment/AWS_DEPLOYMENT.md) for the complete deployment runbook.

---

## 12. Automated Testing & Verification

| Command | Description |
| :--- | :--- |
| `npm test` | Runs unit (`awsAdapters`, `winterRelief.acceptance`), HTTP integration (`apiRoutes`, `lambdaHandlers` across all 9 Lambdas), and concurrency (`atomicReservation`) test suites |
| `npm run lint` | Runs TypeScript strict type-checking (`tsc --noEmit`) across frontend and backend |
| `npm run build` | Builds the production Vite SPA bundle into `dist/` |
| `npm run build:lambdas` | Bundles all 9 AWS Lambda handlers + adapter into `backend/dist/handlers/*.mjs` via `esbuild` |

---

## 13. Documentation Index

- [Architecture Overview](docs/architecture/ARCHITECTURE.md)
- [DynamoDB Schema & Access Patterns](docs/database/DYNAMODB_DESIGN.md)
- [REST API Reference](docs/api/REST_API.md)
- [Security & Governance](docs/security/SECURITY.md)
- [AWS SAM Deployment Guide](docs/deployment/AWS_DEPLOYMENT.md)
- [Testing & Acceptance Matrix](docs/testing/TESTING.md)
- [Contributing Guidelines](CONTRIBUTING.md)
- [License](LICENSE)
