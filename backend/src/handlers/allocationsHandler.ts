import { AllocationService } from '../services/allocationService.ts';
import { NeedEquityEngine } from '../services/needEquityEngine.ts';
import {
  approveRedistributionSchema,
  createAllocationSchema,
  releaseAllocationSchema,
} from '../validators/schemas.ts';
import {
  authenticateLambdaRequest,
  createLambdaHandler,
  jsonResponse,
  matchPath,
  validateSchema,
} from './shared/lambdaRuntime.ts';

export const handler = createLambdaHandler('AllocationsFunction', async (req, store) => {
  const { user } = await authenticateLambdaRequest(req, store);
  const equityEngine = new NeedEquityEngine(store);
  const allocationService = new AllocationService(store);

  if (req.method === 'GET' && req.path === '/allocations/recommendations') {
    return jsonResponse(200, { recommendations: equityEngine.generateRecommendations() });
  }

  if (req.method === 'GET' && req.path === '/allocations') {
    return jsonResponse(200, { allocations: allocationService.listAllocations(user) });
  }

  if (req.method === 'POST' && req.path === '/allocations') {
    const data = validateSchema(createAllocationSchema, req.body);
    const idempotencyKey = req.headers['idempotency-key'] || undefined;
    const result = await allocationService.reserveAllocation(user, data, idempotencyKey);
    return jsonResponse(result.idempotentReplay ? 200 : 201, result);
  }

  const getAlloc = matchPath('/allocations/:id', req.path);
  if (req.method === 'GET' && getAlloc) {
    return jsonResponse(200, { allocation: allocationService.getAllocationById(getAlloc.id, user) });
  }

  const releaseAlloc = matchPath('/allocations/:id/release', req.path);
  if (req.method === 'POST' && releaseAlloc) {
    const data = validateSchema(releaseAllocationSchema, req.body);
    return jsonResponse(200, await allocationService.releaseAllocation(user, releaseAlloc.id, data));
  }

  if (
    (req.method === 'GET' && req.path === '/redistributions/recommendations') ||
    (req.method === 'POST' && req.path === '/redistributions')
  ) {
    return jsonResponse(200, { recommendations: allocationService.listRedistributions() });
  }

  const approveRedist = matchPath('/redistributions/:id/approve', req.path);
  if (req.method === 'POST' && approveRedist) {
    const data = validateSchema(approveRedistributionSchema, req.body);
    return jsonResponse(
      200,
      await allocationService.approveRedistribution(user, approveRedist.id, data)
    );
  }

  return jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } });
});
