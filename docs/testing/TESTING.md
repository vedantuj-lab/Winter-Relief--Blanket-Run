# Testing & Acceptance Verification — WINTER RELIEF

## Running the Test Suite

```bash
npm test
```
Runs Node's built-in test runner via `tsx --test` across unit, concurrency, and HTTP integration test suites:
- `tests/unit/winterRelief.acceptance.test.ts`
- `tests/concurrency/atomicReservation.test.ts`
- `tests/integration/apiRoutes.test.ts`

## Acceptance Test Coverage Matrix

| Acceptance Case | Scenario Verified | Test File |
| --- | --- | --- |
| **Test 1** | Donor pledges 20 → Depot receives 18 → Inspector accepts 15 (`READY`) and rejects 3 (`REJECTED_QUARANTINE`); available inventory equals exactly 15 | `tests/unit/winterRelief.acceptance.test.ts` |
| **Test 2** | Two simultaneous reservations for 7 blankets each when 10 are available (`Promise.allSettled`) → exactly 1 succeeds, available equals 3, zero negative stock + idempotency key replay check | `tests/concurrency/atomicReservation.test.ts` |
| **Test 3** | Shelter reduces requirement → triggers Change-Aware Redistribution recommendation, protects `IN_TRANSIT` allocation, and executes atomic reallocation for un-dispatched surplus | `tests/unit/winterRelief.acceptance.test.ts` |
| **Test 4** | Inter-organisation transfer full lifecycle (`REQUESTED` → `RESERVED` → `DISPATCHED` → `COMPLETED`) | `tests/unit/winterRelief.acceptance.test.ts` |
| **Test 5** | Transfer discrepancy (30 dispatched vs 28 received) sets `RECONCILIATION_REQUIRED`, preserves original dispatched/received quantities, credits 28 units, and resolves via audit reconciliation | `tests/unit/winterRelief.acceptance.test.ts` |
| **Test 6** | Volunteer accepts then declines task → task reopens as `AVAILABLE` while preserving full `assignmentHistory` | `tests/unit/winterRelief.acceptance.test.ts` |
| **Test 7** | Shelter issues one-time handover code → verification completes delivery and rejects code reuse | `tests/unit/winterRelief.acceptance.test.ts` |
| **Test 8** | `VOLUNTEER` attempting to reserve/modify inventory is rejected with `ForbiddenError` | `tests/unit/winterRelief.acceptance.test.ts` |
| **Test 9** | Organisation B Admin attempting to allocate Organisation A inventory is rejected with `ForbiddenError` | `tests/unit/winterRelief.acceptance.test.ts` |
| **Test 10** | Priority override fails without mandatory reason (`>= 5` chars) and writes `ALLOCATION_PRIORITY_OVERRIDDEN` audit log when provided | `tests/unit/winterRelief.acceptance.test.ts` |
| **HTTP Integration** | End-to-end Express HTTP verification: `PLATFORM_ADMIN` signup blocked, bootstrap admin, email verification, role mismatch `403`, donation-to-handover pipeline | `tests/integration/apiRoutes.test.ts` |
