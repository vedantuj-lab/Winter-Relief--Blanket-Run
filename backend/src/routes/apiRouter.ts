import express, { type NextFunction, type Request, type Response } from 'express';
import type { ZodType } from 'zod';
import { TransactionalStore } from '../repositories/store.ts';
import {
  type AuthenticatedRequest,
  createAuthMiddleware,
  parseCookieValue,
  requireRoles,
  resolveAuthenticatedUser,
} from '../middleware/auth.ts';
import { AuthService, isDemoEnvironmentEnabled } from '../services/authService.ts';
import { OrganisationService } from '../services/organisationService.ts';
import { DonationService } from '../services/donationService.ts';
import { InventoryService } from '../services/inventoryService.ts';
import { ShelterRequestService } from '../services/shelterRequestService.ts';
import { NeedEquityEngine } from '../services/needEquityEngine.ts';
import { AllocationService } from '../services/allocationService.ts';
import { TransferService } from '../services/transferService.ts';
import { VolunteerAndHandoverService } from '../services/volunteerService.ts';
import { AnalyticsAndMapService } from '../services/analyticsAndMapService.ts';
import {
  createAuthorizedPhotoViewUrl,
  getAwsIntegrationStatus,
  prepareUploadDescriptor,
} from '../services/awsClients.ts';
import { clearDemoSeedData, loadDemoSeedData } from '../seed/seedData.ts';
import { AppError, ForbiddenError, NotFoundError, ValidationError } from '../utils/errors.ts';
import { logApiError } from '../utils/logger.ts';
import { isOrgAdminRole } from '../policies/accessPolicies.ts';
import {
  addMemberSchema,
  approveRedistributionSchema,
  approveTransferSchema,
  bootstrapAdminSchema,
  createAllocationSchema,
  createCentreSchema,
  createDonationSchema,
  createOrganisationSchema,
  createShelterRequestSchema,
  createTransferSchema,
  dispatchTransferSchema,
  forgotPasswordSchema,
  inspectDonationSchema,
  loginSchema,
  prepareUploadSchema,
  receiveDonationSchema,
  receiveTransferSchema,
  reconcileTransferSchema,
  refreshTokenSchema,
  registerSchema,
  releaseAllocationSchema,
  resetPasswordSchema,
  updateOrganisationSchema,
  updateProfileSchema,
  updateShelterRequestSchema,
  verifyEmailSchema,
  verifyHandoverSchema,
  verifyOrganisationSchema,
  volunteerDeclineSchema,
} from '../validators/schemas.ts';

