import type { TransactionalStore } from '../repositories/store.ts';
import type {
  AllocationRecommendation,
  ItemCategory,
  RequestUrgency,
  SizeCategory,
} from '../models/types.ts';

declare module '../models/types.ts' {
  interface AllocationRecommendation {
    recommendationKey: string;
    rank: number;
    requestId: string;
    shelterOrganisationId: string;
    shelterName: string;
    lotId: string;
    sourceOrganisationId: string;
    sourceOrganisationName: string;
    sourceCentreId: string;
    sourceCentreName: string;
    itemName: string;
    itemCategory: ItemCategory;
    size: SizeCategory;
    urgency: RequestUrgency;
    waitingHours: number;
    requestCreatedAt: string;
    remainingRequirement: number;
    availableInventory: number;
    recommendedQuantity: number;
    explanation: string;
    factors: {
      verifiedShelter: boolean;
      urgencyTier: RequestUrgency;
      waitingSince: string;
      unmetRequirement: number;
      lotCondition: string;
      crossOrganisation: boolean;
    };
  }
}

const URGENCY_ORDER: Record<RequestUrgency, number> = {
  CRITICAL: 0,
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
  NORMAL: 2,
};

function isSizeCompatible(lotSize: SizeCategory, requestSize: SizeCategory): boolean {
  if (lotSize === requestSize) return true;
  if (lotSize === 'UNIVERSAL' || requestSize === 'UNIVERSAL') return true;
  return false;
}

export class NeedEquityEngine {
  constructor(private readonly store: TransactionalStore) {}

  public generateRecommendations(): AllocationRecommendation[] {
    return this.store.read((state) => {
      // 1. Filter eligible active requests from verified shelters
      const eligibleRequests = Object.values(state.shelterRequests).filter((req) => {
        if (req.status === 'CANCELLED' || req.status === 'FULFILLED') return false;
        if (req.remainingQuantity <= 0) return false;
        const shelterOrg = state.organisations[req.shelterOrganisationId];
        return Boolean(shelterOrg && shelterOrg.verificationStatus === 'VERIFIED');
      });

      // 2. Rank strictly: URGENT -> HIGH -> NORMAL, then longest waiting time, then larger unmet demand, then deterministic ID
      eligibleRequests.sort((a, b) => {
        const urgencyDiff = URGENCY_ORDER[a.urgency] - URGENCY_ORDER[b.urgency];
        if (urgencyDiff !== 0) return urgencyDiff;

        const waitDiff = a.createdAt.localeCompare(b.createdAt);
        if (waitDiff !== 0) return waitDiff;

        const demandDiff = b.remainingQuantity - a.remainingQuantity;
        if (demandDiff !== 0) return demandDiff;

        return a.requestId.localeCompare(b.requestId);
      });

      // Track virtual available stock during recommendation pass so we don't double-recommend the same unit
      const virtualAvailable = new Map<string, number>();
      const availableLots = Object.values(state.inventoryLots)
        .filter((lot) => {
          if (lot.condition !== 'READY' || lot.availableQuantity <= 0) return false;
          const org = state.organisations[lot.organisationId];
          return Boolean(org && org.verificationStatus === 'VERIFIED');
        })
        .sort((a, b) => b.availableQuantity - a.availableQuantity || a.lotId.localeCompare(b.lotId));

      for (const lot of availableLots) {
        virtualAvailable.set(lot.lotId, lot.availableQuantity);
      }

      const recommendations: AllocationRecommendation[] = [];
      const nowMs = Date.now();
      let rank = 1;

      for (const req of eligibleRequests) {
        let stillNeeded = req.remainingQuantity;
        const waitingHours = Math.max(
          0,
          Math.round((nowMs - new Date(req.createdAt).getTime()) / (1000 * 60 * 60))
        );

        // Prefer same-organisation stock first, then verified shared partner stock
        const matchingLots = availableLots
          .filter(
            (lot) =>
              lot.itemCategory === req.itemCategory &&
              isSizeCompatible(lot.size, req.size) &&
              (virtualAvailable.get(lot.lotId) || 0) > 0
          )
          .sort((a, b) => {
            const aSameOrg = a.organisationId === req.shelterOrganisationId ? 0 : 1;
            const bSameOrg = b.organisationId === req.shelterOrganisationId ? 0 : 1;
            if (aSameOrg !== bSameOrg) return aSameOrg - bSameOrg;
            return (virtualAvailable.get(b.lotId) || 0) - (virtualAvailable.get(a.lotId) || 0);
          });

        for (const lot of matchingLots) {
          if (stillNeeded <= 0) break;
          const lotAvail = virtualAvailable.get(lot.lotId) || 0;
          if (lotAvail <= 0) continue;

          const recommendedQuantity = Math.min(stillNeeded, lotAvail);
          virtualAvailable.set(lot.lotId, lotAvail - recommendedQuantity);
          stillNeeded -= recommendedQuantity;

          const sourceOrg = state.organisations[lot.organisationId];
          const sourceCentre = state.centres[lot.centreId];
          const crossOrg = lot.organisationId !== req.shelterOrganisationId;

          const urgencyPhrase =
            req.urgency === 'CRITICAL'
              ? 'a critical winter emergency requirement'
              : req.urgency === 'URGENT'
              ? 'an urgent outstanding requirement'
              : req.urgency === 'HIGH'
              ? 'a high-priority outstanding requirement'
              : 'an active requirement';

          const explanation = `Recommended because verified shelter ${req.shelterName} has ${urgencyPhrase} (${req.remainingQuantity} units remaining) and has been waiting ${waitingHours}h (since ${req.createdAt.slice(0, 10)}). ${recommendedQuantity} compatible READY units are available at ${sourceCentre?.name || lot.centreId}.`;

          recommendations.push({
            recommendationKey: `${req.requestId}__${lot.lotId}`,
            rank: rank++,
            requestId: req.requestId,
            shelterOrganisationId: req.shelterOrganisationId,
            shelterName: req.shelterName,
            lotId: lot.lotId,
            sourceOrganisationId: lot.organisationId,
            sourceOrganisationName: sourceOrg?.name || lot.organisationId,
            sourceCentreId: lot.centreId,
            sourceCentreName: sourceCentre?.name || lot.centreId,
            itemName: lot.itemName,
            itemCategory: lot.itemCategory,
            size: lot.size,
            urgency: req.urgency,
            waitingHours,
            requestCreatedAt: req.createdAt,
            remainingRequirement: req.remainingQuantity,
            availableInventory: lot.availableQuantity,
            recommendedQuantity,
            explanation,
            factors: {
              verifiedShelter: true,
              urgencyTier: req.urgency,
              waitingSince: req.createdAt,
              unmetRequirement: req.remainingQuantity,
              lotCondition: lot.condition,
              crossOrganisation: crossOrg,
            },
          });
        }
      }

      return recommendations;
    });
  }
}
