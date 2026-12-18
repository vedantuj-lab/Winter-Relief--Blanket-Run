import type { TransactionalStore } from '../repositories/store.ts';
import type { OperationalLocation, UserRecord } from '../models/types.ts';
import { ForbiddenError, NotFoundError } from '../utils/errors.ts';
import { isOrgAdminRole } from '../policies/accessPolicies.ts';

export class AnalyticsAndMapService {
  constructor(private readonly store: TransactionalStore) {}

  public getOverviewAnalytics(filters?: {
    organisationId?: string;
    centreId?: string;
    category?: string;
    shelterId?: string;
  }) {
    return this.store.read((state) => {
      let donations = Object.values(state.donations);
      let lots = Object.values(state.inventoryLots);
      let requests = Object.values(state.shelterRequests);
      let transfers = Object.values(state.transfers);
      let tasks = Object.values(state.volunteerTasks);
      let redistributions = Object.values(state.redistributions);

      if (filters?.organisationId) {
        donations = donations.filter((d) => d.targetOrganisationId === filters.organisationId);
        lots = lots.filter((l) => l.organisationId === filters.organisationId);
        requests = requests.filter((r) => r.shelterOrganisationId === filters.organisationId);
        transfers = transfers.filter(
          (t) =>
            t.sourceOrganisationId === filters.organisationId ||
            t.receivingOrganisationId === filters.organisationId
        );
      }
      if (filters?.centreId) {
        donations = donations.filter((d) => d.targetCentreId === filters.centreId);
        lots = lots.filter((l) => l.centreId === filters.centreId);
        tasks = tasks.filter((t) => t.sourceCentreId === filters.centreId);
      }
      if (filters?.category) {
        donations = donations.filter((d) => d.itemCategory === filters.category);
        lots = lots.filter((l) => l.itemCategory === filters.category);
        requests = requests.filter((r) => r.itemCategory === filters.category);
      }
      if (filters?.shelterId) {
        requests = requests.filter((r) => r.shelterOrganisationId === filters.shelterId);
      }

      const pledgedQuantity = donations.reduce((s, d) => s + d.pledgedQuantity, 0);
      const receivedQuantity = donations.reduce((s, d) => s + d.receivedQuantity, 0);
      const acceptedQuantity = donations.reduce((s, d) => s + d.acceptedQuantity, 0);
      const rejectedQuantity = donations.reduce((s, d) => s + d.rejectedQuantity, 0);

      const availableInventory = lots
        .filter((l) => l.condition === 'READY')
        .reduce((s, l) => s + l.availableQuantity, 0);
      const reservedInventory = lots.reduce((s, l) => s + l.reservedQuantity, 0);
      const dispatchedQuantity = lots.reduce((s, l) => s + l.dispatchedQuantity, 0);
      const deliveredQuantity = lots.reduce((s, l) => s + l.deliveredQuantity, 0);

      const totalRequired = requests
        .filter((r) => r.status !== 'CANCELLED')
        .reduce((s, r) => s + r.requiredQuantity, 0);
      const totalDeliveredReq = requests
        .filter((r) => r.status !== 'CANCELLED')
        .reduce((s, r) => s + r.deliveredQuantity, 0);
      const outstandingShelterNeeds = requests
        .filter((r) => r.status !== 'CANCELLED')
        .reduce((s, r) => s + r.remainingQuantity, 0);

      const fulfilmentPercentage =
        totalRequired > 0 ? Math.round((totalDeliveredReq / totalRequired) * 100) : 0;

      const openReqs = requests.filter(
        (r) => r.status === 'OPEN' || r.status === 'PARTIALLY_ALLOCATED'
      );
      const avgWaitingHours =
        openReqs.length > 0
          ? Math.round(
              openReqs.reduce(
                (sum, r) => sum + Math.max(0, (Date.now() - new Date(r.createdAt).getTime()) / 3600000),
                0
              ) / openReqs.length
            )
          : 0;

      const completedTransfers = transfers.filter((t) => t.status === 'COMPLETED').length;
      const discrepancyTransfers = transfers.filter(
        (t) => t.status === 'RECONCILIATION_REQUIRED'
      ).length;
      const finishedTransfers = completedTransfers + discrepancyTransfers;
      const transferSuccessRate =
        finishedTransfers > 0 ? Math.round((completedTransfers / finishedTransfers) * 100) : 0;
      const transferDiscrepancyRate =
        finishedTransfers > 0 ? Math.round((discrepancyTransfers / finishedTransfers) * 100) : 0;

      const completedTasks = tasks.filter((t) => t.status === 'DELIVERED').length;
      const activeTasks = tasks.filter(
        (t) => t.status === 'AVAILABLE' || t.status === 'ACCEPTED' || t.status === 'IN_TRANSIT' || t.status === 'PICKUP_CONFIRMED'
      ).length;

      const categoryBreakdown = ['BLANKETS', 'JACKETS', 'SWEATERS', 'WINTER_CLOTHING', 'WINTER_ESSENTIALS'].map(
        (cat) => ({
          category: cat,
          available: lots
            .filter((l) => l.itemCategory === cat && l.condition === 'READY')
            .reduce((s, l) => s + l.availableQuantity, 0),
          reserved: lots
            .filter((l) => l.itemCategory === cat)
            .reduce((s, l) => s + l.reservedQuantity, 0),
          delivered: lots
            .filter((l) => l.itemCategory === cat)
            .reduce((s, l) => s + l.deliveredQuantity, 0),
          unmetNeed: requests
            .filter((r) => r.itemCategory === cat && r.status !== 'CANCELLED')
            .reduce((s, r) => s + r.remainingQuantity, 0),
        })
      );

      const hasDemoData =
        donations.some((d) => d.isDemoData) ||
        lots.some((l) => l.isDemoData) ||
        requests.some((r) => r.isDemoData);

      return {
        hasDemoData,
        totals: {
          pledgedQuantity,
          receivedQuantity,
          acceptedQuantity,
          rejectedQuantity,
          availableInventory,
          reservedInventory,
          dispatchedQuantity,
          deliveredQuantity,
          outstandingShelterNeeds,
          fulfilmentPercentage,
          avgWaitingHours,
          transferSuccessRate,
          transferDiscrepancyRate,
          completedTasks,
          activeTasks,
          redistributionCount: redistributions.length,
          registeredUsers: Object.keys(state.users).length,
          totalOrganisations: Object.keys(state.organisations).length,
          verifiedOrganisations: Object.values(state.organisations).filter(
            (o) => o.verificationStatus === 'VERIFIED'
          ).length,
          pendingOrganisations: Object.values(state.organisations).filter(
            (o) => o.verificationStatus === 'PENDING'
          ).length,
          activeShelters: Object.values(state.organisations).filter(
            (o) => o.type === 'SHELTER' && o.verificationStatus === 'VERIFIED'
          ).length,
          collectionCentresCount: Object.values(state.centres).filter(
            (c) => c.verificationStatus === 'VERIFIED'
          ).length,
          pendingAllocationsCount: requests.filter(
            (r) => r.status !== 'CANCELLED' && r.status !== 'FULFILLED' && r.remainingQuantity > 0
          ).length,
          pendingTransfersCount: transfers.filter((t) =>
            ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'RESERVED', 'DISPATCHED'].includes(t.status)
          ).length,
          openDiscrepancies: Object.values(state.discrepancies).filter(
            (d) => d.status !== 'RESOLVED'
          ).length,
        },
        categoryBreakdown,
      };
    });
  }

  public getPublicOperationalSnapshot() {
    // Safe non-PII summary for the landing page live status block (only actual records)
    return this.store.read((state) => {
      const orgs = Object.values(state.organisations).filter(
        (o) => o.verificationStatus === 'VERIFIED'
      );
      const lots = Object.values(state.inventoryLots).filter((l) => l.condition === 'READY');
      const reqs = Object.values(state.shelterRequests).filter((r) => r.status !== 'CANCELLED');
      const handovers = Object.values(state.handovers);
      const containsDemoData =
        orgs.some((o) => o.isDemoData) || lots.some((l) => l.isDemoData);

      return {
        containsDemoData,
        verifiedOrganisations: orgs.length,
        collectionCentres: Object.values(state.centres).filter(
          (c) => c.verificationStatus === 'VERIFIED'
        ).length,
        availableUnits: lots.reduce((s, l) => s + l.availableQuantity, 0),
        deliveredUnits: lots.reduce((s, l) => s + l.deliveredQuantity, 0),
        activeRequests: reqs.filter((r) => r.remainingQuantity > 0).length,
        verifiedHandovers: handovers.length,
      };
    });
  }

  public getOperationalLocations(viewer?: UserRecord): OperationalLocation[] {
    return this.store.read((state) => {
      const locations: OperationalLocation[] = [];

      for (const org of Object.values(state.organisations)) {
        if (
          org.verificationStatus !== 'VERIFIED' &&
          viewer?.role !== 'PLATFORM_ADMIN' &&
          viewer?.organisationId !== org.organisationId
        ) {
          continue;
        }
        const openNeedUnits = Object.values(state.shelterRequests)
          .filter(
            (r) =>
              r.shelterOrganisationId === org.organisationId &&
              r.status !== 'CANCELLED' &&
              r.status !== 'FULFILLED'
          )
          .reduce((s, r) => s + r.remainingQuantity, 0);

        const availableUnits = Object.values(state.inventoryLots)
          .filter((l) => l.organisationId === org.organisationId && l.condition === 'READY')
          .reduce((s, l) => s + l.availableQuantity, 0);

        locations.push({
          locationId: org.organisationId,
          kind: org.type === 'SHELTER' ? 'SHELTER' : org.type === 'COLLECTION_CENTRE' ? 'COLLECTION_CENTRE' : 'NGO',
          name: org.name,
          organisationId: org.organisationId,
          organisationName: org.name,
          verificationStatus: org.verificationStatus,
          lat: org.location.lat,
          lng: org.location.lng,
          city: org.location.city,
          region: org.location.region,
          addressLabel: org.location.publicLabel,
          availableUnits,
          openNeedUnits,
          isDemoData: org.isDemoData,
        });
      }

      for (const centre of Object.values(state.centres)) {
        const org = state.organisations[centre.organisationId];
        if (
          centre.verificationStatus !== 'VERIFIED' &&
          viewer?.role !== 'PLATFORM_ADMIN' &&
          viewer?.organisationId !== centre.organisationId
        ) {
          continue;
        }
        const availableUnits = Object.values(state.inventoryLots)
          .filter((l) => l.centreId === centre.centreId && l.condition === 'READY')
          .reduce((s, l) => s + l.availableQuantity, 0);
        const activeTasks = Object.values(state.volunteerTasks).filter(
          (t) =>
            t.sourceCentreId === centre.centreId &&
            t.status !== 'DELIVERED' &&
            t.status !== 'CANCELLED'
        ).length;

        locations.push({
          locationId: centre.centreId,
          kind: 'COLLECTION_CENTRE',
          name: centre.name,
          organisationId: centre.organisationId,
          organisationName: org?.name || centre.organisationId,
          verificationStatus: centre.verificationStatus,
          lat: centre.location.lat,
          lng: centre.location.lng,
          city: centre.location.city,
          region: centre.location.region,
          addressLabel: centre.address,
          availableUnits,
          activeTasks,
          isDemoData: centre.isDemoData,
        });
      }

      // Note: Private donor home addresses are NEVER exposed on the operational map.
      return locations;
    });
  }

  public listNotifications(user: UserRecord) {
    return this.store.read((state) => {
      return Object.values(state.notifications)
        .filter((n) => {
          if (n.recipientUserId && n.recipientUserId === user.userId) return true;
          if (n.recipientRole && n.recipientRole === user.role) {
            if (!n.organisationId || n.organisationId === user.organisationId) return true;
          }
          if (n.organisationId && user.organisationId === n.organisationId && !n.recipientUserId) {
            return true;
          }
          return false;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((n) => ({
          ...n,
          isRead: n.readByUserIds.includes(user.userId),
        }));
    });
  }

  public async markNotificationRead(user: UserRecord, notificationId: string) {
    return this.store.runTransaction((state) => {
      const n = state.notifications[notificationId];
      if (!n) throw new NotFoundError('Notification not found.');
      if (!n.readByUserIds.includes(user.userId)) {
        n.readByUserIds.push(user.userId);
      }
      return { ...n, isRead: true };
    });
  }

  public listAuditEvents(viewer: UserRecord) {
    if (viewer.role !== 'PLATFORM_ADMIN' && !isOrgAdminRole(viewer.role)) {
      throw new ForbiddenError('Only Administrators may inspect audit event logs.');
    }
    return this.store.read((state) => {
      const all = Object.values(state.auditEvents);
      const filtered =
        viewer.role === 'PLATFORM_ADMIN'
          ? all
          : all.filter((e) => e.organisationId === viewer.organisationId);
      return filtered.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    });
  }
}