function validateBody<T>(schema: ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`).join('; '),
      parsed.error.issues
    );
  }
  return parsed.data;
}

function setSessionCookies(res: Response, token: string, refreshToken?: string): void {
  const isHttps = process.env.APP_URL?.startsWith('https://') || process.env.NODE_ENV === 'production';
  if (token) {
    res.cookie('wr_session', token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: isHttps ? 'none' : 'lax',
      maxAge: 12 * 60 * 60 * 1000,
      path: '/',
    });
  }
  if (refreshToken) {
    res.cookie('wr_refresh', refreshToken, {
      httpOnly: true,
      secure: isHttps,
      sameSite: isHttps ? 'none' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  }
}

export function createApiRouter(store: TransactionalStore) {
  const router = express.Router();
  const requireAuth = createAuthMiddleware(store);

  const authService = new AuthService(store);
  const orgService = new OrganisationService(store);
  const donationService = new DonationService(store);
  const inventoryService = new InventoryService(store);
  const requestService = new ShelterRequestService(store);
  const equityEngine = new NeedEquityEngine(store);
  const allocationService = new AllocationService(store);
  const transferService = new TransferService(store);
  const volunteerService = new VolunteerAndHandoverService(store);
  const analyticsAndMapService = new AnalyticsAndMapService(store);

  // Public health, operational summary, and AWS integration status (no secrets!)
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'winter-relief-api', timestamp: new Date().toISOString() });
  });

  router.get('/system/aws-status', (_req, res) => {
    res.json({
      integrations: getAwsIntegrationStatus(),
      platformAdminClaimRequired: authService.isPlatformAdminClaimRequired(),
      demoMode: isDemoEnvironmentEnabled(),
    });
  });

  router.get('/public/snapshot', (_req, res) => {
    res.json({
      ...analyticsAndMapService.getPublicOperationalSnapshot(),
      demoMode: isDemoEnvironmentEnabled(),
    });
  });

  router.get('/public/locations', (_req, res) => {
    res.json({ locations: analyticsAndMapService.getOperationalLocations() });
  });

  router.get('/public/organisations', (_req, res) => {
    res.json({ organisations: orgService.listOrganisations() });
  });

  router.get('/public/centres', (_req, res) => {
    res.json({ centres: orgService.listCentres().filter((c) => c.verificationStatus === 'VERIFIED') });
  });

  // AUTHENTICATION & USERS
  router.get('/auth/session', async (req, res) => {
    try {
      const { user } = await resolveAuthenticatedUser({
        store,
        authorizationHeader: req.headers.authorization,
        cookieHeader: req.headers.cookie,
      });
      res.json({ authenticated: true, ...authService.getMe(user.userId) });
      return;
    } catch {
      const refreshCookie = parseCookieValue(req.headers.cookie, 'wr_refresh');
      if (refreshCookie) {
        try {
          const refreshed = await authService.refreshSession(refreshCookie);
          if (refreshed.user) {
            setSessionCookies(
              res,
              refreshed.token,
              'refreshToken' in refreshed ? refreshed.refreshToken : undefined
            );
            res.json({
              authenticated: true,
              token: refreshed.token,
              ...authService.getMe(refreshed.user.userId),
            });
            return;
          }
        } catch {
          // Stale cookies; clear silently without throwing 401 on passive session check
          res.clearCookie('wr_session', { path: '/' });
          res.clearCookie('wr_refresh', { path: '/' });
        }
      }
      res.json({ authenticated: false, user: null, organisation: null });
    }
  });

  router.post('/auth/bootstrap-admin', async (req, res, next) => {
    try {
      const data = validateBody(bootstrapAdminSchema, req.body);
      const result = await authService.bootstrapPlatformAdmin(data);
      setSessionCookies(res, result.token, result.refreshToken);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/register', async (req, res, next) => {
    try {
      const data = validateBody(registerSchema, req.body);
      const result = await authService.register(data);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/verify', async (req, res, next) => {
    try {
      const data = validateBody(verifyEmailSchema, req.body);
      const result = await authService.verifyEmail(data);
      setSessionCookies(res, result.token, result.refreshToken);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/login', async (req, res, next) => {
    try {
      const data = validateBody(loginSchema, req.body);
      const result = await authService.login(data);
      setSessionCookies(res, result.token, result.refreshToken);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/refresh', async (req, res, next) => {
    try {
      const data = validateBody(refreshTokenSchema, req.body || {});
      const tokenFromCookie = parseCookieValue(req.headers.cookie, 'wr_refresh');
      const refreshToken = data.refreshToken || tokenFromCookie || '';
      const result = await authService.refreshSession(refreshToken);
      setSessionCookies(res, result.token, 'refreshToken' in result ? result.refreshToken : undefined);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/logout', async (req, res) => {
    const authHeader = req.headers.authorization;
    const accessToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    await authService.logout(accessToken);
    res.clearCookie('wr_session', { path: '/' });
    res.clearCookie('wr_refresh', { path: '/' });
    res.json({ loggedOut: true });
  });

  router.post('/auth/forgot-password', async (req, res, next) => {
    try {
      const data = validateBody(forgotPasswordSchema, req.body);
      res.json(await authService.forgotPassword(data));
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/reset-password', async (req, res, next) => {
    try {
      const data = validateBody(resetPasswordSchema, req.body);
      res.json(await authService.resetPassword(data));
    } catch (err) {
      next(err);
    }
  });

  router.get('/users/me', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(authService.getMe(req.authUser!.userId));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/users/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(updateProfileSchema, req.body);
      res.json({ user: await authService.updateProfile(req.authUser!.userId, data) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/users', requireAuth, requireRoles('PLATFORM_ADMIN'), (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ users: authService.listUsersForAdmin(req.authUser!.role) });
    } catch (err) {
      next(err);
    }
  });

  // ORGANISATIONS
  router.post('/organisations', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(createOrganisationSchema, req.body);
      res.status(201).json({ organisation: await orgService.createOrganisation(req.authUser!, data) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/organisations', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ organisations: orgService.listOrganisations(req.authUser!) });
  });

  router.get('/organisations/:id', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(orgService.getOrganisationById(String(req.params.id), req.authUser!));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/organisations/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(updateOrganisationSchema, req.body);
      res.json({
        organisation: await orgService.updateOrganisation(req.authUser!, String(req.params.id), data),
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/organisations/:id/verify',
    requireAuth,
    requireRoles('PLATFORM_ADMIN'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const data = validateBody(verifyOrganisationSchema, req.body);
        res.json({
          organisation: await orgService.verifyOrganisation(req.authUser!, String(req.params.id), data),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.post('/organisations/:id/members', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(addMemberSchema, req.body);
      res.status(201).json({
        membership: await orgService.addMember(req.authUser!, String(req.params.id), data),
      });
    } catch (err) {
      next(err);
    }
  });

  // COLLECTION CENTRES
  router.post('/centres', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(createCentreSchema, req.body);
      res.status(201).json({ centre: await orgService.createCentre(req.authUser!, data) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/centres', requireAuth, (_req, res) => {
    res.json({ centres: orgService.listCentres() });
  });

  router.get('/centres/:id', requireAuth, (req, res, next) => {
    try {
      res.json({ centre: orgService.getCentreById(String(req.params.id)) });
    } catch (err) {
      next(err);
    }
  });

  // S3 DONATION PHOTOGRAPHS (Presigned PUT & Authorized GET URLs)
  router.post('/uploads/prepare', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(prepareUploadSchema, req.body);
      res.json(
        await prepareUploadDescriptor({
          contentType: data.contentType,
          fileSizeBytes: data.fileSizeBytes,
        })
      );
    } catch (err) {
      next(err);
    }
  });

  router.get('/uploads/view', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const objectKey = String(req.query.key || '').trim();
      if (!objectKey) {
        throw new ValidationError('Query parameter "key" is required.');
      }
      const actor = req.authUser!;
      if (actor.role !== 'PLATFORM_ADMIN') {
        const linkedDonation = store.read((state) =>
          Object.values(state.donations).find((d) => d.photoKeys.includes(objectKey))
        );
        if (!linkedDonation) {
          throw new NotFoundError('Referenced photograph was not found.');
        }
        const isOwner = linkedDonation.donorUserId === actor.userId;
        const isCentreStaff =
          (actor.role === 'COLLECTION_MANAGER' || isOrgAdminRole(actor.role)) &&
          actor.organisationId === linkedDonation.targetOrganisationId;
        if (!isOwner && !isCentreStaff) {
          throw new ForbiddenError('Not authorised to view this donation photograph.');
        }
      }
      res.json(await createAuthorizedPhotoViewUrl(objectKey));
    } catch (err) {
      next(err);
    }
  });

  // DONATIONS
  router.post('/donations', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(createDonationSchema, req.body);
      res.status(201).json({ donation: await donationService.createDonation(req.authUser!, data) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/donations', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ donations: donationService.listDonations(req.authUser!) });
  });

  router.get('/donations/:id', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(donationService.getDonationById(String(req.params.id), req.authUser!));
    } catch (err) {
      next(err);
    }
  });

  router.post('/donations/:id/receive', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(receiveDonationSchema, req.body);
      res.json({
        donation: await donationService.receiveDonation(req.authUser!, String(req.params.id), data),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/donations/:id/inspect', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(inspectDonationSchema, req.body);
      res.json(await donationService.inspectDonation(req.authUser!, String(req.params.id), data));
    } catch (err) {
      next(err);
    }
  });

  // INVENTORY
  router.get('/inventory', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      const lots = inventoryService.listInventory(req.authUser!, {
        category: req.query.category ? String(req.query.category) : undefined,
        size: req.query.size ? String(req.query.size) : undefined,
        centreId: req.query.centreId ? String(req.query.centreId) : undefined,
        organisationId: req.query.organisationId ? String(req.query.organisationId) : undefined,
        search: req.query.search ? String(req.query.search) : undefined,
        includeQuarantine: req.query.includeQuarantine === 'true',
      });
      res.json({ lots });
    } catch (err) {
      next(err);
    }
  });

  router.get('/inventory/movements', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ movements: inventoryService.listAllMovements(req.authUser!) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/inventory/movements/all', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ movements: inventoryService.listAllMovements(req.authUser!) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/inventory/:id', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(inventoryService.getInventoryById(String(req.params.id), req.authUser!));
    } catch (err) {
      next(err);
    }
  });

  router.get('/inventory/:id/movements', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ movements: inventoryService.getMovementsForLot(String(req.params.id), req.authUser!) });
    } catch (err) {
      next(err);
    }
  });

  // SHELTER REQUESTS
  router.post('/shelter-requests', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(createShelterRequestSchema, req.body);
      res.status(201).json({ request: await requestService.createRequest(req.authUser!, data) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/shelter-requests', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ requests: requestService.listRequests(req.authUser!) });
  });

  router.get('/shelter-requests/:id', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(requestService.getRequestById(String(req.params.id)));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/shelter-requests/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(updateShelterRequestSchema, req.body);
      res.json(await requestService.updateRequest(req.authUser!, String(req.params.id), data));
    } catch (err) {
      next(err);
    }
  });

  // ALLOCATIONS & NEED EQUITY ENGINE
  router.get('/allocations/recommendations', requireAuth, (_req, res) => {
    res.json({ recommendations: equityEngine.generateRecommendations() });
  });

  router.get('/allocations', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ allocations: allocationService.listAllocations(req.authUser!) });
  });

  router.post('/allocations', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(createAllocationSchema, req.body);
      const idempotencyKey = req.headers['idempotency-key']
        ? String(req.headers['idempotency-key'])
        : undefined;
      const result = await allocationService.reserveAllocation(req.authUser!, data, idempotencyKey);
      res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/allocations/:id', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ allocation: allocationService.getAllocationById(String(req.params.id), req.authUser!) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/allocations/:id/release', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(releaseAllocationSchema, req.body);
      res.json(await allocationService.releaseAllocation(req.authUser!, String(req.params.id), data));
    } catch (err) {
      next(err);
    }
  });

  // CHANGE-AWARE REDISTRIBUTION
  router.get('/redistributions/recommendations', requireAuth, (_req, res) => {
    res.json({ recommendations: allocationService.listRedistributions() });
  });

  router.post('/redistributions', requireAuth, (_req, res) => {
    res.json({ recommendations: allocationService.listRedistributions() });
  });

  router.post('/redistributions/:id/approve', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(approveRedistributionSchema, req.body);
      res.json(
        await allocationService.approveRedistribution(req.authUser!, String(req.params.id), data)
      );
    } catch (err) {
      next(err);
    }
  });

  // INTER-ORGANISATION COORDINATION (supports both /organisation-transfers* and /transfers*)
  router.get('/organisation-network', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json(transferService.getOrganisationNetwork(req.authUser!));
  });

  const handleListTransfers = (req: AuthenticatedRequest, res: Response) => {
    res.json({
      transfers: transferService.listTransfers(req.authUser!),
      discrepancies: transferService.listDiscrepancies(req.authUser!),
    });
  };
  const handleCreateTransfer = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = validateBody(createTransferSchema, req.body);
      res.status(201).json({ transfer: await transferService.requestTransfer(req.authUser!, data) });
    } catch (err) {
      next(err);
    }
  };
  const handleGetTransfer = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const transfers = transferService.listTransfers(req.authUser!);
      const found = transfers.find((t) => t.transferId === String(req.params.id));
      if (!found) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Transfer not found.' } });
        return;
      }
      res.json({ transfer: found });
    } catch (err) {
      next(err);
    }
  };
  const handleApproveTransfer = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = validateBody(approveTransferSchema, req.body);
      res.json({
        transfer: await transferService.approveTransfer(req.authUser!, String(req.params.id), data),
      });
    } catch (err) {
      next(err);
    }
  };
  const handleDispatchTransfer = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = validateBody(dispatchTransferSchema, req.body);
      res.json({
        transfer: await transferService.dispatchTransfer(req.authUser!, String(req.params.id), data),
      });
    } catch (err) {
      next(err);
    }
  };
  const handleReceiveTransfer = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = validateBody(receiveTransferSchema, req.body);
      res.json(await transferService.receiveTransfer(req.authUser!, String(req.params.id), data));
    } catch (err) {
      next(err);
    }
  };
  const handleReconcileTransfer = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const data = validateBody(reconcileTransferSchema, req.body);
      res.json(await transferService.reconcileTransfer(req.authUser!, String(req.params.id), data));
    } catch (err) {
      next(err);
    }
  };

  for (const prefix of ['/organisation-transfers', '/transfers']) {
    router.get(prefix, requireAuth, handleListTransfers);
    router.post(prefix, requireAuth, handleCreateTransfer);
    router.get(`${prefix}/:id`, requireAuth, handleGetTransfer);
    router.post(`${prefix}/:id/approve`, requireAuth, handleApproveTransfer);
    router.post(`${prefix}/:id/dispatch`, requireAuth, handleDispatchTransfer);
    router.post(`${prefix}/:id/receive`, requireAuth, handleReceiveTransfer);
    router.post(`${prefix}/:id/reconcile`, requireAuth, handleReconcileTransfer);
  }

  // VOLUNTEER TASKS & HANDOVERS
  router.get('/volunteer/tasks', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ tasks: volunteerService.listTasks(req.authUser!) });
  });

  router.post('/volunteer/tasks/:id/accept', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ task: await volunteerService.acceptTask(req.authUser!, String(req.params.id)) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/volunteer/tasks/:id/decline', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(volunteerDeclineSchema, req.body);
      res.json({
        task: await volunteerService.declineTask(req.authUser!, String(req.params.id), data),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/volunteer/tasks/:id/pickup', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({
        task: await volunteerService.updateTransitStage(
          req.authUser!,
          String(req.params.id),
          'PICKUP_CONFIRMED'
        ),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/volunteer/tasks/:id/transit', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({
        task: await volunteerService.updateTransitStage(
          req.authUser!,
          String(req.params.id),
          'IN_TRANSIT'
        ),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/volunteer/tasks/:id/complete', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(verifyHandoverSchema, {
        ...req.body,
        taskId: String(req.params.id),
      });
      res.json(await volunteerService.verifyHandover(req.authUser!, data));
    } catch (err) {
      next(err);
    }
  });

  router.post('/handovers/issue-code/:taskId', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await volunteerService.issueHandoverCode(req.authUser!, String(req.params.taskId)));
    } catch (err) {
      next(err);
    }
  });

  router.post('/handovers/verify', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const data = validateBody(verifyHandoverSchema, req.body);
      res.json(await volunteerService.verifyHandover(req.authUser!, data));
    } catch (err) {
      next(err);
    }
  });

  router.get('/handovers/:id', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ handover: volunteerService.getHandoverById(String(req.params.id)) });
    } catch (err) {
      next(err);
    }
  });

  // ADMINISTRATION ENDPOINTS (Platform Admin strictly enforced)
  router.get(
    '/admin/organisations',
    requireAuth,
    requireRoles('PLATFORM_ADMIN'),
    (req: AuthenticatedRequest, res) => {
      res.json({ organisations: orgService.listOrganisations(req.authUser!) });
    }
  );

  router.patch(
    '/admin/organisations/:id/verify',
    requireAuth,
    requireRoles('PLATFORM_ADMIN'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const data = validateBody(verifyOrganisationSchema, req.body);
        res.json({
          organisation: await orgService.verifyOrganisation(req.authUser!, String(req.params.id), data),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/admin/analytics',
    requireAuth,
    requireRoles('PLATFORM_ADMIN'),
    (req: AuthenticatedRequest, res) => {
      res.json(
        analyticsAndMapService.getOverviewAnalytics({
          organisationId: req.query.organisationId ? String(req.query.organisationId) : undefined,
          centreId: req.query.centreId ? String(req.query.centreId) : undefined,
          category: req.query.category ? String(req.query.category) : undefined,
          shelterId: req.query.shelterId ? String(req.query.shelterId) : undefined,
        })
      );
    }
  );

  router.get(
    '/admin/audit',
    requireAuth,
    requireRoles('PLATFORM_ADMIN'),
    (req: AuthenticatedRequest, res, next) => {
      try {
        res.json({ events: analyticsAndMapService.listAuditEvents(req.authUser!) });
      } catch (err) {
        next(err);
      }
    }
  );

  // MAPS, NOTIFICATIONS, ANALYTICS, AUDIT
  router.get('/maps/locations', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ locations: analyticsAndMapService.getOperationalLocations(req.authUser!) });
  });

  router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ notifications: analyticsAndMapService.listNotifications(req.authUser!) });
  });

  router.patch('/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({
        notification: await analyticsAndMapService.markNotificationRead(
          req.authUser!,
          String(req.params.id)
        ),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/analytics/overview', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json(
      analyticsAndMapService.getOverviewAnalytics({
        organisationId: req.query.organisationId ? String(req.query.organisationId) : undefined,
        centreId: req.query.centreId ? String(req.query.centreId) : undefined,
        category: req.query.category ? String(req.query.category) : undefined,
        shelterId: req.query.shelterId ? String(req.query.shelterId) : undefined,
      })
    );
  });

  router.get('/analytics/inventory', requireAuth, (req: AuthenticatedRequest, res) => {
    const overview = analyticsAndMapService.getOverviewAnalytics({
      organisationId: req.query.organisationId ? String(req.query.organisationId) : undefined,
      centreId: req.query.centreId ? String(req.query.centreId) : undefined,
      category: req.query.category ? String(req.query.category) : undefined,
    });
    res.json({ categoryBreakdown: overview.categoryBreakdown, totals: overview.totals });
  });

  router.get('/analytics/fulfilment', requireAuth, (req: AuthenticatedRequest, res) => {
    const overview = analyticsAndMapService.getOverviewAnalytics({
      shelterId: req.query.shelterId ? String(req.query.shelterId) : undefined,
      category: req.query.category ? String(req.query.category) : undefined,
    });
    res.json({
      fulfilmentPercentage: overview.totals.fulfilmentPercentage,
      outstandingShelterNeeds: overview.totals.outstandingShelterNeeds,
      avgWaitingHours: overview.totals.avgWaitingHours,
    });
  });

  router.get('/analytics/organisations', requireAuth, (req: AuthenticatedRequest, res) => {
    const overview = analyticsAndMapService.getOverviewAnalytics({
      organisationId: req.query.organisationId ? String(req.query.organisationId) : undefined,
    });
    res.json({
      verifiedOrganisations: overview.totals.verifiedOrganisations,
      pendingOrganisations: overview.totals.pendingOrganisations,
      transferSuccessRate: overview.totals.transferSuccessRate,
      transferDiscrepancyRate: overview.totals.transferDiscrepancyRate,
    });
  });

  router.get('/audit-events', requireAuth, (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ events: analyticsAndMapService.listAuditEvents(req.authUser!) });
    } catch (err) {
      next(err);
    }
  });

  // ADMIN DEMO SEED CONTROLS (Platform Admin only, disabled when demo mode is turned off)
  router.post(
    '/admin/demo-seed',
    requireAuth,
    requireRoles('PLATFORM_ADMIN'),
    async (_req, res, next) => {
      try {
        if (!isDemoEnvironmentEnabled()) {
          throw new ForbiddenError('Demo environment seeding is disabled in production.');
        }
        res.json(await loadDemoSeedData(store));
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/admin/demo-seed',
    requireAuth,
    requireRoles('PLATFORM_ADMIN'),
    async (_req, res, next) => {
      try {
        if (!isDemoEnvironmentEnabled()) {
          throw new ForbiddenError('Demo environment controls are disabled in production.');
        }
        res.json(await clearDemoSeedData(store));
      } catch (err) {
        next(err);
      }
    }
  );

  // Structured Error Handler with CloudWatch-ready logging (never exposes sensitive data)
  router.use((err: unknown, req: AuthenticatedRequest, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      logApiError({
        message: err.message,
        statusCode: err.statusCode,
        errorCode: err.code,
        method: req.method,
        path: req.path,
        actorUserId: req.authUser?.userId,
      });
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
        },
      });
      return;
    }

    logApiError({
      message: err instanceof Error ? err.message : 'Unexpected server error',
      statusCode: 500,
      errorCode: 'INTERNAL_SERVER_ERROR',
      method: req.method,
      path: req.path,
      actorUserId: req.authUser?.userId,
    });
    res.status(500).json({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred while processing the request.',
      },
    });
  });

  return router;
}
