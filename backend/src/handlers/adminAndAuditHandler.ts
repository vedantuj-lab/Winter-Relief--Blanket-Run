import { OrganisationService } from '../services/organisationService.ts';
import { AnalyticsAndMapService } from '../services/analyticsAndMapService.ts';
import { isDemoEnvironmentEnabled } from '../services/authService.ts';
import { clearDemoSeedData, loadDemoSeedData } from '../seed/seedData.ts';
import { ForbiddenError } from '../utils/errors.ts';
import {
  addMemberSchema,
  createCentreSchema,
  createOrganisationSchema,
  updateOrganisationSchema,
  verifyOrganisationSchema,
} from '../validators/schemas.ts';
import {
  assertRoles,
  authenticateLambdaRequest,
  createLambdaHandler,
  jsonResponse,
  matchPath,
  validateSchema,
} from './shared/lambdaRuntime.ts';

export const handler = createLambdaHandler('AdminAndAuditFunction', async (req, store) => {
  const { user } = await authenticateLambdaRequest(req, store);
  const orgService = new OrganisationService(store);
  const analyticsAndMapService = new AnalyticsAndMapService(store);

  // Admin namespace (strictly PLATFORM_ADMIN)
  if (req.method === 'GET' && req.path === '/admin/organisations') {
    assertRoles(user, 'PLATFORM_ADMIN');
    return jsonResponse(200, { organisations: orgService.listOrganisations(user) });
  }

  const adminVerifyOrg = matchPath('/admin/organisations/:id/verify', req.path);
  if (req.method === 'PATCH' && adminVerifyOrg) {
    assertRoles(user, 'PLATFORM_ADMIN');
    const data = validateSchema(verifyOrganisationSchema, req.body);
    return jsonResponse(200, {
      organisation: await orgService.verifyOrganisation(user, adminVerifyOrg.id, data),
    });
  }

  if (req.method === 'GET' && req.path === '/admin/analytics') {
    assertRoles(user, 'PLATFORM_ADMIN');
    return jsonResponse(
      200,
      analyticsAndMapService.getOverviewAnalytics({
        organisationId: req.query.organisationId || undefined,
        centreId: req.query.centreId || undefined,
        category: req.query.category || undefined,
        shelterId: req.query.shelterId || undefined,
      })
    );
  }

  if (req.method === 'GET' && req.path === '/admin/audit') {
    assertRoles(user, 'PLATFORM_ADMIN');
    return jsonResponse(200, { events: analyticsAndMapService.listAuditEvents(user) });
  }

  if (req.method === 'POST' && req.path === '/admin/demo-seed') {
    assertRoles(user, 'PLATFORM_ADMIN');
    if (!isDemoEnvironmentEnabled()) {
      throw new ForbiddenError('Demo environment seeding is disabled in production.');
    }
    return jsonResponse(200, await loadDemoSeedData(store));
  }

  if (req.method === 'DELETE' && req.path === '/admin/demo-seed') {
    assertRoles(user, 'PLATFORM_ADMIN');
    if (!isDemoEnvironmentEnabled()) {
      throw new ForbiddenError('Demo environment controls are disabled in production.');
    }
    return jsonResponse(200, await clearDemoSeedData(store));
  }

  // Organisations & Collection Centres
  if (req.method === 'POST' && req.path === '/organisations') {
    const data = validateSchema(createOrganisationSchema, req.body);
    return jsonResponse(201, { organisation: await orgService.createOrganisation(user, data) });
  }

  if (req.method === 'GET' && req.path === '/organisations') {
    return jsonResponse(200, { organisations: orgService.listOrganisations(user) });
  }

  const orgById = matchPath('/organisations/:id', req.path);
  if (req.method === 'GET' && orgById) {
    return jsonResponse(200, orgService.getOrganisationById(orgById.id, user));
  }

  if (req.method === 'PATCH' && orgById) {
    const data = validateSchema(updateOrganisationSchema, req.body);
    return jsonResponse(200, {
      organisation: await orgService.updateOrganisation(user, orgById.id, data),
    });
  }

  const orgVerify = matchPath('/organisations/:id/verify', req.path);
  if (req.method === 'PATCH' && orgVerify) {
    assertRoles(user, 'PLATFORM_ADMIN');
    const data = validateSchema(verifyOrganisationSchema, req.body);
    return jsonResponse(200, {
      organisation: await orgService.verifyOrganisation(user, orgVerify.id, data),
    });
  }

  const orgMembers = matchPath('/organisations/:id/members', req.path);
  if (req.method === 'POST' && orgMembers) {
    const data = validateSchema(addMemberSchema, req.body);
    return jsonResponse(201, {
      membership: await orgService.addMember(user, orgMembers.id, data),
    });
  }

  if (req.method === 'POST' && req.path === '/centres') {
    const data = validateSchema(createCentreSchema, req.body);
    return jsonResponse(201, { centre: await orgService.createCentre(user, data) });
  }

  if (req.method === 'GET' && req.path === '/centres') {
    return jsonResponse(200, { centres: orgService.listCentres() });
  }

  const centreById = matchPath('/centres/:id', req.path);
  if (req.method === 'GET' && centreById) {
    return jsonResponse(200, { centre: orgService.getCentreById(centreById.id) });
  }

  // Maps, Notifications, Analytics, Audit
  if (req.method === 'GET' && req.path === '/maps/locations') {
    return jsonResponse(200, { locations: analyticsAndMapService.getOperationalLocations(user) });
  }

  if (req.method === 'GET' && req.path === '/notifications') {
    return jsonResponse(200, { notifications: analyticsAndMapService.listNotifications(user) });
  }

  const readNotif = matchPath('/notifications/:id/read', req.path);
  if (req.method === 'PATCH' && readNotif) {
    return jsonResponse(200, {
      notification: await analyticsAndMapService.markNotificationRead(user, readNotif.id),
    });
  }

  if (req.method === 'GET' && req.path === '/analytics/overview') {
    return jsonResponse(
      200,
      analyticsAndMapService.getOverviewAnalytics({
        organisationId: req.query.organisationId || undefined,
        centreId: req.query.centreId || undefined,
        category: req.query.category || undefined,
        shelterId: req.query.shelterId || undefined,
      })
    );
  }

  if (req.method === 'GET' && req.path === '/analytics/inventory') {
    const overview = analyticsAndMapService.getOverviewAnalytics({
      organisationId: req.query.organisationId || undefined,
      centreId: req.query.centreId || undefined,
      category: req.query.category || undefined,
    });
    return jsonResponse(200, {
      categoryBreakdown: overview.categoryBreakdown,
      totals: overview.totals,
    });
  }

  if (req.method === 'GET' && req.path === '/analytics/fulfilment') {
    const overview = analyticsAndMapService.getOverviewAnalytics({
      shelterId: req.query.shelterId || undefined,
      category: req.query.category || undefined,
    });
    return jsonResponse(200, {
      fulfilmentPercentage: overview.totals.fulfilmentPercentage,
      outstandingShelterNeeds: overview.totals.outstandingShelterNeeds,
      avgWaitingHours: overview.totals.avgWaitingHours,
    });
  }

  if (req.method === 'GET' && req.path === '/analytics/organisations') {
    const overview = analyticsAndMapService.getOverviewAnalytics({
      organisationId: req.query.organisationId || undefined,
    });
    return jsonResponse(200, {
      verifiedOrganisations: overview.totals.verifiedOrganisations,
      pendingOrganisations: overview.totals.pendingOrganisations,
      transferSuccessRate: overview.totals.transferSuccessRate,
      transferDiscrepancyRate: overview.totals.transferDiscrepancyRate,
    });
  }

  if (req.method === 'GET' && req.path === '/audit-events') {
    return jsonResponse(200, { events: analyticsAndMapService.listAuditEvents(user) });
  }

  return jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } });
});
