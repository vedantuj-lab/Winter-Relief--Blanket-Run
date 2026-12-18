# Amazon DynamoDB Design — WINTER RELIEF

## Overview

The domain model spans 18 entity collections (`backend/src/models/types.ts` and `backend/src/repositories/store.ts`), with core operational tables provisioned in `infrastructure/template.yaml` using `PAY_PER_REQUEST` billing.

## Table Definitions & Access Patterns

| Table / Collection | Partition Key (PK) | Global Secondary Indexes (GSIs) | Primary Access Patterns |
| --- | --- | --- | --- |
| `Users` | `userId` | `EmailIndex` (`email`) | Login lookup by email, user profile retrieval, admin user listing |
| `Organisations` | `organisationId` | `VerificationStatusIndex` (`verificationStatus`) | Public verified directory, pending verification queue |
| `OrganisationMemberships` | `membershipId` | — | Role & org membership lookup |
| `CollectionCentres` | `centreId` | — | Verified drop-off centres by organisation and region |
| `Donations` | `donationId` | `DonorIndex` (`donorUserId`), `CentreOrgIndex` (`targetOrganisationId`) | Donor pledge history, incoming depot receiving queue |
| `Inspections` | `inspectionId` | — | Quality audit trail per donation & inspector |
| `InventoryLots` | `lotId` | `OrgCategoryIndex` (`organisationId`, `itemCategory`) | Available stock lookup by org & winter category; optimistic `version` lock |
| `InventoryMovements` | `movementId` | — | Immutable stock ledger per lot (`RECEIVED`, `RESERVED`, `RELEASED`, `DISPATCHED`, `DELIVERED`, `TRANSFER_IN`/`OUT`) |
| `ShelterRequests` | `requestId` | `ShelterOrgIndex` (`shelterOrganisationId`) | Open needs ranked by urgency/age, shelter request lifecycle |
| `Allocations` | `allocationId` | `RequestIndex` (`requestId`) | Reservations per shelter request, redistribution eligibility checks |
| `Redistributions` | `recommendationId` | — | Pending/executed change-aware redistribution queue |
| `VolunteerTasks` | `taskId` | `StatusIndex` (`status`) | Available dispatch board, volunteer active assignments |
| `Handovers` | `handoverId` | — | Verified delivery receipts and discrepancy flags |
| `Transfers` | `transferId` | `SourceOrgIndex` (`sourceOrganisationId`) | Inter-organisation approvals, dispatch, receipt, reconciliation |
| `TransferDiscrepancies` | `discrepancyId` | — | Open mismatch investigations across transfers & handovers |
| `AuditEvents` | `auditId` | `EntityIndex` (`entityId`) | Immutable actor/reason/state-transition timeline |
| `Notifications` | `notificationId` | — | Role/organisation/user inbox feeds |
| `Idempotency` | `idempotencyKey` | TTL: `expiresAtEpoch` | Duplicate reservation/request prevention (24h expiry) |

## Transaction Boundaries (`TransactWriteItems` Semantics)

All multi-entity mutations execute atomically inside a single transaction boundary:
- **Inspection (`inspectDonation`):** Updates `DonationBatchRecord`, writes `InspectionRecord`, creates `READY` and/or `REJECTED_QUARANTINE` `InventoryLotRecord`s, appends `InventoryMovementRecord`s, and logs `AuditEventRecord`.
- **Stock Reservation (`reserveAllocation`):** Validates idempotency key, decrements `InventoryLotRecord.availableQuantity` (with optimistic `version` increment), increments `ShelterRequestRecord.reservedQuantity`, writes `AllocationRecord`, optionally creates `VolunteerTaskRecord`, writes `InventoryMovementRecord`, and records `IdempotencyRecord`.
- **Redistribution Execution (`approveRedistribution`):** Releases source reservation while verifying allocation is not `IN_TRANSIT`/`DELIVERED`, optionally reserves target shelter request atomically, updates both requests and lot counters, and writes audit log.
- **Handover Verification (`verifyHandover`):** Invalidates single-use `handoverCodeHash` immediately (`handoverCodeUsedAt`), updates task, allocation, lot (`deliveredQuantity`), shelter request, writes `HandoverEventRecord`, and creates `TransferDiscrepancyRecord` if `actualQuantity !== expectedQuantity`.
