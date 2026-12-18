# REST API Reference — WINTER RELIEF

Base path: `/api`  
Authentication: `Authorization: Bearer <token>` header or `wr_session` HttpOnly cookie.

---

## System & Public Endpoints

- `GET /api/health` — Service health check (`{ status: "ok", service: "winter-relief-api", timestamp }`).
- `GET /api/system/aws-status` — Honest AWS SDK v3 vs `LOCAL_DEV_ADAPTER` status and `platformAdminClaimRequired` boolean (zero secrets exposed).
- `GET /api/public/snapshot` — Public non-PII live operational counts (`containsDemoData`, verified orgs, available/delivered units, active requests).
- `GET /api/public/locations` — Public map nodes (private donor street addresses strictly omitted).
- `GET /api/public/organisations` — Verified organisation directory.
- `GET /api/public/centres` — Verified collection centres.

## Authentication & Users

- `POST /api/auth/bootstrap-admin` — One-time initial `PLATFORM_ADMIN` claim (locked once an admin exists unless `PLATFORM_ADMIN_PASSCODE` is configured).
- `POST /api/auth/register` — Public registration for `DONOR`, `SHELTER`, `COLLECTION_MANAGER`, `VOLUNTEER`, or `ORGANISATION_ADMIN` (`PLATFORM_ADMIN` rejected).
- `POST /api/auth/verify` — Verifies 6-digit email verification code and issues session token.
- `POST /api/auth/login` — Email/password login enforcing `selectedRole` mismatch check (`403` on mismatch).
- `POST /api/auth/logout` — Clears `wr_session` cookie.
- `POST /api/auth/forgot-password` — Issues 15-minute password reset code.
- `POST /api/auth/reset-password` — Resets password with verification code.
- `GET /api/users/me` — Returns authenticated user and linked organisation.
- `PATCH /api/users/me` — Updates profile and volunteer availability/capacity fields.
- `GET /api/users` — `[PLATFORM_ADMIN]` Lists all platform users (sanitized, no password hashes).

## Organisations & Collection Centres

- `POST /api/organisations` — Creates organisation record (auto-verified only by `PLATFORM_ADMIN`, otherwise `PENDING`).
- `GET /api/organisations` — Lists visible organisations.
- `GET /api/organisations/:id` — Returns organisation details, centres, and authorised members.
- `PATCH /api/organisations/:id` — Updates description, contacts, `sharingVisibility`, and `approvedPartnerIds`.
- `PATCH /api/organisations/:id/verify` — `[PLATFORM_ADMIN]` Approves (`VERIFIED`) or rejects (`REJECTED`) pending organisation.
- `POST /api/organisations/:id/members` — `[ORGANISATION_ADMIN / PLATFORM_ADMIN]` Adds member to organisation.
- `POST /api/centres` — `[COLLECTION_MANAGER / ORGANISATION_ADMIN / PLATFORM_ADMIN]` Registers collection centre.
- `GET /api/centres` — Lists collection centres.
- `GET /api/centres/:id` — Returns single collection centre.
- `POST /api/uploads/prepare` — Prepares S3 upload descriptor (or `LOCAL_DEV_ADAPTER` attachment metadata).

## Donations & Quality Inspection

- `POST /api/donations` — `[DONOR / PLATFORM_ADMIN]` Submits donation pledge (`PLEDGED` or `SCHEDULED`).
- `GET /api/donations` — Lists role-scoped donations with private donor pickup address redacted for unrelated viewers.
- `GET /api/donations/:id` — Returns donation details and inspection records.
- `POST /api/donations/:id/receive` — `[COLLECTION_MANAGER / ORGANISATION_ADMIN / PLATFORM_ADMIN]` Records physical receipt quantity and pledge discrepancy.
- `POST /api/donations/:id/inspect` — `[COLLECTION_MANAGER / ORGANISATION_ADMIN / PLATFORM_ADMIN]` Submits mandatory inspection checklist; splits `acceptedQuantity` (`READY`), `conditionalQuantity`, and `rejectedQuantity` (`REJECTED_QUARANTINE`).

## Inventory & Ledger

- `GET /api/inventory` — Filters `READY` (and optionally quarantined) lots with sharing visibility enforcement; rejects `DONOR`.
- `GET /api/inventory/movements/all` — Lists organisation-scoped stock movement ledger.
- `GET /api/inventory/:id` — Returns inventory lot detail and movement history.
- `GET /api/inventory/:id/movements` — Returns movement records for a single lot.

## Shelter Requests & Need Equity Engine

