import type { TransactionalStore } from '../repositories/store.ts';
import type {
  AllocationRecord,
  UserRecord,
  VolunteerTaskRecord,
} from '../models/types.ts';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  generateId,
  generateOneTimeCode,
  hashSha256,
  nowIso,
} from '../utils/errors.ts';
import { assertVerifiedOrganisation, isOrgAdminRole } from '../policies/accessPolicies.ts';
import { appendAuditEvent, appendNotification } from './auditAndNotifications.ts';
import { logInventoryReservationFailure } from '../utils/logger.ts';
import type { z } from 'zod';
import type {
  approveRedistributionSchema,
  createAllocationSchema,
  releaseAllocationSchema,
} from '../validators/schemas.ts';

export class AllocationService {
  constructor(private readonly store: TransactionalStore) {}

  /**
   * Concurrency-safe atomic stock reservation.
   * Mirrors DynamoDB TransactWriteItems: checks availability, compatibility, active request,
   * updates inventory lot, creates allocation, updates shelter request, creates delivery task,
   * records movement and audit trail — all atomically with idempotency key support.
   */
  public async reserveAllocation(
    actor: UserRecord,
    input: z.infer<typeof createAllocationSchema>,
    idempotencyKey?: string
  ): Promise<{
    allocation: AllocationRecord;
    volunteerTask?: VolunteerTaskRecord;
    idempotentReplay: boolean;
  }> {
    if (
      actor.role !== 'PLATFORM_ADMIN' &&
      !isOrgAdminRole(actor.role) &&
      actor.role !== 'COLLECTION_MANAGER'
    ) {
      throw new ForbiddenError(
        'Only Platform Administrators, Organisation Administrators, or Collection Managers may reserve stock.'
      );
    }

    if (input.wasOverride && (!input.overrideReason || input.overrideReason.trim().length < 5)) {
      throw new ValidationError(
        'A mandatory written reason (minimum 5 characters) is required when overriding Need Equity Engine priority.'
      );
    }

    return this.store.runTransaction((state) => {
      // Idempotency check
      if (idempotencyKey && state.idempotency[idempotencyKey]) {
        const existing = state.idempotency[idempotencyKey];
        if (new Date(existing.expiresAt).getTime() > Date.now()) {
          return {
            ...(existing.responseBody as {
              allocation: AllocationRecord;
              volunteerTask?: VolunteerTaskRecord;
            }),
            idempotentReplay: true,
          };
        }
      }

      const lot = state.inventoryLots[input.lotId];
      if (!lot) throw new NotFoundError('Inventory lot not found.');

      const req = state.shelterRequests[input.requestId];
      if (!req) throw new NotFoundError('Shelter request not found.');

      // Organisation isolation check unless Platform Admin or explicitly shared cross-org stock
      if (actor.role !== 'PLATFORM_ADMIN' && actor.organisationId !== lot.organisationId) {
        throw new ForbiddenError(
          'Organisation isolation policy: you may only allocate inventory belonging to your own organisation (use Inter-Organisation Transfers for partner stock).'
        );
      }

      const sourceOrg = state.organisations[lot.organisationId];
      const shelterOrg = state.organisations[req.shelterOrganisationId];
      assertVerifiedOrganisation(sourceOrg);
      assertVerifiedOrganisation(shelterOrg);

      if (lot.condition !== 'READY') {
        throw new ConflictError(
          `Inventory lot ${lot.lotId} has condition ${lot.condition} and cannot enter normal allocation.`
        );
      }
      if (req.status === 'CANCELLED' || req.status === 'FULFILLED') {
        throw new ConflictError(`Shelter request ${req.requestId} is ${req.status} and cannot receive allocations.`);
      }
      if (lot.itemCategory !== req.itemCategory) {
        throw new ValidationError(
          `Item category mismatch: lot is ${lot.itemCategory}, request requires ${req.itemCategory}.`
        );
      }
      if (lot.size !== req.size && lot.size !== 'UNIVERSAL' && req.size !== 'UNIVERSAL') {
        throw new ValidationError(`Size mismatch: lot is ${lot.size}, request requires ${req.size}.`);
      }

      // Atomic stock availability check
      if (lot.availableQuantity < input.quantity) {
        logInventoryReservationFailure('Insufficient available inventory for allocation', {
          actorUserId: actor.userId,
          entityId: lot.lotId,
          requestedQty: input.quantity,
          availableQty: lot.availableQuantity,
        });
        throw new ConflictError(
          `Insufficient available stock in lot ${lot.lotId}. Available: ${lot.availableQuantity}, requested: ${input.quantity}.`
        );
      }
      if (req.remainingQuantity < input.quantity) {
        logInventoryReservationFailure('Allocation exceeds remaining shelter requirement', {
          actorUserId: actor.userId,
          entityId: req.requestId,
          requestedQty: input.quantity,
          remainingQty: req.remainingQuantity,
        });
        throw new ConflictError(
          `Allocation (${input.quantity}) exceeds remaining shelter requirement (${req.remainingQuantity}).`
        );
      }

      const ts = nowIso();
      const prevLotAvail = lot.availableQuantity;
      const prevReqRemaining = req.remainingQuantity;

      // Update inventory lot atomically
      lot.availableQuantity -= input.quantity;
      lot.reservedQuantity += input.quantity;
      lot.version += 1;
      lot.status =
        lot.availableQuantity === 0
          ? 'DEPLETED'
          : lot.availableQuantity <= 10
          ? 'LOW_STOCK'
          : 'AVAILABLE';
      lot.updatedAt = ts;

      // Update shelter request atomically
      req.reservedQuantity += input.quantity;
      req.remainingQuantity = Math.max(
        0,
        req.requiredQuantity - req.deliveredQuantity - req.reservedQuantity
      );
      req.status =
        req.remainingQuantity === 0 ? 'ALLOCATED' : 'PARTIALLY_ALLOCATED';
      req.version += 1;
      req.updatedAt = ts;

      // Update source donation status if applicable
      const sourceDonation = state.donations[lot.sourceDonationId];
      if (sourceDonation && (sourceDonation.status === 'ACCEPTED' || sourceDonation.status === 'PARTIALLY_ACCEPTED')) {
        sourceDonation.status = 'ALLOCATED';
        sourceDonation.statusExplanation = `Reserved for ${req.shelterName} under verified allocation.`;
        sourceDonation.updatedAt = ts;
      }

      const allocationId = generateId('ALC');
      const allocation: AllocationRecord = {
        allocationId,
        requestId: req.requestId,
        shelterOrganisationId: req.shelterOrganisationId,
        shelterName: req.shelterName,
        lotId: lot.lotId,
        sourceOrganisationId: lot.organisationId,
        sourceCentreId: lot.centreId,
        itemName: lot.itemName,
        itemCategory: lot.itemCategory,
        size: lot.size,
        quantity: input.quantity,
        status: input.createDeliveryTask ? 'PICKUP_SCHEDULED' : 'RESERVED',
        recommendationExplanation: input.wasOverride
          ? `Manual coordinator override: ${input.overrideReason}`
          : `Allocated based on ${req.urgency} priority and verified shelter demand.`,
        wasOverride: input.wasOverride,
        overrideReason: input.overrideReason,
        approvedByUserId: actor.userId,
        createdAt: ts,
        updatedAt: ts,
      };
      state.allocations[allocationId] = allocation;

      // Record stock movement
      const movId = generateId('MOV');
      state.inventoryMovements[movId] = {
        movementId: movId,
        lotId: lot.lotId,
        organisationId: lot.organisationId,
        centreId: lot.centreId,
        movementType: 'RESERVED',
        quantityDelta: -input.quantity,
        referenceType: 'ALLOCATION',
        referenceId: allocationId,
        actorUserId: actor.userId,
        notes: `Reserved ${input.quantity} units for ${req.shelterName} (Request ${req.requestId}).`,
        timestamp: ts,
      };

      // Create associated volunteer delivery task if requested
      let volunteerTask: VolunteerTaskRecord | undefined;
      if (input.createDeliveryTask) {
        const centre = state.centres[lot.centreId];
        const taskId = generateId('TSK');
        const plainCode = generateOneTimeCode();
        volunteerTask = {
          taskId,
          allocationId,
          requestId: req.requestId,
          lotId: lot.lotId,
          sourceCentreId: lot.centreId,
          sourceLocationLabel: centre?.location.publicLabel || centre?.name || lot.centreId,
          destinationShelterId: req.shelterOrganisationId,
          destinationLocationLabel: shelterOrg.location.publicLabel || shelterOrg.name,
          itemName: lot.itemName,
          itemCategory: lot.itemCategory,
          size: lot.size,
          expectedQuantity: input.quantity,
          serviceArea: shelterOrg.location.city,
          requiredCapability: input.quantity > 25 ? 'Van / SUV' : 'Hatchback / Sedan',
          status: 'AVAILABLE',
          scheduledDate: input.scheduledDate || req.requiredByDate,
          deliveryInstructions:
            input.deliveryInstructions ||
            `Collect ${input.quantity} ${lot.itemName} (${lot.size}) from ${centre?.name || lot.centreId} and deliver to ${req.shelterName}.`,
          handoverCodeHash: hashSha256(plainCode),
          handoverCodeExpiresAt: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
          assignmentHistory: [],
          createdAt: ts,
          updatedAt: ts,
        };
        // Store encrypted/dev-accessible handover code on a separate non-logged transient field? No: never log plaintext!
        // Instead, provide a secure shelter endpoint to regenerate/display a time-bound handover code when delivery arrives!
        state.volunteerTasks[taskId] = volunteerTask;

        appendNotification(state, {
          recipientRole: 'VOLUNTEER',
          eventType: 'VOLUNTEER_TASK_AVAILABLE',
          title: `New delivery task: ${input.quantity} ${lot.itemName}`,
          message: `Route: ${volunteerTask.sourceLocationLabel} → ${volunteerTask.destinationLocationLabel}.`,
          entityType: 'VOLUNTEER_TASK',
          entityId: taskId,
        });
      }

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId: lot.organisationId,
        action: input.wasOverride ? 'ALLOCATION_PRIORITY_OVERRIDDEN' : 'STOCK_RESERVED_ATOMICALLY',
        entityType: 'ALLOCATION',
        entityId: allocationId,
        previousState: {
          lotAvailableQuantity: prevLotAvail,
          requestRemainingQuantity: prevReqRemaining,
        },
        newState: {
          allocationId,
          reservedQuantity: input.quantity,
          lotAvailableQuantity: lot.availableQuantity,
          requestRemainingQuantity: req.remainingQuantity,
          wasOverride: input.wasOverride,
        },
        reason: input.overrideReason,
      });

      appendNotification(state, {
        organisationId: req.shelterOrganisationId,
        eventType: 'ALLOCATION_APPROVED',
        title: `Allocation approved for ${req.itemName}`,
        message: `${input.quantity} units reserved from ${sourceOrg.name} for your request ${req.requestId}.`,
        entityType: 'ALLOCATION',
        entityId: allocationId,
      });

      const responsePayload = { allocation, volunteerTask };
      if (idempotencyKey) {
        state.idempotency[idempotencyKey] = {
          idempotencyKey,
          operation: 'RESERVE_ALLOCATION',
          statusCode: 201,
          responseBody: responsePayload,
          createdAt: ts,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        };
      }

      return { ...responsePayload, idempotentReplay: false };
    });
  }

  public listAllocations(viewer: UserRecord) {
    return this.store.read((state) => {
      const all = Object.values(state.allocations);
      if (viewer.role === 'PLATFORM_ADMIN') {
        return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      }
      return all
        .filter(
          (a) =>
            a.shelterOrganisationId === viewer.organisationId ||
            a.sourceOrganisationId === viewer.organisationId
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
  }

  public getAllocationById(allocationId: string, viewer: UserRecord) {
    return this.store.read((state) => {
      const alloc = state.allocations[allocationId];
      if (!alloc) throw new NotFoundError('Allocation not found.');
      if (
        viewer.role !== 'PLATFORM_ADMIN' &&
        viewer.organisationId !== alloc.shelterOrganisationId &&
        viewer.organisationId !== alloc.sourceOrganisationId
      ) {
        throw new ForbiddenError('Not authorised to view this allocation.');
      }
      return alloc;
    });
  }

  public async releaseAllocation(
    actor: UserRecord,
    allocationId: string,
    input: z.infer<typeof releaseAllocationSchema>
  ) {
    if (actor.role !== 'PLATFORM_ADMIN' && !isOrgAdminRole(actor.role)) {
      throw new ForbiddenError('Only Administrators may release reserved allocations.');
    }

    return this.store.runTransaction((state) => {
      const alloc = state.allocations[allocationId];
      if (!alloc) throw new NotFoundError('Allocation not found.');
      if (actor.role !== 'PLATFORM_ADMIN' && actor.organisationId !== alloc.sourceOrganisationId) {
        throw new ForbiddenError('Organisation isolation: cannot release another organisation’s allocation.');
      }
      if (alloc.status === 'IN_TRANSIT' || alloc.status === 'DELIVERED' || alloc.status === 'RELEASED') {
        throw new ConflictError(
          `Allocation ${allocationId} is ${alloc.status} and cannot be released.`
        );
      }
      const linkedTask = Object.values(state.volunteerTasks).find(
        (t) => t.allocationId === allocationId && t.status !== 'CANCELLED'
      );
      if (
        linkedTask &&
        (linkedTask.status === 'PICKUP_CONFIRMED' ||
          linkedTask.status === 'IN_TRANSIT' ||
          linkedTask.status === 'DELIVERED')
      ) {
        throw new ConflictError('Cannot release stock that has already been picked up or is in transit.');
      }

      const releaseQty = input.quantity ?? alloc.quantity;
      if (releaseQty > alloc.quantity) {
        throw new ValidationError('Release quantity exceeds allocated quantity.');
      }

      const lot = state.inventoryLots[alloc.lotId];
      const req = state.shelterRequests[alloc.requestId];
      if (!lot || !req) throw new NotFoundError('Associated lot or request missing.');

      const ts = nowIso();
      lot.reservedQuantity = Math.max(0, lot.reservedQuantity - releaseQty);
      lot.availableQuantity += releaseQty;
      lot.status = lot.availableQuantity <= 10 ? 'LOW_STOCK' : 'AVAILABLE';
      lot.version += 1;
      lot.updatedAt = ts;

      req.reservedQuantity = Math.max(0, req.reservedQuantity - releaseQty);
      req.remainingQuantity = Math.max(
        0,
        req.requiredQuantity - req.deliveredQuantity - req.reservedQuantity
      );
      req.version += 1;
      req.updatedAt = ts;

      if (releaseQty === alloc.quantity) {
        alloc.status = 'RELEASED';
        if (linkedTask) {
          linkedTask.status = 'CANCELLED';
          linkedTask.updatedAt = ts;
        }
      } else {
        alloc.quantity -= releaseQty;
        if (linkedTask) {
          linkedTask.expectedQuantity = alloc.quantity;
          linkedTask.updatedAt = ts;
        }
      }
      alloc.updatedAt = ts;

      const movId = generateId('MOV');
      state.inventoryMovements[movId] = {
        movementId: movId,
        lotId: lot.lotId,
        organisationId: lot.organisationId,
        centreId: lot.centreId,
        movementType: 'RELEASED',
        quantityDelta: releaseQty,
        referenceType: 'ALLOCATION',
        referenceId: allocationId,
        actorUserId: actor.userId,
        notes: `Released ${releaseQty} units back to available pool: ${input.reason}`,
        timestamp: ts,
      };

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId: lot.organisationId,
        action: 'ALLOCATION_RELEASED',
        entityType: 'ALLOCATION',
        entityId: allocationId,
        newState: { releasedQuantity: releaseQty, lotAvailableQuantity: lot.availableQuantity },
        reason: input.reason,
      });

      return { allocation: alloc, lot, request: req };
    });
  }

  public listRedistributions() {
    return this.store.read((state) =>
      Object.values(state.redistributions).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      )
    );
  }

  public async approveRedistribution(
    actor: UserRecord,
    recommendationId: string,
    input: z.infer<typeof approveRedistributionSchema>
  ) {
    if (actor.role !== 'PLATFORM_ADMIN' && !isOrgAdminRole(actor.role)) {
      throw new ForbiddenError('Only Administrators may approve or reject redistribution recommendations.');
    }

    return this.store.runTransaction((state) => {
      const rec = state.redistributions[recommendationId];
      if (!rec) throw new NotFoundError('Redistribution recommendation not found.');
      if (rec.status !== 'RECOMMENDED') {
        throw new ConflictError(`Redistribution recommendation is already ${rec.status}.`);
      }

      const ts = nowIso();
      if (input.decision === 'REJECTED') {
        rec.status = 'REJECTED';
        rec.reviewedByUserId = actor.userId;
        rec.reviewNote = input.reviewNote;
        rec.updatedAt = ts;
        appendAuditEvent(state, {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'REDISTRIBUTION_REJECTED',
          entityType: 'REDISTRIBUTION',
          entityId: recommendationId,
          reason: input.reviewNote,
        });
        return { recommendation: rec };
      }

      const sourceAlloc = state.allocations[rec.sourceAllocationId];
      const sourceReq = state.shelterRequests[rec.sourceRequestId];
      const lot = state.inventoryLots[rec.lotId];
      if (!sourceAlloc || !sourceReq || !lot) {
        throw new NotFoundError('Underlying allocation, request, or lot no longer exists.');
      }

      // Protect in-transit stock
      if (sourceAlloc.status === 'IN_TRANSIT' || sourceAlloc.status === 'DELIVERED') {
        throw new ConflictError('Protected in-transit or delivered allocation cannot be redistributed.');
      }

      const qtyToMove = Math.min(rec.excessQuantity, sourceAlloc.quantity);
      if (qtyToMove <= 0) {
        throw new ConflictError('No eligible excess quantity remains to redistribute.');
      }

      // Release from source allocation
      lot.reservedQuantity = Math.max(0, lot.reservedQuantity - qtyToMove);
      lot.availableQuantity += qtyToMove;
      lot.version += 1;
      lot.updatedAt = ts;

      sourceReq.reservedQuantity = Math.max(0, sourceReq.reservedQuantity - qtyToMove);
      sourceReq.remainingQuantity = Math.max(
        0,
        sourceReq.requiredQuantity - sourceReq.deliveredQuantity - sourceReq.reservedQuantity
      );
      sourceReq.version += 1;
      sourceReq.updatedAt = ts;

      if (qtyToMove === sourceAlloc.quantity) {
        sourceAlloc.status = 'RELEASED';
      } else {
        sourceAlloc.quantity -= qtyToMove;
      }
      sourceAlloc.updatedAt = ts;

      const sourceTask = Object.values(state.volunteerTasks).find(
        (t) => t.allocationId === sourceAlloc.allocationId && t.status !== 'CANCELLED'
      );
      if (sourceTask) {
        if (sourceAlloc.status === 'RELEASED') {
          sourceTask.status = 'CANCELLED';
        } else {
          sourceTask.expectedQuantity = sourceAlloc.quantity;
        }
        sourceTask.updatedAt = ts;
      }

      const relMovId = generateId('MOV');
      state.inventoryMovements[relMovId] = {
        movementId: relMovId,
        lotId: lot.lotId,
        organisationId: lot.organisationId,
        centreId: lot.centreId,
        movementType: 'RELEASED',
        quantityDelta: qtyToMove,
        referenceType: 'REDISTRIBUTION',
        referenceId: recommendationId,
        actorUserId: actor.userId,
        notes: `Change-Aware Redistribution released ${qtyToMove} units from ${sourceReq.shelterName}.`,
        timestamp: ts,
      };

      let newAllocation: AllocationRecord | undefined;
      if (rec.targetRequestId !== 'RETURN_TO_POOL') {
        const targetReq = state.shelterRequests[rec.targetRequestId];
        if (targetReq && targetReq.remainingQuantity > 0 && targetReq.status !== 'CANCELLED') {
          const reassignQty = Math.min(qtyToMove, targetReq.remainingQuantity, lot.availableQuantity);
          if (reassignQty > 0) {
            lot.availableQuantity -= reassignQty;
            lot.reservedQuantity += reassignQty;
            lot.status = lot.availableQuantity === 0 ? 'DEPLETED' : lot.availableQuantity <= 10 ? 'LOW_STOCK' : 'AVAILABLE';

            targetReq.reservedQuantity += reassignQty;
            targetReq.remainingQuantity = Math.max(
              0,
              targetReq.requiredQuantity - targetReq.deliveredQuantity - targetReq.reservedQuantity
            );
            targetReq.status = targetReq.remainingQuantity === 0 ? 'ALLOCATED' : 'PARTIALLY_ALLOCATED';
            targetReq.version += 1;
            targetReq.updatedAt = ts;

            const newAllocId = generateId('ALC');
            newAllocation = {
              allocationId: newAllocId,
              requestId: targetReq.requestId,
              shelterOrganisationId: targetReq.shelterOrganisationId,
              shelterName: targetReq.shelterName,
              lotId: lot.lotId,
              sourceOrganisationId: lot.organisationId,
              sourceCentreId: lot.centreId,
              itemName: lot.itemName,
              itemCategory: lot.itemCategory,
              size: lot.size,
              quantity: reassignQty,
              status: 'PICKUP_SCHEDULED',
              recommendationExplanation: `Reallocated via Change-Aware Redistribution (${recommendationId}): ${input.reviewNote}`,
              wasOverride: false,
              approvedByUserId: actor.userId,
              createdAt: ts,
              updatedAt: ts,
            };
            state.allocations[newAllocId] = newAllocation;

            const resMovId = generateId('MOV');
            state.inventoryMovements[resMovId] = {
              movementId: resMovId,
              lotId: lot.lotId,
              organisationId: lot.organisationId,
              centreId: lot.centreId,
              movementType: 'RESERVED',
              quantityDelta: -reassignQty,
              referenceType: 'REDISTRIBUTION',
              referenceId: recommendationId,
              actorUserId: actor.userId,
              notes: `Redistributed ${reassignQty} units to ${targetReq.shelterName}.`,
              timestamp: ts,
            };
          }
        }
      }

      rec.status = 'EXECUTED';
      rec.reviewedByUserId = actor.userId;
      rec.reviewNote = input.reviewNote;
      rec.updatedAt = ts;

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'REDISTRIBUTION_EXECUTED',
        entityType: 'REDISTRIBUTION',
        entityId: recommendationId,
        newState: {
          releasedQuantity: qtyToMove,
          newAllocationId: newAllocation?.allocationId,
        },
        reason: input.reviewNote,
      });

      return { recommendation: rec, newAllocation };
    });
  }
}
