import { InventoryService } from '../services/inventoryService.ts';
import {
  authenticateLambdaRequest,
  createLambdaHandler,
  jsonResponse,
  matchPath,
} from './shared/lambdaRuntime.ts';

export const handler = createLambdaHandler('InventoryFunction', async (req, store) => {
  const { user } = await authenticateLambdaRequest(req, store);
  const inventoryService = new InventoryService(store);

  if (req.method === 'GET' && req.path === '/inventory') {
    const lots = inventoryService.listInventory(user, {
      category: req.query.category || undefined,
      size: req.query.size || undefined,
      centreId: req.query.centreId || undefined,
      organisationId: req.query.organisationId || undefined,
      search: req.query.search || undefined,
      includeQuarantine: req.query.includeQuarantine === 'true',
    });
    return jsonResponse(200, { lots });
  }

  if (
    req.method === 'GET' &&
    (req.path === '/inventory/movements' || req.path === '/inventory/movements/all')
  ) {
    return jsonResponse(200, { movements: inventoryService.listAllMovements(user) });
  }

  const byId = matchPath('/inventory/:id', req.path);
  if (req.method === 'GET' && byId) {
    return jsonResponse(200, inventoryService.getInventoryById(byId.id, user));
  }

  const lotMovements = matchPath('/inventory/:id/movements', req.path);
  if (req.method === 'GET' && lotMovements) {
    return jsonResponse(200, {
      movements: inventoryService.getMovementsForLot(lotMovements.id, user),
    });
  }

  return jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } });
});
