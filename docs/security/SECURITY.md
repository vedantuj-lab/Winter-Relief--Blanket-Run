# Security & Governance — WINTER RELIEF

## Authentication & Role Isolation

- **No Public Platform Admin Sign-Up:** `publicRegisterRoleSchema` strictly omits `PLATFORM_ADMIN`. The initial administrator must be claimed via `POST /api/auth/bootstrap-admin`, which locks permanently once a `PLATFORM_ADMIN` account exists (unless guarded by `PLATFORM_ADMIN_PASSCODE`).
- **Role-Checked Login:** Selecting a higher-privilege portal card during login is validated server-side against `user.role`; mismatches fail with `403 Forbidden`.
- **Password Hashing & Session Tokens:** Passwords use `crypto.scryptSync` with per-user random salts and constant-time `timingSafeEqual` verification. Sessions use HMAC-SHA256 signed tokens stored strictly in `HttpOnly` cookies (`wr_session`) or in-memory JavaScript state (never `localStorage` or `sessionStorage`).
- **Origin/CSRF Check:** Mutating `/api/*` requests with browser `Origin` headers are validated against the configured `APP_URL` / localhost origin.

## Server-Side Access Policies (`backend/src/policies/accessPolicies.ts`)

- **Organisation Isolation (`assertOrganisationOwnership`):** Collection Managers, Shelter staff, and Organisation Admins cannot inspect, reserve, release, or approve stock belonging to another organisation. Cross-organisation sharing is strictly mediated through `sharingVisibility` (`PRIVATE`, `APPROVED_PARTNERS`, `ALL_VERIFIED`, `ADMIN_ONLY`) and explicit Inter-Organisation Transfers.
- **Verified Organisation Enforcement (`assertVerifiedOrganisation`):** Unverified (`PENDING` or `REJECTED`) organisations cannot allocate inventory, submit active shelter allocations, or execute partner transfers.
- **RBAC Route Enforcement:**
  - `DONOR` cannot browse warehouse inventory lots or modify allocations/inspections.
  - `VOLUNTEER` cannot modify inventory, approve allocations, or bypass handover verification.
  - Only `PLATFORM_ADMIN` can verify/reject organisations, list all platform users, or manage `[DEMO DATA]` seed sets.

## Privacy & Verification Hygiene

- **Donor Address Redaction (`sanitizeDonationForViewer`):** `privatePickupAddress` is stripped for all viewers except the owning donor, assigned target organisation depot staff, and platform administrators; operational map endpoints expose only `collectionZoneLabel` / public depot hubs.
- **Single-Use Handover Codes:** One-time handover codes are stored solely as SHA-256 hashes (`handoverCodeHash`), expire automatically, are never emitted in audit logs or task listings, and are permanently invalidated on first verification.
- **Mandatory Audit Reasons:** Overriding Need Equity Engine priority or releasing/reconciling transfers writes an immutable `AuditEventRecord` containing actor ID, role, previous/new states, timestamp, and mandatory written reason.
