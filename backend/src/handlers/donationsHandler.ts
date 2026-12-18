import { DonationService } from '../services/donationService.ts';
import {
  createDonationSchema,
  inspectDonationSchema,
  receiveDonationSchema,
} from '../validators/schemas.ts';
import {
  authenticateLambdaRequest,
  createLambdaHandler,
  jsonResponse,
  matchPath,
  validateSchema,
} from './shared/lambdaRuntime.ts';

export const handler = createLambdaHandler('DonationsFunction', async (req, store) => {
  const { user } = await authenticateLambdaRequest(req, store);
  const donationService = new DonationService(store);

  if (req.method === 'POST' && req.path === '/donations') {
    const data = validateSchema(createDonationSchema, req.body);
    return jsonResponse(201, { donation: await donationService.createDonation(user, data) });
  }

  if (req.method === 'GET' && req.path === '/donations') {
    return jsonResponse(200, { donations: donationService.listDonations(user) });
  }

  const getById = matchPath('/donations/:id', req.path);
  if (req.method === 'GET' && getById) {
    return jsonResponse(200, donationService.getDonationById(getById.id, user));
  }

  const receiveMatch = matchPath('/donations/:id/receive', req.path);
  if (req.method === 'POST' && receiveMatch) {
    const data = validateSchema(receiveDonationSchema, req.body);
    return jsonResponse(200, {
      donation: await donationService.receiveDonation(user, receiveMatch.id, data),
    });
  }

  const inspectMatch = matchPath('/donations/:id/inspect', req.path);
  if (req.method === 'POST' && inspectMatch) {
    const data = validateSchema(inspectDonationSchema, req.body);
    return jsonResponse(200, await donationService.inspectDonation(user, inspectMatch.id, data));
  }

  return jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } });
});
