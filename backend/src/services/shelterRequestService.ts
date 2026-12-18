import type { DatabaseState, TransactionalStore } from '../repositories/store.ts';
import type {
  RedistributionRecommendationRecord,
  ShelterRequestRecord,
  UserRecord,
} from '../models/types.ts';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  generateId,
  nowIso,
} from '../utils/errors.ts';
import {
  assertOrganisationOwnership,
  assertVerifiedOrganisation,
  isOrgAdminRole,
} from '../policies/accessPolicies.ts';
import { appendAuditEvent, appendNotification } from './auditAndNotifications.ts';
import type { z } from 'zod';
import type {
  createShelterRequestSchema,
  updateShelterRequestSchema,
} from '../validators/schemas.ts';

function computeRequestStatus(req: ShelterRequestRecord): ShelterRequestRecord['status'] {
  if (req.status === 'CANCELLED') return 'CANCELLED';
  if (req.deliveredQuantity >= req.requiredQuantity && req.requiredQuantity > 0) {
    return 'FULFILLED';
  }
  if (req.reservedQuantity + req.deliveredQuantity >= req.requiredQuantity && req.requiredQuantity > 0) {
    return 'ALLOCATED';
  }
  if (req.reservedQuantity > 0 || req.deliveredQuantity > 0) {
    return 'PARTIALLY_ALLOCATED';
  }
  return 'OPEN';
}

