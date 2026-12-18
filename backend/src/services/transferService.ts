import type { TransactionalStore } from '../repositories/store.ts';
import type {
  InterOrganisationTransferRecord,
  InventoryLotRecord,
  TransferDiscrepancyRecord,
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
  canViewInventoryLot,
  isOrgAdminRole,
} from '../policies/accessPolicies.ts';
import { appendAuditEvent, appendNotification } from './auditAndNotifications.ts';
import { logTransferFailure } from '../utils/logger.ts';
import type { z } from 'zod';
import type {
  approveTransferSchema,
  createTransferSchema,
  dispatchTransferSchema,
  receiveTransferSchema,
  reconcileTransferSchema,
} from '../validators/schemas.ts';

export class TransferService {
  constructor(private readonly store: TransactionalStore) {}

  public getOrganisationNetwork(viewer: UserRecord) {
    return this.store.read((state) => {
      const verifiedOrgs = Object.values(state.organisations).filter(
        (o) => o.verificationStatus === 'VERIFIED'
      );
      const sharedLots = Object.values(state.inventoryLots).filter((lot) => {
        const org = state.organisations[lot.organisationId];
        return canViewInventoryLot(viewer, lot, org) && lot.availableQuantity > 0;
      });
      const centres = Object.values(state.centres).filter(
        (c) => c.verificationStatus === 'VERIFIED'
      );
      const openNetworkNeeds = Object.values(state.shelterRequests).filter(
        (r) =>
          (r.status === 'OPEN' || r.status === 'PARTIALLY_ALLOCATED') &&
          r.remainingQuantity > 0
      );

      return {
        organisations: verifiedOrgs,
        sharedInventory: sharedLots,
        centres,
        openNetworkNeeds,
      };
    });
  }

