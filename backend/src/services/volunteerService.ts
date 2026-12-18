import type { TransactionalStore } from '../repositories/store.ts';
import type {
  HandoverEventRecord,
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
import { appendAuditEvent, appendNotification } from './auditAndNotifications.ts';
import { isOrgAdminRole } from '../policies/accessPolicies.ts';
import { logHandoverFailure } from '../utils/logger.ts';
import type { z } from 'zod';
import type { verifyHandoverSchema, volunteerDeclineSchema } from '../validators/schemas.ts';

function sanitizeTask(task: VolunteerTaskRecord) {
  // Never expose handoverCodeHash in API payloads
  const { handoverCodeHash: _h, ...safe } = task;
  return safe;
}

export class VolunteerAndHandoverService {
  constructor(private readonly store: TransactionalStore) {}

  public listTasks(viewer: UserRecord) {
    return this.store.read((state) => {
      const all = Object.values(state.volunteerTasks);
      let filtered = all;
      if (viewer.role === 'VOLUNTEER') {
        // Show available tasks matching availability/service area OR tasks already assigned/completed/declined by this volunteer
        filtered = all.filter((t) => {
          const isMine =
            t.assignedVolunteerId === viewer.userId ||
            t.assignmentHistory.some((e) => e.volunteerUserId === viewer.userId);
          if (isMine) return true;
          return t.status === 'AVAILABLE';
        });
      } else if (viewer.role === 'SHELTER') {
        filtered = all.filter((t) => t.destinationShelterId === viewer.organisationId);
      } else if (viewer.role === 'COLLECTION_MANAGER' || isOrgAdminRole(viewer.role)) {
        filtered = all.filter((t) => {
          const alloc = state.allocations[t.allocationId];
          return (
            alloc?.sourceOrganisationId === viewer.organisationId ||
            t.destinationShelterId === viewer.organisationId
          );
        });
      }
      return filtered
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(sanitizeTask);
    });
  }

  public async acceptTask(actor: UserRecord, taskId: string) {
    if (actor.role !== 'VOLUNTEER' && actor.role !== 'PLATFORM_ADMIN') {
      throw new ForbiddenError('Only verified volunteers may accept delivery tasks.');
    }

    return this.store.runTransaction((state) => {
      const volunteer = state.users[actor.userId];
      if (!volunteer) throw new NotFoundError('Volunteer account not found.');
      if (volunteer.role === 'VOLUNTEER') {
        if (!volunteer.volunteerAvailable) {
          throw new ConflictError(
            'Your availability status is currently OFF. Enable availability before accepting tasks.'
          );
        }
        const activeCount = Object.values(state.volunteerTasks).filter(
          (t) =>
            t.assignedVolunteerId === volunteer.userId &&
            (t.status === 'ACCEPTED' ||
              t.status === 'PICKUP_CONFIRMED' ||
              t.status === 'IN_TRANSIT')
        ).length;
        const maxActive = volunteer.maxActiveAssignments ?? 3;
        if (activeCount >= maxActive) {
          throw new ConflictError(
            `Assignment capacity reached (${activeCount}/${maxActive} active tasks).`
          );
        }
      }

      const task = state.volunteerTasks[taskId];
      if (!task) throw new NotFoundError('Volunteer task not found.');
      if (task.status !== 'AVAILABLE' && task.status !== 'CREATED') {
        throw new ConflictError(`Task ${taskId} is in status ${task.status} and cannot be accepted.`);
      }

      const ts = nowIso();
      task.assignedVolunteerId = volunteer.userId;
      task.assignedVolunteerName = volunteer.fullName;
      task.status = 'ACCEPTED';
      task.assignmentHistory.push({
        volunteerUserId: volunteer.userId,
        volunteerName: volunteer.fullName,
        action: 'ACCEPTED',
        timestamp: ts,
      });
      task.updatedAt = ts;

      appendAuditEvent(state, {
        actorUserId: volunteer.userId,
        actorRole: volunteer.role,
        action: 'VOLUNTEER_TASK_ACCEPTED',
        entityType: 'VOLUNTEER_TASK',
        entityId: taskId,
        newState: { assignedVolunteerId: volunteer.userId, status: 'ACCEPTED' },
      });

      appendNotification(state, {
        organisationId: task.destinationShelterId,
        eventType: 'VOLUNTEER_ACCEPTED_TASK',
        title: `Volunteer assigned to delivery ${taskId}`,
        message: `${volunteer.fullName} accepted delivery of ${task.expectedQuantity} ${task.itemName}.`,
        entityType: 'VOLUNTEER_TASK',
        entityId: taskId,
      });

      return sanitizeTask(task);
    });
  }

  public async declineTask(
    actor: UserRecord,
    taskId: string,
    input: z.infer<typeof volunteerDeclineSchema>
  ) {
    if (actor.role !== 'VOLUNTEER' && actor.role !== 'PLATFORM_ADMIN') {
      throw new ForbiddenError('Only volunteers may decline assigned tasks.');
    }

    return this.store.runTransaction((state) => {
      const task = state.volunteerTasks[taskId];
      if (!task) throw new NotFoundError('Volunteer task not found.');

      if (
        task.status === 'PICKUP_CONFIRMED' ||
        task.status === 'IN_TRANSIT' ||
        task.status === 'DELIVERED'
      ) {
        throw new ConflictError(
          `Task ${taskId} is already ${task.status} and cannot be declined.`
        );
      }

      const ts = nowIso();
      const wasAssignedToMe = task.assignedVolunteerId === actor.userId;
      task.assignmentHistory.push({
        volunteerUserId: actor.userId,
        volunteerName: actor.fullName,
        action: 'DECLINED',
        reason: input.reason,
        timestamp: ts,
      });

      if (wasAssignedToMe || task.status === 'ACCEPTED') {
        task.assignedVolunteerId = undefined;
        task.assignedVolunteerName = undefined;
        task.status = 'AVAILABLE'; // Reopen eligible task cleanly
      }
      task.updatedAt = ts;

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'VOLUNTEER_TASK_DECLINED_REOPENED',
        entityType: 'VOLUNTEER_TASK',
        entityId: taskId,
        newState: { status: task.status, assignedVolunteerId: null },
        reason: input.reason,
      });

      return sanitizeTask(task);
    });
  }

  public async updateTransitStage(
    actor: UserRecord,
    taskId: string,
    nextStage: 'PICKUP_CONFIRMED' | 'IN_TRANSIT'
  ) {
    return this.store.runTransaction((state) => {
      const task = state.volunteerTasks[taskId];
      if (!task) throw new NotFoundError('Volunteer task not found.');

      if (
        actor.role === 'VOLUNTEER' &&
        task.assignedVolunteerId !== actor.userId
      ) {
        throw new ForbiddenError('You may only advance delivery tasks assigned to you.');
      }

      if (nextStage === 'PICKUP_CONFIRMED' && task.status !== 'ACCEPTED') {
        throw new ConflictError('Task must be ACCEPTED before confirming pickup.');
      }
      if (nextStage === 'IN_TRANSIT' && task.status !== 'PICKUP_CONFIRMED' && task.status !== 'ACCEPTED') {
        throw new ConflictError('Task must be picked up or accepted before marking in transit.');
      }

      const ts = nowIso();
      task.status = nextStage;
      task.assignmentHistory.push({
        volunteerUserId: actor.userId,
        volunteerName: actor.fullName,
        action: nextStage,
        timestamp: ts,
      });
      task.updatedAt = ts;

      // Update allocation & lot when stock is dispatched/in-transit
      const alloc = state.allocations[task.allocationId];
      const lot = state.inventoryLots[task.lotId];
      if (alloc && lot && alloc.status !== 'IN_TRANSIT' && alloc.status !== 'DELIVERED') {
        alloc.status = 'IN_TRANSIT';
        alloc.updatedAt = ts;

        const qty = Math.min(alloc.quantity, lot.reservedQuantity);
        if (qty > 0) {
          lot.reservedQuantity -= qty;
          lot.dispatchedQuantity += qty;
          lot.version += 1;
          lot.updatedAt = ts;

          const movId = generateId('MOV');
          state.inventoryMovements[movId] = {
            movementId: movId,
            lotId: lot.lotId,
            organisationId: lot.organisationId,
            centreId: lot.centreId,
            movementType: 'DISPATCHED',
            quantityDelta: -qty,
            referenceType: 'ALLOCATION',
            referenceId: alloc.allocationId,
            actorUserId: actor.userId,
            notes: `Dispatched ${qty} units with volunteer ${actor.fullName} (Task ${taskId}).`,
            timestamp: ts,
          };

          const donation = state.donations[lot.sourceDonationId];
          if (donation) {
            donation.status = 'DISPATCHED';
            donation.statusExplanation = `Dispatched from collection centre toward ${alloc.shelterName}.`;
            donation.updatedAt = ts;
          }
        }
      }

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: `VOLUNTEER_TASK_${nextStage}`,
        entityType: 'VOLUNTEER_TASK',
        entityId: taskId,
        newState: { status: nextStage },
      });

      return sanitizeTask(task);
    });
  }

  /**
   * Issues a fresh secure one-time handover code for the destination shelter recipient
   * (or Platform Admin). Stored strictly as SHA-256 hash; never logged in plaintext.
   */
  public async issueHandoverCode(actor: UserRecord, taskId: string): Promise<{
    taskId: string;
    oneTimeCode: string;
    expiresAt: string;
  }> {
    return this.store.runTransaction((state) => {
      const task = state.volunteerTasks[taskId];
      if (!task) throw new NotFoundError('Delivery task not found.');
      if (
        actor.role !== 'PLATFORM_ADMIN' &&
        actor.organisationId !== task.destinationShelterId
      ) {
        throw new ForbiddenError(
          'Only authorised destination shelter staff or Platform Administrators may generate a handover verification code.'
        );
      }
      if (task.status === 'DELIVERED' || task.status === 'CANCELLED') {
        throw new ConflictError(`Cannot issue handover code for a task in status ${task.status}.`);
      }

      const plainCode = generateOneTimeCode();
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      task.handoverCodeHash = hashSha256(plainCode);
      task.handoverCodeExpiresAt = expiresAt;
      task.handoverCodeUsedAt = undefined;
      task.updatedAt = nowIso();

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId: task.destinationShelterId,
        action: 'HANDOVER_CODE_ISSUED',
        entityType: 'VOLUNTEER_TASK',
        entityId: taskId,
        newState: { expiresAt }, // Never log the plaintext code!
      });

      return { taskId, oneTimeCode: plainCode, expiresAt };
    });
  }

  public async verifyHandover(
    actor: UserRecord,
    input: z.infer<typeof verifyHandoverSchema>
  ): Promise<{ handover: HandoverEventRecord; task: ReturnType<typeof sanitizeTask> }> {
    if (
      actor.role !== 'SHELTER' &&
      actor.role !== 'VOLUNTEER' &&
      !isOrgAdminRole(actor.role) &&
      actor.role !== 'PLATFORM_ADMIN'
    ) {
      throw new ForbiddenError('Not authorised to verify delivery handovers.');
    }

    return this.store.runTransaction((state) => {
      const task = state.volunteerTasks[input.taskId];
      if (!task) throw new NotFoundError('Delivery task not found.');

      if (task.status === 'DELIVERED' || task.handoverCodeUsedAt) {
        logHandoverFailure('Attempted reuse of already verified handover code', {
          actorUserId: actor.userId,
          entityId: input.taskId,
        });
        throw new ConflictError('This handover verification code has already been used.');
      }
      if (task.status === 'CANCELLED') {
        throw new ConflictError('Cancelled tasks cannot complete handover.');
      }
      if (!task.handoverCodeHash || !task.handoverCodeExpiresAt) {
        logHandoverFailure('Handover attempted without issued verification code', {
          actorUserId: actor.userId,
          entityId: input.taskId,
        });
        throw new ValidationError('No active handover code has been issued for this task.');
      }
      if (new Date(task.handoverCodeExpiresAt).getTime() < Date.now()) {
        logHandoverFailure('Expired handover code submitted', {
          actorUserId: actor.userId,
          entityId: input.taskId,
        });
        throw new ValidationError('Handover code has expired. Request a new code from the shelter.');
      }
      if (hashSha256(input.oneTimeCode.trim().toUpperCase()) !== task.handoverCodeHash) {
        logHandoverFailure('Invalid handover verification code submitted', {
          actorUserId: actor.userId,
          entityId: input.taskId,
        });
        throw new ValidationError('Invalid one-time handover verification code.');
      }

      const ts = nowIso();
      const diff = task.expectedQuantity - input.actualQuantity;
      const hasDiscrepancy = diff !== 0;

      // Invalidate code immediately upon verification
      task.handoverCodeUsedAt = ts;
      task.handoverCodeHash = undefined;
      task.status = hasDiscrepancy ? 'DISCREPANCY' : 'DELIVERED';
      task.assignmentHistory.push({
        volunteerUserId: task.assignedVolunteerId || actor.userId,
        volunteerName: task.assignedVolunteerName || actor.fullName,
        action: 'DELIVERED',
        reason: input.deliveryNotes,
        timestamp: ts,
      });
      task.updatedAt = ts;

      const alloc = state.allocations[task.allocationId];
      const req = state.shelterRequests[task.requestId];
      const lot = state.inventoryLots[task.lotId];

      if (alloc) {
        alloc.status = hasDiscrepancy ? 'DISCREPANCY' : 'DELIVERED';
        alloc.updatedAt = ts;
      }

      if (lot) {
        // Reconcile dispatched or reserved into delivered
        const deductFromDispatched = Math.min(lot.dispatchedQuantity, task.expectedQuantity);
        lot.dispatchedQuantity -= deductFromDispatched;
        const remainder = task.expectedQuantity - deductFromDispatched;
        if (remainder > 0) {
          lot.reservedQuantity = Math.max(0, lot.reservedQuantity - remainder);
        }
        lot.deliveredQuantity += input.actualQuantity;
        lot.version += 1;
        lot.updatedAt = ts;

        const movId = generateId('MOV');
        state.inventoryMovements[movId] = {
          movementId: movId,
          lotId: lot.lotId,
          organisationId: lot.organisationId,
          centreId: lot.centreId,
          movementType: 'DELIVERED',
          quantityDelta: input.actualQuantity,
          referenceType: 'HANDOVER',
          referenceId: task.taskId,
          actorUserId: actor.userId,
          notes: `Verified handover at ${task.destinationLocationLabel}: ${input.actualQuantity} of ${task.expectedQuantity} units delivered.`,
          timestamp: ts,
        };

        const donation = state.donations[lot.sourceDonationId];
        if (donation) {
          donation.status = 'DELIVERED';
          donation.statusExplanation = `Verified delivery completed at ${task.destinationLocationLabel}.`;
          donation.updatedAt = ts;
        }
      }

      if (req) {
        req.reservedQuantity = Math.max(0, req.reservedQuantity - task.expectedQuantity);
        req.deliveredQuantity += input.actualQuantity;
        req.remainingQuantity = Math.max(
          0,
          req.requiredQuantity - req.deliveredQuantity - req.reservedQuantity
        );
        req.status =
          req.deliveredQuantity >= req.requiredQuantity
            ? 'FULFILLED'
            : req.reservedQuantity > 0 || req.deliveredQuantity > 0
            ? 'PARTIALLY_ALLOCATED'
            : 'OPEN';
        req.version += 1;
        req.updatedAt = ts;
      }

      const handoverId = generateId('HND');
      const handover: HandoverEventRecord = {
        handoverId,
        taskId: task.taskId,
        allocationId: task.allocationId,
        requestId: task.requestId,
        lotId: task.lotId,
        expectedQuantity: task.expectedQuantity,
        actualQuantity: input.actualQuantity,
        discrepancyQuantity: Math.abs(diff),
        confirmedByUserId: actor.userId,
        confirmedByName: actor.fullName,
        deliveryNotes: input.deliveryNotes,
        discrepancyCreated: hasDiscrepancy,
        timestamp: ts,
      };
      state.handovers[handoverId] = handover;

      if (hasDiscrepancy && alloc) {
        const discId = generateId('DSC');
        state.discrepancies[discId] = {
          discrepancyId: discId,
          handoverId,
          sourceOrganisationId: alloc.sourceOrganisationId,
          receivingOrganisationId: alloc.shelterOrganisationId,
          expectedQuantity: task.expectedQuantity,
          actualQuantity: input.actualQuantity,
          discrepancyQuantity: Math.abs(diff),
          status: 'OPEN',
          reportedByUserId: actor.userId,
          createdAt: ts,
        };
      }

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId: task.destinationShelterId,
        action: hasDiscrepancy ? 'HANDOVER_COMPLETED_WITH_DISCREPANCY' : 'HANDOVER_VERIFIED',
        entityType: 'HANDOVER',
        entityId: handoverId,
        newState: {
          taskId: task.taskId,
          expectedQuantity: task.expectedQuantity,
          actualQuantity: input.actualQuantity,
          discrepancy: diff,
        },
      });

      appendNotification(state, {
        organisationId: task.destinationShelterId,
        eventType: 'DELIVERY_COMPLETED',
        title: `Handover verified for ${task.itemName}`,
        message: `${input.actualQuantity} of ${task.expectedQuantity} expected units confirmed delivered at ${task.destinationLocationLabel}.`,
        entityType: 'HANDOVER',
        entityId: handoverId,
      });

      return { handover, task: sanitizeTask(task) };
    });
  }

  public getHandoverById(handoverId: string) {
    return this.store.read((state) => {
      const handover = state.handovers[handoverId];
      if (!handover) throw new NotFoundError('Handover event not found.');
      return handover;
    });
  }
}
