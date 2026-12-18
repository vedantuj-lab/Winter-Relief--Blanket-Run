import type {
  DonationBatchRecord,
  InventoryLotRecord,
  OrganisationRecord,
  UserRecord,
} from '../models/types.ts';
import { ForbiddenError } from '../utils/errors.ts';

/**
 * Enforces organisation-level data isolation:
 * Only PLATFORM_ADMIN or members belonging to targetOrganisationId may mutate that organisation's inventory/records.
 */
export function assertOrganisationOwnership(user: UserRecord, targetOrganisationId: string): void {
  if (user.role === 'PLATFORM_ADMIN') return;
  if (!user.organisationId || user.organisationId !== targetOrganisationId) {
    throw new ForbiddenError(
      'Organisation isolation policy: you cannot modify another organisation’s records or inventory.'
    );
  }
}

export function assertVerifiedOrganisation(org: OrganisationRecord | undefined): asserts org is OrganisationRecord {
  if (!org) {
    throw new ForbiddenError('Associated organisation record was not found.');
  }
  if (org.verificationStatus !== 'VERIFIED') {
    throw new ForbiddenError(
      `Organisation "${org.name}" is ${org.verificationStatus}. Only verified organisations may perform this operation.`
    );
  }
}

/**
 * Determines whether a viewer can see a given inventory lot based on sharing visibility settings.
 */
export function canViewInventoryLot(
  viewer: UserRecord,
  lot: InventoryLotRecord,
  sourceOrg: OrganisationRecord | undefined
): boolean {
  if (viewer.role === 'PLATFORM_ADMIN') return true;
  if (viewer.organisationId && viewer.organisationId === lot.organisationId) return true;
  if (!sourceOrg || sourceOrg.verificationStatus !== 'VERIFIED') return false;
  if (lot.condition !== 'READY' || lot.availableQuantity <= 0) return false;

  switch (sourceOrg.sharingVisibility) {
    case 'ALL_VERIFIED':
      return viewer.role !== 'DONOR';
    case 'APPROVED_PARTNERS':
      return Boolean(
        viewer.organisationId && sourceOrg.approvedPartnerIds.includes(viewer.organisationId)
      );
    case 'ADMIN_ONLY':
    case 'PRIVATE':
    default:
      return false;
  }
}

/**
 * Redacts private donor street addresses from donation views unless viewer is the donor themselves
 * or authorised collection/platform staff handling that pickup.
 */
export function isOrgAdminRole(role: string): boolean {
  return role === 'ORGANISATION_ADMIN' || role === 'NGO_ADMIN';
}

export function sanitizeDonationForViewer(
  donation: DonationBatchRecord,
  viewer: UserRecord
): Omit<DonationBatchRecord, 'privatePickupAddress'> & { privatePickupAddress?: string } {
  const isOwner = viewer.userId === donation.donorUserId;
  const isHandlingCentreStaff =
    (viewer.role === 'COLLECTION_MANAGER' || isOrgAdminRole(viewer.role)) &&
    viewer.organisationId === donation.targetOrganisationId;
  const isPlatformAdmin = viewer.role === 'PLATFORM_ADMIN';

  if (isOwner || isHandlingCentreStaff || isPlatformAdmin) {
    return donation;
  }
  const { privatePickupAddress: _redacted, ...safe } = donation;
  return safe;
}