export function evaluateRedistributionForRequest(
  state: DatabaseState,
  sourceRequest: ShelterRequestRecord,
  actor: UserRecord
): RedistributionRecommendationRecord[] {
  const created: RedistributionRecommendationRecord[] = [];
  const totalCommitted = sourceRequest.reservedQuantity + sourceRequest.deliveredQuantity;
  if (totalCommitted <= sourceRequest.requiredQuantity) {
    return created;
  }

  let excessNeededToRelease = totalCommitted - sourceRequest.requiredQuantity;

  const requestAllocations = Object.values(state.allocations).filter(
    (a) => a.requestId === sourceRequest.requestId && a.status !== 'RELEASED' && a.status !== 'DELIVERED'
  );

  let protectedInTransitQty = 0;
  const releasableAllocations = [];

  for (const alloc of requestAllocations) {
    if (alloc.status === 'IN_TRANSIT') {
      protectedInTransitQty += alloc.quantity;
      continue;
    }
    const task = Object.values(state.volunteerTasks).find(
      (t) => t.allocationId === alloc.allocationId && t.status !== 'CANCELLED'
    );
    if (task && (task.status === 'PICKUP_CONFIRMED' || task.status === 'IN_TRANSIT' || task.status === 'DELIVERED')) {
      protectedInTransitQty += alloc.quantity;
      continue;
    }
    releasableAllocations.push(alloc);
  }

  // Find candidate recipient shelters with unmet compatible requirements
  const urgencyRank: Record<string, number> = { CRITICAL: 0, URGENT: 0, HIGH: 1, MEDIUM: 2, NORMAL: 2 };
  const candidateTargets = Object.values(state.shelterRequests)
    .filter((r) => {
      if (r.requestId === sourceRequest.requestId) return false;
      if (r.status === 'CANCELLED' || r.status === 'FULFILLED') return false;
      if (r.remainingQuantity <= 0) return false;
      if (r.itemCategory !== sourceRequest.itemCategory) return false;
      if (r.size !== sourceRequest.size && r.size !== 'UNIVERSAL' && sourceRequest.size !== 'UNIVERSAL')
        return false;
      const org = state.organisations[r.shelterOrganisationId];
      return Boolean(org && org.verificationStatus === 'VERIFIED');
    })
    .sort((a, b) => {
      const uDiff = urgencyRank[a.urgency] - urgencyRank[b.urgency];
      if (uDiff !== 0) return uDiff;
      const waitDiff = a.createdAt.localeCompare(b.createdAt);
      if (waitDiff !== 0) return waitDiff;
      return b.remainingQuantity - a.remainingQuantity;
    });

  for (const alloc of releasableAllocations) {
    if (excessNeededToRelease <= 0) break;
    const eligibleQty = Math.min(alloc.quantity, excessNeededToRelease);
    if (eligibleQty <= 0) continue;

    // Avoid duplicating an identical pending recommendation
    const existingPending = Object.values(state.redistributions).find(
      (rec) =>
        rec.sourceAllocationId === alloc.allocationId &&
        rec.status === 'RECOMMENDED'
    );
    if (existingPending) continue;

    const target = candidateTargets[0];
    const recId = generateId('RED');
    const ts = nowIso();
    const rec: RedistributionRecommendationRecord = {
      recommendationId: recId,
      sourceRequestId: sourceRequest.requestId,
      sourceAllocationId: alloc.allocationId,
      sourceShelterId: sourceRequest.shelterOrganisationId,
      sourceShelterName: sourceRequest.shelterName,
      targetRequestId: target ? target.requestId : 'RETURN_TO_POOL',
      targetShelterId: target ? target.shelterOrganisationId : 'AVAILABLE_POOL',
      targetShelterName: target ? target.shelterName : 'Verified Available Inventory Pool',
      lotId: alloc.lotId,
      itemCategory: alloc.itemCategory,
      size: alloc.size,
      excessQuantity: eligibleQty,
      protectedInTransitQuantity: protectedInTransitQty,
      recommendedQuantity: target ? Math.min(eligibleQty, target.remainingQuantity) : eligibleQty,
      reasoning: target
        ? `${sourceRequest.shelterName} reduced requirement to ${sourceRequest.requiredQuantity}. ${eligibleQty} reserved units are still at source centre (${protectedInTransitQty} in-transit units protected) and can be redirected to ${target.shelterName} (${target.urgency} need, waiting since ${target.createdAt.slice(0, 10)}).`
        : `${sourceRequest.shelterName} reduced requirement to ${sourceRequest.requiredQuantity}. ${eligibleQty} reserved units at source centre are eligible to return to verified available inventory (${protectedInTransitQty} in-transit units protected).`,
      status: 'RECOMMENDED',
      createdAt: ts,
      updatedAt: ts,
    };
    state.redistributions[recId] = rec;
    created.push(rec);
    excessNeededToRelease -= eligibleQty;

    appendNotification(state, {
      recipientRole: 'PLATFORM_ADMIN',
      eventType: 'REDISTRIBUTION_RECOMMENDED',
      title: 'Change-Aware Redistribution recommended',
      message: rec.reasoning,
      entityType: 'REDISTRIBUTION',
      entityId: recId,
    });
  }

  if (created.length > 0) {
    appendAuditEvent(state, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      organisationId: sourceRequest.shelterOrganisationId,
      action: 'REDISTRIBUTION_EVALUATED',
      entityType: 'SHELTER_REQUEST',
      entityId: sourceRequest.requestId,
      newState: {
        recommendationsGenerated: created.length,
        protectedInTransitQty,
      },
    });
  }

  return created;
}

export class ShelterRequestService {
  constructor(private readonly store: TransactionalStore) {}

