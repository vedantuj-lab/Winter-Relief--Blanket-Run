import { ShelterRequestService } from '../services/shelterRequestService.ts';
import {
  createShelterRequestSchema,
  updateShelterRequestSchema,
} from '../validators/schemas.ts';
import {
  authenticateLambdaRequest,
  createLambdaHandler,
  jsonResponse,
  matchPath,
  validateSchema,
} from './shared/lambdaRuntime.ts';

export const handler = createLambdaHandler('ShelterRequestsFunction', async (req, store) => {
  const { user } = await authenticateLambdaRequest(req, store);
  const requestService = new ShelterRequestService(store);

  if (req.method === 'POST' && req.path === '/shelter-requests') {
    const data = validateSchema(createShelterRequestSchema, req.body);
    return jsonResponse(201, { request: await requestService.createRequest(user, data) });
  }

  if (req.method === 'GET' && req.path === '/shelter-requests') {
    return jsonResponse(200, { requests: requestService.listRequests(user) });
  }

  const byId = matchPath('/shelter-requests/:id', req.path);
  if (req.method === 'GET' && byId) {
    return jsonResponse(200, requestService.getRequestById(byId.id));
  }

  if (req.method === 'PATCH' && byId) {
    const data = validateSchema(updateShelterRequestSchema, req.body);
    return jsonResponse(200, await requestService.updateRequest(user, byId.id, data));
  }

  return jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } });
});
