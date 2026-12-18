import { VolunteerAndHandoverService } from '../services/volunteerService.ts';
import { verifyHandoverSchema, volunteerDeclineSchema } from '../validators/schemas.ts';
import {
  authenticateLambdaRequest,
  createLambdaHandler,
  jsonResponse,
  matchPath,
  validateSchema,
} from './shared/lambdaRuntime.ts';

export const handler = createLambdaHandler('VolunteerAndHandoverFunction', async (req, store) => {
  const { user } = await authenticateLambdaRequest(req, store);
  const volunteerService = new VolunteerAndHandoverService(store);

  if (req.method === 'GET' && req.path === '/volunteer/tasks') {
    return jsonResponse(200, { tasks: volunteerService.listTasks(user) });
  }

  const acceptMatch = matchPath('/volunteer/tasks/:id/accept', req.path);
  if (req.method === 'POST' && acceptMatch) {
    return jsonResponse(200, { task: await volunteerService.acceptTask(user, acceptMatch.id) });
  }

  const declineMatch = matchPath('/volunteer/tasks/:id/decline', req.path);
  if (req.method === 'POST' && declineMatch) {
    const data = validateSchema(volunteerDeclineSchema, req.body);
    return jsonResponse(200, {
      task: await volunteerService.declineTask(user, declineMatch.id, data),
    });
  }

  const pickupMatch = matchPath('/volunteer/tasks/:id/pickup', req.path);
  if (req.method === 'POST' && pickupMatch) {
    return jsonResponse(200, {
      task: await volunteerService.updateTransitStage(user, pickupMatch.id, 'PICKUP_CONFIRMED'),
    });
  }

  const transitMatch = matchPath('/volunteer/tasks/:id/transit', req.path);
  if (req.method === 'POST' && transitMatch) {
    return jsonResponse(200, {
      task: await volunteerService.updateTransitStage(user, transitMatch.id, 'IN_TRANSIT'),
    });
  }

  const completeMatch = matchPath('/volunteer/tasks/:id/complete', req.path);
  if (req.method === 'POST' && completeMatch) {
    const bodyObj =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const data = validateSchema(verifyHandoverSchema, {
      ...bodyObj,
      taskId: completeMatch.id,
    });
    return jsonResponse(200, await volunteerService.verifyHandover(user, data));
  }

  const issueCodeMatch = matchPath('/handovers/issue-code/:taskId', req.path);
  if (req.method === 'POST' && issueCodeMatch) {
    return jsonResponse(200, await volunteerService.issueHandoverCode(user, issueCodeMatch.taskId));
  }

  if (req.method === 'POST' && req.path === '/handovers/verify') {
    const data = validateSchema(verifyHandoverSchema, req.body);
    return jsonResponse(200, await volunteerService.verifyHandover(user, data));
  }

  const handoverById = matchPath('/handovers/:id', req.path);
  if (req.method === 'GET' && handoverById) {
    return jsonResponse(200, { handover: volunteerService.getHandoverById(handoverById.id) });
  }

  return jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } });
});