  public listTransfers(viewer: UserRecord) {
    return this.store.read((state) => {
      const all = Object.values(state.transfers);
      if (viewer.role === 'PLATFORM_ADMIN') {
        return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      }
      return all
        .filter(
          (t) =>
            t.sourceOrganisationId === viewer.organisationId ||
            t.receivingOrganisationId === viewer.organisationId
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
  }

  public listDiscrepancies(viewer: UserRecord) {
    return this.store.read((state) => {
      const all = Object.values(state.discrepancies);
      if (viewer.role === 'PLATFORM_ADMIN') {
        return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      }
      return all
        .filter(
          (d) =>
            d.sourceOrganisationId === viewer.organisationId ||
            d.receivingOrganisationId === viewer.organisationId
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    });
  }

  public async requestTransfer(
    actor: UserRecord,
    input: z.infer<typeof createTransferSchema>
  ): Promise<InterOrganisationTransferRecord> {
    if (
      !isOrgAdminRole(actor.role) &&
      actor.role !== 'SHELTER' &&
      actor.role !== 'COLLECTION_MANAGER' &&
      actor.role !== 'PLATFORM_ADMIN'
    ) {
      throw new ForbiddenError('Only verified organisation staff may request inter-organisation transfers.');
    }

    return this.store.runTransaction((state) => {
      const destCentre = state.centres[input.destinationCentreId];
      if (!destCentre) throw new NotFoundError('Destination centre not found.');
      const receivingOrgId = destCentre.organisationId;

      if (actor.role !== 'PLATFORM_ADMIN') {
        assertOrganisationOwnership(actor, receivingOrgId);
      }

      const sourceOrg = state.organisations[input.sourceOrganisationId];
      const receivingOrg = state.organisations[receivingOrgId];
      assertVerifiedOrganisation(sourceOrg);
      assertVerifiedOrganisation(receivingOrg);

      if (sourceOrg.organisationId === receivingOrg.organisationId) {
        throw new ValidationError('Inter-organisation transfers must occur between two distinct organisations.');
      }

      const lot = state.inventoryLots[input.sourceLotId];
      if (!lot || lot.organisationId !== sourceOrg.organisationId) {
        throw new NotFoundError('Source inventory lot not found at source organisation.');
      }
      if (!canViewInventoryLot(actor, lot, sourceOrg)) {
        throw new ForbiddenError('Source inventory lot is not shared with your organisation.');
      }
      if (lot.condition !== 'READY' || lot.availableQuantity < input.requestedQuantity) {
        logTransferFailure('Transfer request exceeded eligible source lot stock', {
          actorUserId: actor.userId,
          entityId: lot.lotId,
          requestedQuantity: input.requestedQuantity,
          availableQuantity: lot.availableQuantity,
        });
        throw new ConflictError(
          `Requested quantity (${input.requestedQuantity}) exceeds eligible available stock (${lot.availableQuantity}).`
        );
      }

      const transferId = generateId('TRF');
      const ts = nowIso();
      const transfer: InterOrganisationTransferRecord = {
        transferId,
        sourceOrganisationId: sourceOrg.organisationId,
        sourceOrganisationName: sourceOrg.name,
        receivingOrganisationId: receivingOrg.organisationId,
        receivingOrganisationName: receivingOrg.name,
        sourceCentreId: lot.centreId,
        destinationCentreId: destCentre.centreId,
        sourceLotId: lot.lotId,
        itemCategory: lot.itemCategory,
        size: lot.size,
        requestedQuantity: input.requestedQuantity,
        approvedQuantity: 0,
        dispatchedQuantity: 0,
        receivedQuantity: 0,
        status: 'REQUESTED',
        requestedByUserId: actor.userId,
        createdAt: ts,
        updatedAt: ts,
      };
      state.transfers[transferId] = transfer;

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId: receivingOrg.organisationId,
        action: 'INTER_ORG_TRANSFER_REQUESTED',
        entityType: 'TRANSFER',
        entityId: transferId,
        newState: {
          sourceOrganisationId: sourceOrg.organisationId,
          receivingOrganisationId: receivingOrg.organisationId,
          requestedQuantity: input.requestedQuantity,
        },
      });

      appendNotification(state, {
        organisationId: sourceOrg.organisationId,
        eventType: 'TRANSFER_REQUESTED',
        title: `Incoming transfer request from ${receivingOrg.name}`,
        message: `${receivingOrg.name} requested ${input.requestedQuantity} ${lot.itemCategory} (${lot.size}). Source approval required.`,
        entityType: 'TRANSFER',
        entityId: transferId,
      });

      return transfer;
    });
  }

  public async approveTransfer(
    actor: UserRecord,
    transferId: string,
    input: z.infer<typeof approveTransferSchema>
  ) {
    if (
      !isOrgAdminRole(actor.role) &&
      actor.role !== 'COLLECTION_MANAGER' &&
      actor.role !== 'PLATFORM_ADMIN'
    ) {
      throw new ForbiddenError('Only source Organisation Administrators or Collection Managers may approve transfers.');
    }

    return this.store.runTransaction((state) => {
      const transfer = state.transfers[transferId];
      if (!transfer) throw new NotFoundError('Transfer not found.');

      // Source organisation MUST approve outgoing stock
      assertOrganisationOwnership(actor, transfer.sourceOrganisationId);

      if (transfer.status !== 'REQUESTED' && transfer.status !== 'UNDER_REVIEW') {
        throw new ConflictError(`Transfer is in status ${transfer.status} and cannot be approved/rejected.`);
      }

      const ts = nowIso();
      if (input.decision === 'REJECTED') {
        transfer.status = 'REJECTED';
        transfer.approvedByUserId = actor.userId;
        transfer.approvalNote = input.note || 'Transfer declined by source organisation.';
        transfer.updatedAt = ts;

        appendAuditEvent(state, {
          actorUserId: actor.userId,
          actorRole: actor.role,
          organisationId: transfer.sourceOrganisationId,
          action: 'INTER_ORG_TRANSFER_REJECTED',
          entityType: 'TRANSFER',
          entityId: transferId,
          reason: transfer.approvalNote,
        });

        appendNotification(state, {
          organisationId: transfer.receivingOrganisationId,
          eventType: 'TRANSFER_REJECTED',
          title: `Transfer ${transferId} declined`,
          message: `${transfer.sourceOrganisationName} declined the transfer request.`,
          entityType: 'TRANSFER',
          entityId: transferId,
        });

        return transfer;
      }

      const approvedQty = input.approvedQuantity ?? transfer.requestedQuantity;
      if (approvedQty <= 0 || approvedQty > transfer.requestedQuantity) {
        throw new ValidationError(
          `Approved quantity must be between 1 and requested quantity (${transfer.requestedQuantity}).`
        );
      }

      const lot = state.inventoryLots[transfer.sourceLotId];
      if (!lot || lot.availableQuantity < approvedQty) {
        throw new ConflictError(
          `Insufficient available inventory at source lot (${lot?.availableQuantity || 0} available).`
        );
      }

      // Reserve stock atomically ONLY after source approval
      lot.availableQuantity -= approvedQty;
      lot.reservedQuantity += approvedQty;
      lot.status = lot.availableQuantity === 0 ? 'DEPLETED' : lot.availableQuantity <= 10 ? 'LOW_STOCK' : 'AVAILABLE';
      lot.version += 1;
      lot.updatedAt = ts;

      transfer.approvedQuantity = approvedQty;
      transfer.approvedByUserId = actor.userId;
      transfer.approvalNote = input.note;
      transfer.status = 'RESERVED';
      transfer.updatedAt = ts;

      const movId = generateId('MOV');
      state.inventoryMovements[movId] = {
        movementId: movId,
        lotId: lot.lotId,
        organisationId: transfer.sourceOrganisationId,
        centreId: transfer.sourceCentreId,
        movementType: 'RESERVED',
        quantityDelta: -approvedQty,
        referenceType: 'TRANSFER',
        referenceId: transferId,
        actorUserId: actor.userId,
        notes: `Reserved ${approvedQty} units for approved inter-organisation transfer ${transferId} to ${transfer.receivingOrganisationName}.`,
        timestamp: ts,
      };

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId: transfer.sourceOrganisationId,
        action: 'INTER_ORG_TRANSFER_APPROVED_AND_RESERVED',
        entityType: 'TRANSFER',
        entityId: transferId,
        newState: { approvedQuantity: approvedQty, status: 'RESERVED' },
      });

      appendNotification(state, {
        organisationId: transfer.receivingOrganisationId,
        eventType: 'TRANSFER_APPROVED',
        title: `Transfer ${transferId} approved`,
        message: `${transfer.sourceOrganisationName} approved and reserved ${approvedQty} units for transfer.`,
        entityType: 'TRANSFER',
        entityId: transferId,
      });

      return transfer;
    });
  }

