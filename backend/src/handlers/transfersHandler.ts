import { TransferService } from '../services/transferService.ts';
import {
  approveTransferSchema,
  createTransferSchema,
  dispatchTransferSchema,
  receiveTransferSchema,
  reconcileTransferSchema,
} from '../validators/schemas.ts';
import {
  authenticateLambdaRequest,
  createLambdaHandler,
  jsonResponse,
  matchPath,
  validateSchema,
} from './shared/lambdaRuntime.ts';

function normalizeTransferPath(path: string): string {
  if (path.startsWith('/organisation-transfers')) {
    return `/transfers${path.slice('/organisation-transfers'.length)}`;
  }
  return path;
}

export const handler = createLambdaHandler('TransfersFunction', async (req, store) => {
  const { user } = await authenticateLambdaRequest(req, store);
  const transferService = new TransferService(store);

  if (req.method === 'GET' && req.path === '/organisation-network') {
    return jsonResponse(200, transferService.getOrganisationNetwork(user));
  }

  const normalized = normalizeTransferPath(req.path);

  if (req.method === 'GET' && normalized === '/transfers') {
    return jsonResponse(200, {
      transfers: transferService.listTransfers(user),
      discrepancies: transferService.listDiscrepancies(user),
    });
  }

  if (req.method === 'POST' && normalized === '/transfers') {
    const data = validateSchema(createTransferSchema, req.body);
    return jsonResponse(201, { transfer: await transferService.requestTransfer(user, data) });
  }

  const byId = matchPath('/transfers/:id', normalized);
  if (req.method === 'GET' && byId) {
    const found = transferService.listTransfers(user).find((t) => t.transferId === byId.id);
    if (!found) {
      return jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'Transfer not found.' } });
    }
    return jsonResponse(200, { transfer: found });
  }

  const approveMatch = matchPath('/transfers/:id/approve', normalized);
  if (req.method === 'POST' && approveMatch) {
    const data = validateSchema(approveTransferSchema, req.body);
    return jsonResponse(200, {
      transfer: await transferService.approveTransfer(user, approveMatch.id, data),
    });
  }

  const dispatchMatch = matchPath('/transfers/:id/dispatch', normalized);
  if (req.method === 'POST' && dispatchMatch) {
    const data = validateSchema(dispatchTransferSchema, req.body);
    return jsonResponse(200, {
      transfer: await transferService.dispatchTransfer(user, dispatchMatch.id, data),
    });
  }

  const receiveMatch = matchPath('/transfers/:id/receive', normalized);
  if (req.method === 'POST' && receiveMatch) {
    const data = validateSchema(receiveTransferSchema, req.body);
    return jsonResponse(200, await transferService.receiveTransfer(user, receiveMatch.id, data));
  }

  const reconcileMatch = matchPath('/transfers/:id/reconcile', normalized);
  if (req.method === 'POST' && reconcileMatch) {
    const data = validateSchema(reconcileTransferSchema, req.body);
    return jsonResponse(200, await transferService.reconcileTransfer(user, reconcileMatch.id, data));
  }

  return jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } });
});