  public async createRequest(
    actor: UserRecord,
    input: z.infer<typeof createShelterRequestSchema>
  ): Promise<ShelterRequestRecord> {
    if (
      actor.role !== 'SHELTER' &&
      !isOrgAdminRole(actor.role) &&
      actor.role !== 'PLATFORM_ADMIN'
    ) {
      throw new ForbiddenError('Only Shelter staff or Organisation Administrators may submit shelter requirements.');
    }
    if (!actor.organisationId) {
      throw new ForbiddenError('Your account is not associated with a shelter organisation.');
    }

    return this.store.runTransaction((state) => {
      const org = state.organisations[actor.organisationId!];
      assertVerifiedOrganisation(org);

      const requestId = generateId('REQ');
      const ts = nowIso();
      const request: ShelterRequestRecord = {
        requestId,
        shelterOrganisationId: org.organisationId,
        shelterName: org.name,
        createdByUserId: actor.userId,
        itemName: input.itemName,
        itemCategory: input.itemCategory,
        size: input.size,
        requiredQuantity: input.requiredQuantity,
        deliveredQuantity: 0,
        reservedQuantity: 0,
        remainingQuantity: input.requiredQuantity,
        urgency: input.urgency,
        requiredByDate: input.requiredByDate,
        status: 'OPEN',
        notes: input.notes,
        version: 1,
        createdAt: ts,
        updatedAt: ts,
      };
      state.shelterRequests[requestId] = request;

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId: org.organisationId,
        action: 'SHELTER_REQUEST_CREATED',
        entityType: 'SHELTER_REQUEST',
        entityId: requestId,
        newState: {
          itemCategory: request.itemCategory,
          requiredQuantity: request.requiredQuantity,
          urgency: request.urgency,
        },
      });

      appendNotification(state, {
        recipientRole: 'PLATFORM_ADMIN',
        eventType: 'SHELTER_REQUEST_CREATED',
        title: `${request.urgency} shelter request from ${org.name}`,
        message: `${org.name} requested ${request.requiredQuantity} ${request.itemName} (${request.size}).`,
        entityType: 'SHELTER_REQUEST',
        entityId: requestId,
      });

      return request;
    });
  }

  public listRequests(viewer: UserRecord) {
    return this.store.read((state) => {
      const all = Object.values(state.shelterRequests);
      if (viewer.role === 'SHELTER') {
        return all
          .filter((r) => r.shelterOrganisationId === viewer.organisationId)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      }
      return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
  }

  public getRequestById(requestId: string) {
    return this.store.read((state) => {
      const req = state.shelterRequests[requestId];
      if (!req) throw new NotFoundError('Shelter request not found.');
      const allocations = Object.values(state.allocations).filter(
        (a) => a.requestId === requestId
      );
      return { request: req, allocations };
    });
  }

  public async updateRequest(
    actor: UserRecord,
    requestId: string,
    input: z.infer<typeof updateShelterRequestSchema>
  ) {
    if (
      actor.role !== 'SHELTER' &&
      !isOrgAdminRole(actor.role) &&
      actor.role !== 'PLATFORM_ADMIN'
    ) {
      throw new ForbiddenError('Not authorised to update shelter requests.');
    }

    return this.store.runTransaction((state) => {
      const req = state.shelterRequests[requestId];
      if (!req) throw new NotFoundError('Shelter request not found.');
      assertOrganisationOwnership(actor, req.shelterOrganisationId);

      if (req.status === 'CANCELLED' || req.status === 'FULFILLED') {
        throw new ConflictError(`Cannot modify a request in status ${req.status}.`);
      }

      const prev = {
        requiredQuantity: req.requiredQuantity,
        remainingQuantity: req.remainingQuantity,
        urgency: req.urgency,
        status: req.status,
      };

      if (input.status === 'CANCELLED') {
        if (req.reservedQuantity > 0 || req.deliveredQuantity > 0) {
          // Trigger redistribution for any reserved stock before cancelling
          req.requiredQuantity = req.deliveredQuantity;
        } else {
          req.status = 'CANCELLED';
        }
      }

      if (input.requiredQuantity !== undefined) {
        if (input.requiredQuantity < req.deliveredQuantity) {
          throw new ValidationError(
            `Required quantity (${input.requiredQuantity}) cannot be less than already delivered quantity (${req.deliveredQuantity}).`
          );
        }
        req.requiredQuantity = input.requiredQuantity;
      }
      if (input.urgency !== undefined) req.urgency = input.urgency;
      if (input.requiredByDate !== undefined) req.requiredByDate = input.requiredByDate;
      if (input.notes !== undefined) req.notes = input.notes;

      req.remainingQuantity = Math.max(
        0,
        req.requiredQuantity - req.deliveredQuantity - req.reservedQuantity
      );
      req.status = computeRequestStatus(req);
      req.version += 1;
      req.updatedAt = nowIso();

      const redistributions = evaluateRedistributionForRequest(state, req, actor);

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId: req.shelterOrganisationId,
        action: 'SHELTER_REQUEST_UPDATED',
        entityType: 'SHELTER_REQUEST',
        entityId: requestId,
        previousState: prev,
        newState: {
          requiredQuantity: req.requiredQuantity,
          remainingQuantity: req.remainingQuantity,
          urgency: req.urgency,
          status: req.status,
        },
      });

      return { request: req, redistributionRecommendations: redistributions };
    });
  }
}
