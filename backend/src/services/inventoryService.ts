import type { TransactionalStore } from '../repositories/store.ts';
import type { InventoryLotRecord, UserRecord } from '../models/types.ts';
import { ForbiddenError, NotFoundError } from '../utils/errors.ts';
import { canViewInventoryLot } from '../policies/accessPolicies.ts';

export class InventoryService {
  constructor(private readonly store: TransactionalStore) {}

  public listInventory(
    viewer: UserRecord,
    filters?: {
      category?: string;
      size?: string;
      centreId?: string;
      organisationId?: string;
      search?: string;
      includeQuarantine?: boolean;
    }
  ): InventoryLotRecord[] {
    if (viewer.role === 'DONOR') {
      throw new ForbiddenError('Donors may track their own donations but cannot browse warehouse inventory lots.');
    }

    return this.store.read((state) => {
      const lots = Object.values(state.inventoryLots).filter((lot) => {
        const org = state.organisations[lot.organisationId];
        if (!canViewInventoryLot(viewer, lot, org)) return false;

        if (!filters?.includeQuarantine && lot.condition === 'REJECTED') {
          // Only show rejected quarantine lots to owning org or platform admin when requested
          if (
            viewer.role !== 'PLATFORM_ADMIN' &&
            viewer.organisationId !== lot.organisationId
          ) {
            return false;
          }
        }
        if (filters?.category && lot.itemCategory !== filters.category) return false;
        if (filters?.size && lot.size !== filters.size) return false;
        if (filters?.centreId && lot.centreId !== filters.centreId) return false;
        if (filters?.organisationId && lot.organisationId !== filters.organisationId) return false;
        if (filters?.search) {
          const q = filters.search.toLowerCase();
          const match =
            lot.itemName.toLowerCase().includes(q) ||
            lot.lotId.toLowerCase().includes(q) ||
            lot.itemCategory.toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      });
      return lots.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    });
  }

  public getInventoryById(lotId: string, viewer: UserRecord) {
    if (viewer.role === 'DONOR') {
      throw new ForbiddenError('Not authorised to inspect warehouse inventory lots.');
    }
    return this.store.read((state) => {
      const lot = state.inventoryLots[lotId];
      if (!lot) throw new NotFoundError('Inventory lot not found.');
      const org = state.organisations[lot.organisationId];
      if (!canViewInventoryLot(viewer, lot, org)) {
        throw new ForbiddenError('You do not have permission to view this inventory lot.');
      }
      const movements = Object.values(state.inventoryMovements)
        .filter((m) => m.lotId === lotId)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      return { lot, movements, organisation: org };
    });
  }

  public getMovementsForLot(lotId: string, viewer: UserRecord) {
    const detail = this.getInventoryById(lotId, viewer);
    return detail.movements;
  }

  public listAllMovements(viewer: UserRecord) {
    if (viewer.role === 'DONOR' || viewer.role === 'VOLUNTEER') {
      throw new ForbiddenError('Not authorised to view full inventory movement ledger.');
    }
    return this.store.read((state) => {
      const all = Object.values(state.inventoryMovements);
      const filtered =
        viewer.role === 'PLATFORM_ADMIN'
          ? all
          : all.filter((m) => m.organisationId === viewer.organisationId);
      return filtered.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    });
  }
}
