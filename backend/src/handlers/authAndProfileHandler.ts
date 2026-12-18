import { AuthService, isDemoEnvironmentEnabled } from '../services/authService.ts';
import { OrganisationService } from '../services/organisationService.ts';
import { AnalyticsAndMapService } from '../services/analyticsAndMapService.ts';
import { getAwsIntegrationStatus } from '../services/awsClients.ts';
import { parseCookieValue, resolveAuthenticatedUser } from '../middleware/auth.ts';
import {
  bootstrapAdminSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from '../validators/schemas.ts';
import {
  assertRoles,
  authenticateLambdaRequest,
  createLambdaHandler,
  jsonResponse,
  validateSchema,
} from './shared/lambdaRuntime.ts';

function buildSessionCookies(token: string, refreshToken?: string): string[] {
  const isHttps =
    process.env.APP_URL?.startsWith('https://') ||
    process.env.APP_ORIGIN_URL?.startsWith('https://') ||
    process.env.NODE_ENV === 'production';
  const sameSite = isHttps ? 'None' : 'Lax';
  const secureFlag = isHttps ? '; Secure' : '';
  const cookies: string[] = [];

  if (token) {
    cookies.push(
      `wr_session=${encodeURIComponent(token)}; HttpOnly; Path=/; Max-Age=43200; SameSite=${sameSite}${secureFlag}`
    );
  }
  if (refreshToken) {
    cookies.push(
      `wr_refresh=${encodeURIComponent(refreshToken)}; HttpOnly; Path=/; Max-Age=604800; SameSite=${sameSite}${secureFlag}`
    );
  }
  return cookies;
}

function buildClearSessionCookies(): string[] {
  return [
    'wr_session=; HttpOnly; Path=/; Max-Age=0',
    'wr_refresh=; HttpOnly; Path=/; Max-Age=0',
  ];
}

export const handler = createLambdaHandler('AuthAndProfileFunction', async (req, store) => {
  await store.ensureHydrated();

  const authService = new AuthService(store);
  const orgService = new OrganisationService(store);
  const analyticsAndMapService = new AnalyticsAndMapService(store);

  if (req.method === 'GET' && req.path === '/health') {
    return jsonResponse(200, {
      status: 'ok',
      service: 'winter-relief-api',
      runtime: 'aws-lambda',
      timestamp: new Date().toISOString(),
    });
  }

  if (req.method === 'GET' && req.path === '/system/aws-status') {
    return jsonResponse(200, {
      integrations: getAwsIntegrationStatus(),
      platformAdminClaimRequired: authService.isPlatformAdminClaimRequired(),
      demoMode: isDemoEnvironmentEnabled(),
    });
  }

  if (req.method === 'GET' && req.path === '/public/snapshot') {
    return jsonResponse(200, {
      ...analyticsAndMapService.getPublicOperationalSnapshot(),
      demoMode: isDemoEnvironmentEnabled(),
    });
  }

  if (req.method === 'GET' && req.path === '/public/locations') {
    return jsonResponse(200, {
      locations: analyticsAndMapService.getOperationalLocations(),
    });
  }

  if (req.method === 'GET' && req.path === '/public/organisations') {
    return jsonResponse(200, {
      organisations: orgService.listOrganisations(),
    });
  }

  if (req.method === 'GET' && req.path === '/public/centres') {
    return jsonResponse(200, {
      centres: orgService.listCentres().filter((c) => c.verificationStatus === 'VERIFIED'),
    });
  }

  if (req.method === 'GET' && req.path === '/auth/session') {
    try {
      const { user } = await resolveAuthenticatedUser({
        store,
        authorizationHeader: req.headers.authorization,
        cookieHeader: req.headers.cookie,
      });
      return jsonResponse(200, { authenticated: true, ...authService.getMe(user.userId) });
    } catch {
      const refreshCookie = parseCookieValue(req.headers.cookie, 'wr_refresh');
      if (refreshCookie) {
        try {
          const refreshed = await authService.refreshSession(refreshCookie);
          if (refreshed.user) {
            return jsonResponse(
              200,
              {
                authenticated: true,
                token: refreshed.token,
                ...authService.getMe(refreshed.user.userId),
              },
              buildSessionCookies(
                refreshed.token,
                'refreshToken' in refreshed ? refreshed.refreshToken : undefined
              )
            );
          }
        } catch {
          return jsonResponse(
            200,
            { authenticated: false, user: null, organisation: null },
            buildClearSessionCookies()
          );
        }
      }
      return jsonResponse(200, { authenticated: false, user: null, organisation: null });
    }
  }

  if (req.method === 'POST' && req.path === '/auth/bootstrap-admin') {
    const data = validateSchema(bootstrapAdminSchema, req.body);
    const result = await authService.bootstrapPlatformAdmin(data);
    return jsonResponse(201, result, buildSessionCookies(result.token, result.refreshToken));
  }

  if (req.method === 'POST' && req.path === '/auth/register') {
    const data = validateSchema(registerSchema, req.body);
    return jsonResponse(201, await authService.register(data));
  }

  if (req.method === 'POST' && req.path === '/auth/verify') {
    const data = validateSchema(verifyEmailSchema, req.body);
    const result = await authService.verifyEmail(data);
    return jsonResponse(200, result, buildSessionCookies(result.token, result.refreshToken));
  }

  if (req.method === 'POST' && req.path === '/auth/login') {
    const data = validateSchema(loginSchema, req.body);
    const result = await authService.login(data);
    return jsonResponse(200, result, buildSessionCookies(result.token, result.refreshToken));
  }

  if (req.method === 'POST' && req.path === '/auth/refresh') {
    const data = validateSchema(refreshTokenSchema, req.body || {});
    const tokenFromCookie = parseCookieValue(req.headers.cookie, 'wr_refresh');
    const refreshToken = data.refreshToken || tokenFromCookie || '';
    const result = await authService.refreshSession(refreshToken);
    return jsonResponse(
      200,
      result,
      buildSessionCookies(result.token, 'refreshToken' in result ? result.refreshToken : undefined)
    );
  }

  if (req.method === 'POST' && req.path === '/auth/logout') {
    const authHeader = req.headers.authorization;
    const accessToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
    await authService.logout(accessToken);
    return jsonResponse(200, { loggedOut: true }, buildClearSessionCookies());
  }

  if (req.method === 'POST' && req.path === '/auth/forgot-password') {
    const data = validateSchema(forgotPasswordSchema, req.body);
    return jsonResponse(200, await authService.forgotPassword(data));
  }

  if (req.method === 'POST' && req.path === '/auth/reset-password') {
    const data = validateSchema(resetPasswordSchema, req.body);
    return jsonResponse(200, await authService.resetPassword(data));
  }

  if (req.method === 'GET' && req.path === '/users/me') {
    const { user } = await authenticateLambdaRequest(req, store);
    return jsonResponse(200, authService.getMe(user.userId));
  }

  if (req.method === 'PATCH' && req.path === '/users/me') {
    const { user } = await authenticateLambdaRequest(req, store);
    const data = validateSchema(updateProfileSchema, req.body);
    return jsonResponse(200, { user: await authService.updateProfile(user.userId, data) });
  }

  if (req.method === 'GET' && req.path === '/users') {
    const { user } = await authenticateLambdaRequest(req, store);
    assertRoles(user, 'PLATFORM_ADMIN');
    return jsonResponse(200, { users: authService.listUsersForAdmin(user.role) });
  }

  return jsonResponse(404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } });
});