- `POST /api/shelter-requests` — `[SHELTER / ORGANISATION_ADMIN / PLATFORM_ADMIN]` Submits verified shelter demand.
- `GET /api/shelter-requests` — Lists shelter requests.
- `GET /api/shelter-requests/:id` — Returns shelter request and linked allocations.
- `PATCH /api/shelter-requests/:id` — Updates requirement; decreasing `requiredQuantity` triggers Change-Aware Redistribution evaluation.
- `GET /api/allocations/recommendations` — Returns ranked, explainable Need Equity Engine recommendations.

## Atomic Allocations & Change-Aware Redistribution

- `GET /api/allocations` — Lists role/organisation-scoped allocations.
- `POST /api/allocations` — Reserves stock atomically (supports `Idempotency-Key` header and mandatory `overrideReason` when `wasOverride: true`).
- `GET /api/allocations/:id` — Returns single allocation.
- `POST /api/allocations/:id/release` — `[ORGANISATION_ADMIN / PLATFORM_ADMIN]` Releases un-dispatched allocation back to available stock.
- `GET /api/redistributions/recommendations` — Lists Change-Aware Redistribution recommendations.
- `POST /api/redistributions` — Returns current redistribution recommendations.
- `POST /api/redistributions/:id/approve` — `[ORGANISATION_ADMIN / PLATFORM_ADMIN]` Approves or rejects a redistribution recommendation.

## Inter-Organisation Coordination

- `GET /api/organisation-network` — Returns verified partner organisations, shared lots, centres, and open needs.
- `GET /api/organisation-transfers` — Lists transfers and discrepancy records.
- `POST /api/organisation-transfers` — Requests stock transfer from a verified partner lot.
- `GET /api/organisation-transfers/:id` — Returns transfer detail.
- `POST /api/organisation-transfers/:id/approve` — Source organisation approves (and atomically reserves) or rejects transfer.
- `POST /api/organisation-transfers/:id/dispatch` — Source organisation confirms dispatch.
- `POST /api/organisation-transfers/:id/receive` — Receiving organisation records receipt; mismatches trigger `RECONCILIATION_REQUIRED`.
- `POST /api/organisation-transfers/:id/reconcile` — `[ORGANISATION_ADMIN / PLATFORM_ADMIN]` Resolves discrepancy while preserving original quantities.

## Volunteer Dispatch & Handovers

- `GET /api/volunteer/tasks` — Lists available/assigned delivery tasks (never exposes `handoverCodeHash`).
- `POST /api/volunteer/tasks/:id/accept` — `[VOLUNTEER / PLATFORM_ADMIN]` Accepts task after verifying availability & active task limit.
- `POST /api/volunteer/tasks/:id/decline` — `[VOLUNTEER / PLATFORM_ADMIN]` Declines task, preserves `assignmentHistory`, and reopens task as `AVAILABLE`.
- `POST /api/volunteer/tasks/:id/pickup` — Confirms pickup (`PICKUP_CONFIRMED`) and marks lot/allocation in transit.
- `POST /api/volunteer/tasks/:id/transit` — Marks task `IN_TRANSIT`.
- `POST /api/volunteer/tasks/:id/complete` — Completes handover using `oneTimeCode` & `actualQuantity`.
- `POST /api/handovers/issue-code/:taskId` — `[SHELTER / PLATFORM_ADMIN]` Generates a single-use handover verification code stored as SHA-256 hash.
- `POST /api/handovers/verify` — Verifies single-use code, completes delivery, updates inventory & request counters, and logs discrepancy if counts differ.
- `GET /api/handovers/:id` — Returns handover event record.

## Maps, Notifications, Analytics, Audit & Demo Controls

- `GET /api/maps/locations` — Authenticated operational map nodes.
- `GET /api/notifications` — Role/user/organisation notification inbox.
- `PATCH /api/notifications/:id/read` — Marks notification as read.
- `GET /api/analytics/overview` — Aggregated operational KPIs and category breakdown.
- `GET /api/analytics/inventory` — Inventory category breakdown and stock totals.
- `GET /api/analytics/fulfilment` — Shelter fulfilment percentage, unmet demand, and average wait hours.
- `GET /api/analytics/organisations` — Verified/pending org counts and transfer success/discrepancy rates.
- `GET /api/audit-events` — `[ORGANISATION_ADMIN / PLATFORM_ADMIN]` Immutable audit trail.
- `POST /api/admin/demo-seed` — `[PLATFORM_ADMIN]` Loads `[DEMO DATA]` records.
- `DELETE /api/admin/demo-seed` — `[PLATFORM_ADMIN]` Clears `[DEMO DATA]` records.