  public async dispatchTransfer(
    actor: UserRecord,
    transferId: string,
    input: z.infer<typeof dispatchTransferSchema>
  ) {
    return this.store.runTransaction((state) => {
      const transfer = state.transfers[transferId];
      if (!transfer) throw new NotFoundError('Transfer not found.');
      assertOrganisationOwnership(actor, transfer.sourceOrganisationId);

      if (transfer.status !== 'RESERVED' && transfer.status !== 'APPROVED') {
        throw new ConflictError(`Transfer must be RESERVED before dispatch. Current status: ${transfer.status}.`);
      }
      if (input.dispatchedQuantity > transfer.approvedQuantity) {
        throw new ValidationError(
          `Dispatched quantity (${input.dispatchedQuantity}) cannot exceed approved quantity (${transfer.approvedQuantity}).`
        );
      }

      const lot = state.inventoryLots[transfer.sourceLotId];
      if (!lot || lot.reservedQuantity < input.dispatchedQuantity) {
        throw new ConflictError('Reserved stock insufficient for dispatch.');
      }

      const ts = nowIso();
      lot.reservedQuantity -= input.dispatchedQuantity;
      lot.dispatchedQuantity += input.dispatchedQuantity;
      // Release any un-dispatched approved remainder back to available
      const unDispatched = transfer.approvedQuantity - input.dispatchedQuantity;
      if (unDispatched > 0) {
        lot.reservedQuantity = Math.max(0, lot.reservedQuantity - unDispatched);
        lot.availableQuantity += unDispatched;
      }
      lot.version += 1;
      lot.updatedAt = ts;

      transfer.dispatchedQuantity = input.dispatchedQuantity;
      transfer.dispatchedByUserId = actor.userId;
      transfer.dispatchedAt = ts;
      transfer.status = 'DISPATCHED';
      transfer.updatedAt = ts;

      const movId = generateId('MOV');
      state.inventoryMovements[movId] = {
        movementId: movId,
        lotId: lot.lotId,
        organisationId: transfer.sourceOrganisationId,
        centreId: transfer.sourceCentreId,
        movementType: 'TRANSFER_OUT',
        quantityDelta: -input.dispatchedQuantity,
        referenceType: 'TRANSFER',
        referenceId: transferId,
        actorUserId: actor.userId,
        notes: `Dispatched ${input.dispatchedQuantity} units to ${transfer.receivingOrganisationName}.`,
        timestamp: ts,
      };

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId: transfer.sourceOrganisationId,
        action: 'INTER_ORG_TRANSFER_DISPATCHED',
        entityType: 'TRANSFER',
        entityId: transferId,
        newState: { dispatchedQuantity: input.dispatchedQuantity, status: 'DISPATCHED' },
      });

      appendNotification(state, {
        organisationId: transfer.receivingOrganisationId,
        eventType: 'TRANSFER_DISPATCHED',
        title: `Transfer ${transferId} dispatched`,
        message: `${input.dispatchedQuantity} ${transfer.itemCategory} dispatched from ${transfer.sourceOrganisationName}. Confirm receipt on arrival.`,
        entityType: 'TRANSFER',
        entityId: transferId,
      });

      return transfer;
    });
  }

  public async receiveTransfer(
    actor: UserRecord,
    transferId: string,
    input: z.infer<typeof receiveTransferSchema>
  ) {
    return this.store.runTransaction((state) => {
      const transfer = state.transfers[transferId];
      if (!transfer) throw new NotFoundError('Transfer not found.');
      assertOrganisationOwnership(actor, transfer.receivingOrganisationId);

      if (transfer.status !== 'DISPATCHED') {
        throw new ConflictError(`Transfer must be DISPATCHED before confirming receipt. Current status: ${transfer.status}.`);
      }

      const ts = nowIso();
      transfer.receivedQuantity = input.receivedQuantity;
      transfer.receivedByUserId = actor.userId;
      transfer.receivedAt = ts;
      transfer.conditionOnReceipt = input.condition;
      transfer.receiptNotes = input.notes;
      transfer.updatedAt = ts;

      const sourceLot = state.inventoryLots[transfer.sourceLotId];
      let discrepancy: TransferDiscrepancyRecord | undefined;
      let destinationLot: InventoryLotRecord | undefined;

      // Credit receiving inventory with actual physically received READY stock
      if (input.receivedQuantity > 0 && input.condition === 'READY') {
        const destLotId = generateId('LOT');
        destinationLot = {
          lotId: destLotId,
          itemName: sourceLot?.itemName || `${transfer.itemCategory} (Transfer)`,
          itemCategory: transfer.itemCategory,
          size: transfer.size,
          centreId: transfer.destinationCentreId,
          organisationId: transfer.receivingOrganisationId,
          sourceDonationId: transferId,
          condition: 'READY',
          receivedQuantity: input.receivedQuantity,
          acceptedQuantity: input.receivedQuantity,
          rejectedQuantity: 0,
          availableQuantity: input.receivedQuantity,
          reservedQuantity: 0,
          dispatchedQuantity: 0,
          deliveredQuantity: 0,
          status: input.receivedQuantity <= 10 ? 'LOW_STOCK' : 'AVAILABLE',
          version: 1,
          createdAt: ts,
          updatedAt: ts,
        };
        state.inventoryLots[destLotId] = destinationLot;

        const inMovId = generateId('MOV');
        state.inventoryMovements[inMovId] = {
          movementId: inMovId,
          lotId: destLotId,
          organisationId: transfer.receivingOrganisationId,
          centreId: transfer.destinationCentreId,
          movementType: 'TRANSFER_IN',
          quantityDelta: input.receivedQuantity,
          referenceType: 'TRANSFER',
          referenceId: transferId,
          actorUserId: actor.userId,
          notes: `Received ${input.receivedQuantity} units from ${transfer.sourceOrganisationName} (Transfer ${transferId}).`,
          timestamp: ts,
        };
      }

      const diff = transfer.dispatchedQuantity - input.receivedQuantity;
      if (diff !== 0 || input.condition !== 'READY') {
        // Transfer Discrepancy: preserve original dispatched & received values, DO NOT falsely complete!
        transfer.status = 'RECONCILIATION_REQUIRED';
        const discId = generateId('DSC');
        discrepancy = {
          discrepancyId: discId,
          transferId,
          sourceOrganisationId: transfer.sourceOrganisationId,
          receivingOrganisationId: transfer.receivingOrganisationId,
          expectedQuantity: transfer.dispatchedQuantity,
          actualQuantity: input.receivedQuantity,
          discrepancyQuantity: Math.abs(diff),
          status: 'OPEN',
          reportedByUserId: actor.userId,
          createdAt: ts,
        };
        state.discrepancies[discId] = discrepancy;

        appendAuditEvent(state, {
          actorUserId: actor.userId,
          actorRole: actor.role,
          organisationId: transfer.receivingOrganisationId,
          action: 'TRANSFER_DISCREPANCY_REPORTED',
          entityType: 'TRANSFER_DISCREPANCY',
          entityId: discId,
          newState: {
            transferId,
            dispatchedQuantity: transfer.dispatchedQuantity,
            receivedQuantity: input.receivedQuantity,
            difference: diff,
          },
          reason: input.notes || 'Quantity or condition discrepancy detected on transfer receipt.',
        });

        appendNotification(state, {
          recipientRole: 'PLATFORM_ADMIN',
          eventType: 'TRANSFER_DISCREPANCY',
          title: `Discrepancy on transfer ${transferId}`,
          message: `${transfer.dispatchedQuantity} dispatched vs ${input.receivedQuantity} received (difference: ${Math.abs(diff)}). Investigation required.`,
          entityType: 'TRANSFER',
          entityId: transferId,
        });
      } else {
        transfer.status = 'COMPLETED';
        if (sourceLot) {
          sourceLot.dispatchedQuantity = Math.max(0, sourceLot.dispatchedQuantity - input.receivedQuantity);
          sourceLot.deliveredQuantity += input.receivedQuantity;
          sourceLot.updatedAt = ts;
        }
        appendAuditEvent(state, {
          actorUserId: actor.userId,
          actorRole: actor.role,
          organisationId: transfer.receivingOrganisationId,
          action: 'INTER_ORG_TRANSFER_COMPLETED',
          entityType: 'TRANSFER',
          entityId: transferId,
          newState: { receivedQuantity: input.receivedQuantity, status: 'COMPLETED' },
        });
      }

      return { transfer, discrepancy, destinationLot };
    });
  }

  public async reconcileTransfer(
    actor: UserRecord,
    transferId: string,
    input: z.infer<typeof reconcileTransferSchema>
  ) {
    if (actor.role !== 'PLATFORM_ADMIN' && !isOrgAdminRole(actor.role)) {
      throw new ForbiddenError('Only Administrators may reconcile transfer discrepancies.');
    }

    return this.store.runTransaction((state) => {
      const transfer = state.transfers[transferId];
      if (!transfer) throw new NotFoundError('Transfer not found.');
      if (transfer.status !== 'RECONCILIATION_REQUIRED') {
        throw new ConflictError('Only transfers marked RECONCILIATION_REQUIRED can be reconciled.');
      }

      const ts = nowIso();
      transfer.status = 'COMPLETED';
      transfer.updatedAt = ts;

      const openDiscrepancy = Object.values(state.discrepancies).find(
        (d) => d.transferId === transferId && d.status !== 'RESOLVED'
      );
      if (openDiscrepancy) {
        openDiscrepancy.status = 'RESOLVED';
        openDiscrepancy.resolvedByUserId = actor.userId;
        openDiscrepancy.resolutionNotes = input.resolutionNotes;
        openDiscrepancy.resolvedAt = ts;
      }

      const sourceLot = state.inventoryLots[transfer.sourceLotId];
      if (sourceLot) {
        sourceLot.dispatchedQuantity = Math.max(
          0,
          sourceLot.dispatchedQuantity - transfer.dispatchedQuantity
        );
        sourceLot.deliveredQuantity += transfer.receivedQuantity;
        sourceLot.updatedAt = ts;
      }

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: 'TRANSFER_DISCREPANCY_RECONCILED',
        entityType: 'TRANSFER',
        entityId: transferId,
        newState: {
          preservedDispatched: transfer.dispatchedQuantity,
          preservedReceived: transfer.receivedQuantity,
          status: 'COMPLETED',
        },
        reason: input.resolutionNotes,
      });

      return { transfer, discrepancy: openDiscrepancy };
    });
  }
}
