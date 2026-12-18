import type { TransactionalStore } from '../repositories/store.ts';
import type {
  DonationBatchRecord,
  InspectionRecord,
  InventoryLotRecord,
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
  isOrgAdminRole,
  sanitizeDonationForViewer,
} from '../policies/accessPolicies.ts';
import { appendAuditEvent, appendNotification } from './auditAndNotifications.ts';
import type { z } from 'zod';
import type {
  createDonationSchema,
  inspectDonationSchema,
  receiveDonationSchema,
} from '../validators/schemas.ts';

export class DonationService {
  constructor(private readonly store: TransactionalStore) {}

  public async createDonation(
    actor: UserRecord,
    input: z.infer<typeof createDonationSchema>
  ): Promise<DonationBatchRecord> {
    if (actor.role !== 'DONOR' && actor.role !== 'PLATFORM_ADMIN') {
      throw new ForbiddenError('Only registered donors may submit donation pledges.');
    }

    return this.store.runTransaction((state) => {
      const centre = state.centres[input.targetCentreId];
      if (!centre) {
        throw new NotFoundError('Selected collection centre not found.');
      }
      const org = state.organisations[centre.organisationId];
      if (!org || org.verificationStatus !== 'VERIFIED') {
        throw new ValidationError('Target collection centre must belong to a verified organisation.');
      }

      const donationId = generateId('DON');
      const ts = nowIso();
      const status = input.fulfillmentMode === 'PICKUP' ? 'SCHEDULED' : 'PLEDGED';
      const statusExplanation =
        status === 'SCHEDULED'
          ? `Pickup scheduled in ${input.collectionZoneLabel}. Not yet physically received by ${centre.name}.`
          : `Pledged for drop-off at ${centre.name}. Awaiting physical receipt and inspection.`;

      const donation: DonationBatchRecord = {
        donationId,
        donorUserId: actor.userId,
        donorDisplayName: actor.fullName,
        targetCentreId: centre.centreId,
        targetOrganisationId: centre.organisationId,
        itemName: input.itemName,
        itemCategory: input.itemCategory,
        size: input.size,
        pledgedQuantity: input.quantity,
        receivedQuantity: 0,
        acceptedQuantity: 0,
        rejectedQuantity: 0,
        fulfillmentMode: input.fulfillmentMode,
        collectionZoneLabel: input.collectionZoneLabel,
        privatePickupAddress: input.privatePickupAddress,
        preferredDate: input.preferredDate,
        photoKeys: input.photoKeys || [],
        conditionNote: input.conditionNote,
        notes: input.notes,
        status,
        statusExplanation,
        createdAt: ts,
        updatedAt: ts,
      };
      state.donations[donationId] = donation;

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId: centre.organisationId,
        action: 'DONATION_PLEDGED',
        entityType: 'DONATION',
        entityId: donationId,
        newState: {
          pledgedQuantity: donation.pledgedQuantity,
          status: donation.status,
          targetCentreId: centre.centreId,
        },
      });

      appendNotification(state, {
        recipientUserId: actor.userId,
        eventType: status === 'SCHEDULED' ? 'DONATION_SCHEDULED' : 'DONATION_PLEDGED',
        title: `Donation ${donationId} ${status.toLowerCase()}`,
        message: `Your pledge of ${donation.pledgedQuantity} ${donation.itemName} to ${centre.name} is recorded.`,
        entityType: 'DONATION',
        entityId: donationId,
      });

      appendNotification(state, {
        organisationId: centre.organisationId,
        recipientRole: 'COLLECTION_MANAGER',
        eventType: 'INCOMING_DONATION_PLEDGED',
        title: 'New incoming winter donation',
        message: `${donation.pledgedQuantity} ${donation.itemName} (${donation.size}) ${status.toLowerCase()} for ${centre.name}.`,
        entityType: 'DONATION',
        entityId: donationId,
      });

      return donation;
    });
  }

  public listDonations(viewer: UserRecord) {
    return this.store.read((state) => {
      const all = Object.values(state.donations);
      let visible = all;
      if (viewer.role === 'DONOR') {
        visible = all.filter((d) => d.donorUserId === viewer.userId);
      } else if (viewer.role !== 'PLATFORM_ADMIN') {
        visible = all.filter((d) => d.targetOrganisationId === viewer.organisationId);
      }
      return visible
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((d) => sanitizeDonationForViewer(d, viewer));
    });
  }

  public getDonationById(donationId: string, viewer: UserRecord) {
    return this.store.read((state) => {
      const donation = state.donations[donationId];
      if (!donation) throw new NotFoundError('Donation not found.');
      if (
        viewer.role === 'DONOR' &&
        donation.donorUserId !== viewer.userId
      ) {
        throw new ForbiddenError('You may only view your own donation records.');
      }
      if (
        viewer.role !== 'DONOR' &&
        viewer.role !== 'PLATFORM_ADMIN' &&
        viewer.organisationId !== donation.targetOrganisationId
      ) {
        throw new ForbiddenError('You may only view donations assigned to your organisation.');
      }
      const inspections = Object.values(state.inspections).filter(
        (i) => i.donationId === donationId
      );
      return {
        donation: sanitizeDonationForViewer(donation, viewer),
        inspections,
      };
    });
  }

  public async receiveDonation(
    actor: UserRecord,
    donationId: string,
    input: z.infer<typeof receiveDonationSchema>
  ): Promise<DonationBatchRecord> {
    if (
      actor.role !== 'COLLECTION_MANAGER' &&
      !isOrgAdminRole(actor.role) &&
      actor.role !== 'PLATFORM_ADMIN'
    ) {
      throw new ForbiddenError('Only Collection Centre staff or Administrators may confirm physical receipt.');
    }

    return this.store.runTransaction((state) => {
      const donation = state.donations[donationId];
      if (!donation) throw new NotFoundError('Donation not found.');
      assertOrganisationOwnership(actor, donation.targetOrganisationId);

      if (donation.status !== 'PLEDGED' && donation.status !== 'SCHEDULED') {
        throw new ConflictError(
          `Donation ${donationId} is already in status ${donation.status} and cannot be received again.`
        );
      }
      if (input.receivedQuantity <= 0) {
        throw new ValidationError('Actual received quantity must be greater than zero.');
      }

      const prevStatus = donation.status;
      const discrepancy = donation.pledgedQuantity - input.receivedQuantity;
      const ts = nowIso();

      donation.receivedQuantity = input.receivedQuantity;
      donation.receivedByUserId = actor.userId;
      donation.receivedAt = ts;
      donation.status = 'RECEIVED';
      donation.discrepancyNote =
        discrepancy !== 0
          ? input.discrepancyNote ||
            `Pledged ${donation.pledgedQuantity}, physically received ${input.receivedQuantity} (difference: ${discrepancy}).`
          : input.discrepancyNote;
      donation.statusExplanation =
        discrepancy !== 0
          ? `Physically received ${input.receivedQuantity} of ${donation.pledgedQuantity} pledged units. Pending quality inspection.`
          : `All ${input.receivedQuantity} pledged units physically received at collection centre. Pending quality inspection.`;
      donation.updatedAt = ts;

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId: donation.targetOrganisationId,
        action: 'DONATION_PHYSICALLY_RECEIVED',
        entityType: 'DONATION',
        entityId: donationId,
        previousState: { status: prevStatus, receivedQuantity: 0 },
        newState: {
          status: donation.status,
          receivedQuantity: input.receivedQuantity,
          pledgedQuantity: donation.pledgedQuantity,
          discrepancy,
        },
        reason: donation.discrepancyNote,
      });

      appendNotification(state, {
        recipientUserId: donation.donorUserId,
        eventType: 'DONATION_RECEIVED',
        title: `Donation ${donationId} physically received`,
        message: `${input.receivedQuantity} units of ${donation.itemName} were received and queued for quality inspection.`,
        entityType: 'DONATION',
        entityId: donationId,
      });

      return donation;
    });
  }

  public async inspectDonation(
    actor: UserRecord,
    donationId: string,
    input: z.infer<typeof inspectDonationSchema>
  ): Promise<{ donation: DonationBatchRecord; inspection: InspectionRecord; inventoryLot?: InventoryLotRecord }> {
    if (
      actor.role !== 'COLLECTION_MANAGER' &&
      !isOrgAdminRole(actor.role) &&
      actor.role !== 'PLATFORM_ADMIN'
    ) {
      throw new ForbiddenError('Only Collection Centre staff or Administrators may perform quality inspections.');
    }

    return this.store.runTransaction((state) => {
      const donation = state.donations[donationId];
      if (!donation) throw new NotFoundError('Donation not found.');
      assertOrganisationOwnership(actor, donation.targetOrganisationId);

      // Rule: Only physically received stock can be inspected
      if (donation.status !== 'RECEIVED' && donation.status !== 'UNDER_INSPECTION') {
        throw new ConflictError(
          `Donation must be physically RECEIVED before inspection. Current status: ${donation.status}.`
        );
      }

      const totalInspected =
        input.acceptedQuantity + input.conditionalQuantity + input.rejectedQuantity;
      if (totalInspected !== donation.receivedQuantity) {
        throw new ValidationError(
          `Accepted (${input.acceptedQuantity}) + Conditional (${input.conditionalQuantity}) + Rejected (${input.rejectedQuantity}) must equal received quantity (${donation.receivedQuantity}).`
        );
      }

      const ts = nowIso();
      const inspectionId = generateId('INSP');
      const inspection: InspectionRecord = {
        inspectionId,
        donationId,
        centreId: donation.targetCentreId,
        organisationId: donation.targetOrganisationId,
        inspectorUserId: actor.userId,
        inspectorName: actor.fullName,
        inspectionTimestamp: ts,
        receivedQuantity: donation.receivedQuantity,
        acceptedQuantity: input.acceptedQuantity,
        conditionalQuantity: input.conditionalQuantity,
        rejectedQuantity: input.rejectedQuantity,
        condition: input.condition,
        checklist: input.checklist,
        reason: input.reason,
        notes: input.notes,
        createdAt: ts,
      };
      state.inspections[inspectionId] = inspection;

      donation.acceptedQuantity = input.acceptedQuantity;
      donation.rejectedQuantity = input.rejectedQuantity;

      if (input.acceptedQuantity === donation.receivedQuantity) {
        donation.status = 'ACCEPTED';
        donation.statusExplanation = `Inspection passed: all ${input.acceptedQuantity} units accepted into verified inventory.`;
      } else if (input.acceptedQuantity > 0) {
        donation.status = 'PARTIALLY_ACCEPTED';
        donation.statusExplanation = `${input.acceptedQuantity} units accepted into inventory; ${input.rejectedQuantity} rejected (${input.reason}).`;
      } else if (input.conditionalQuantity > 0) {
        donation.status = 'UNDER_INSPECTION';
        donation.statusExplanation = `${input.conditionalQuantity} units flagged CONDITIONAL for coordinator review.`;
      } else {
        donation.status = 'REJECTED';
        donation.statusExplanation = `Inspection rejected all ${input.rejectedQuantity} units (${input.reason}). Not entered into allocatable stock.`;
      }
      donation.updatedAt = ts;

      // Movement for physical receipt
      const recvMoveId = generateId('MOV');
      state.inventoryMovements[recvMoveId] = {
        movementId: recvMoveId,
        lotId: `PENDING-${donationId}`,
        organisationId: donation.targetOrganisationId,
        centreId: donation.targetCentreId,
        movementType: 'RECEIVED',
        quantityDelta: donation.receivedQuantity,
        referenceType: 'DONATION',
        referenceId: donationId,
        actorUserId: actor.userId,
        notes: `Physically received ${donation.receivedQuantity} ${donation.itemName}`,
        timestamp: donation.receivedAt || ts,
      };

      let inventoryLot: InventoryLotRecord | undefined;

      // Only ACCEPTED stock enters normal available inventory!
      if (input.acceptedQuantity > 0) {
        const lotId = generateId('LOT');
        inventoryLot = {
          lotId,
          itemName: donation.itemName,
          itemCategory: donation.itemCategory,
          size: donation.size,
          centreId: donation.targetCentreId,
          organisationId: donation.targetOrganisationId,
          sourceDonationId: donationId,
          condition: 'READY',
          receivedQuantity: donation.receivedQuantity,
          acceptedQuantity: input.acceptedQuantity,
          rejectedQuantity: input.rejectedQuantity,
          availableQuantity: input.acceptedQuantity,
          reservedQuantity: 0,
          dispatchedQuantity: 0,
          deliveredQuantity: 0,
          status: input.acceptedQuantity <= 10 ? 'LOW_STOCK' : 'AVAILABLE',
          version: 1,
          createdAt: ts,
          updatedAt: ts,
        };
        state.inventoryLots[lotId] = inventoryLot;

        const accMoveId = generateId('MOV');
        state.inventoryMovements[accMoveId] = {
          movementId: accMoveId,
          lotId,
          organisationId: donation.targetOrganisationId,
          centreId: donation.targetCentreId,
          movementType: 'INSPECTED_ACCEPTED',
          quantityDelta: input.acceptedQuantity,
          referenceType: 'INSPECTION',
          referenceId: inspectionId,
          actorUserId: actor.userId,
          notes: `Inspection ${inspectionId} accepted ${input.acceptedQuantity} units into READY stock.`,
          timestamp: ts,
        };
      }

      // Rejected items are recorded in quarantine/ledger and NEVER enter normal available inventory
      if (input.rejectedQuantity > 0) {
        const rejLotId = generateId('REJ');
        state.inventoryLots[rejLotId] = {
          lotId: rejLotId,
          itemName: donation.itemName,
          itemCategory: donation.itemCategory,
          size: donation.size,
          centreId: donation.targetCentreId,
          organisationId: donation.targetOrganisationId,
          sourceDonationId: donationId,
          condition: 'REJECTED',
          receivedQuantity: donation.receivedQuantity,
          acceptedQuantity: 0,
          rejectedQuantity: input.rejectedQuantity,
          availableQuantity: 0, // Strictly zero available!
          reservedQuantity: 0,
          dispatchedQuantity: 0,
          deliveredQuantity: 0,
          status: 'REJECTED_QUARANTINE',
          version: 1,
          createdAt: ts,
          updatedAt: ts,
        };

        const rejMoveId = generateId('MOV');
        state.inventoryMovements[rejMoveId] = {
          movementId: rejMoveId,
          lotId: rejLotId,
          organisationId: donation.targetOrganisationId,
          centreId: donation.targetCentreId,
          movementType: 'INSPECTED_REJECTED',
          quantityDelta: input.rejectedQuantity,
          referenceType: 'INSPECTION',
          referenceId: inspectionId,
          actorUserId: actor.userId,
          notes: `Rejected ${input.rejectedQuantity} units: ${input.reason}`,
          timestamp: ts,
        };
      }

      appendAuditEvent(state, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        organisationId: donation.targetOrganisationId,
        action: 'DONATION_INSPECTED',
        entityType: 'INSPECTION',
        entityId: inspectionId,
        newState: {
          donationId,
          receivedQuantity: donation.receivedQuantity,
          acceptedQuantity: input.acceptedQuantity,
          rejectedQuantity: input.rejectedQuantity,
          condition: input.condition,
        },
        reason: input.reason,
      });

      appendNotification(state, {
        recipientUserId: donation.donorUserId,
        eventType: 'INSPECTION_COMPLETED',
        title: `Inspection completed for ${donationId}`,
        message: donation.statusExplanation,
        entityType: 'DONATION',
        entityId: donationId,
      });

      return { donation, inspection, inventoryLot };
    });
  }
}
