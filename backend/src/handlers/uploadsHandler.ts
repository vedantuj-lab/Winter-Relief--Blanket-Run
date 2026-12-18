import { createAuthorizedPhotoViewUrl, prepareUploadDescriptor } from '../services/awsClients.ts';
import { isOrgAdminRole } from '../policies/accessPolicies.ts';
import { ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.ts';
import { prepareUploadSchema } from '../validators/schemas.ts';
import {
  authenticateLambdaRequest,
  createLambdaHandler,
  jsonResponse,
  validateSchema,
} from './shared/lambdaRuntime.ts';

export const handler = createLambdaHandler('UploadsFunction', async (req, store) => {
  const { user } = await authenticateLambdaRequest(req, store);

  if (req.method === 'POST' && req.path === '/uploads/prepare') {
    const data = validateSchema(prepareUploadSchema, req.body);
    return jsonResponse(
      200,
      await prepareUploadDescriptor({
        contentType: data.contentType,
        fileSizeBytes: data.fileSizeBytes,
      })
    );
  }

  if (req.method === 'GET' && req.path === '/uploads/view') {
    const objectKey = String(req.query.key || '').trim();
    if (!objectKey) {
      throw new ValidationError('Query parameter "key" is required.');
    }
    if (user.role !== 'PLATFORM_ADMIN') {
      const linkedDonation = store.read((state) =>
        Object.values(state.donations).find((d) => d.photoKeys.includes(objectKey))
      );
      if (!linkedDonation) {
        throw new NotFoundError('Referenced photograph was not found.');
      }
      const isOwner = linkedDonation.donorUserId === user.userId;
      const isCentreStaff =
        (user.role === 'COLLECTION_MANAGER' || isOrgAdminRole(user.role)) &&
        user.organisationId === linkedDonation.targetOrganisationId;
      if (!isOwner && !isCentreStaff) {
        throw new ForbiddenError('Not authorised to view this donation photograph.');
      }
    }
    return jsonResponse(200, await createAuthorizedPhotoViewUrl(objectKey));
  }

  return jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } });
});
