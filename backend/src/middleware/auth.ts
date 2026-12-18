import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { TransactionalStore } from '../repositories/store.ts';
import type { UserRecord, UserRole } from '../models/types.ts';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.ts';
import { isCognitoConfigured } from '../services/awsClients.ts';
import { verifyCognitoJwt } from '../services/cognitoProvider.ts';
import { logAuthFailure } from '../utils/logger.ts';

// Ephemeral fallback secret for local dev when SESSION_SECRET is unset (never hardcoded literal)
const EPHEMERAL_SESSION_KEY = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : EPHEMERAL_SESSION_KEY;
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  if (!expectedHash || !salt) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export interface SessionPayload {
  userId: string;
  role: UserRole;
  exp: number;
  kind?: 'access' | 'refresh';
}

export function signSessionToken(user: UserRecord, ttlSeconds = 60 * 60 * 12): string {
  const payload: SessionPayload = {
    userId: user.userId,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    kind: 'access',
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function signRefreshToken(user: UserRecord, ttlSeconds = 60 * 60 * 24 * 7): string {
  const payload: SessionPayload = {
    userId: user.userId,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    kind: 'refresh',
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string,
  expectedKind: 'access' | 'refresh' = 'access'
): SessionPayload {
  const parts = token.split('.');
  if (parts.length !== 2) {
    throw new UnauthorizedError('Malformed session token.');
  }
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    throw new UnauthorizedError('Invalid session signature.');
  }
  const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
  if (parsed.kind && parsed.kind !== expectedKind) {
    throw new UnauthorizedError(`Invalid token kind: expected ${expectedKind} token.`);
  }
  if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
    throw new UnauthorizedError('Session has expired. Please sign in again.');
  }
  return parsed;
}

export interface AuthenticatedRequest extends Request {
  authUser?: UserRecord;
  authToken?: string;
}

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

/**
 * Resolves an incoming Bearer JWT or HttpOnly cookie into an authoritative backend `UserRecord`.
 * Supports both Amazon Cognito RS256 JWKS JWTs and local HMAC session tokens,
 * always loading the canonical role and organisation from the backend store (never trusting client claims).
 */
export async function resolveAuthenticatedUser(params: {
  store: TransactionalStore;
  authorizationHeader?: string;
  cookieHeader?: string;
}): Promise<{ user: UserRecord; token: string }> {
  let token: string | null = null;
  if (params.authorizationHeader && params.authorizationHeader.startsWith('Bearer ')) {
    token = params.authorizationHeader.slice(7).trim();
  } else {
    token = parseCookieValue(params.cookieHeader, 'wr_session');
  }

  if (!token) {
    throw new UnauthorizedError('Authentication token is missing.');
  }

  await params.store.ensureHydrated();

  const segments = token.split('.');
  let user: UserRecord | undefined;

  if (segments.length === 3) {
    // 3-segment JWT: validate against Amazon Cognito User Pool JWKS RS256 public keys
    if (!isCognitoConfigured()) {
      throw new UnauthorizedError('Cognito JWT received while Cognito is not configured.');
    }
    const claims = await verifyCognitoJwt(token);
    const claimEmail = claims.email?.toLowerCase();
    user = params.store.read((state) =>
      Object.values(state.users).find(
        (u) =>
          (claims.sub && u.cognitoSub === claims.sub) ||
          (claimEmail && u.email.toLowerCase() === claimEmail)
      )
    );
    if (!user) {
      throw new UnauthorizedError('Authenticated Cognito user is not provisioned in Winter Relief.');
    }
  } else {
    const payload = verifySessionToken(token, 'access');
    user = params.store.read((state) => state.users[payload.userId]);
    if (!user) {
      throw new UnauthorizedError('User account no longer exists.');
    }
  }

  if (user.accountStatus === 'SUSPENDED') {
    throw new ForbiddenError('Account is suspended.');
  }
  if (!user.emailVerified || user.accountStatus === 'PENDING_VERIFICATION') {
    throw new ForbiddenError(
      'Email verification is required before accessing protected resources.'
    );
  }

  return { user, token };
}

export function createAuthMiddleware(store: TransactionalStore) {
  return async (req: AuthenticatedRequest, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const { user, token } = await resolveAuthenticatedUser({
        store,
        authorizationHeader: req.headers.authorization,
        cookieHeader: req.headers.cookie,
      });
      req.authUser = user;
      req.authToken = token;
      next();
    } catch (err) {
      logAuthFailure(err instanceof Error ? err.message : 'Authentication rejected', {
        method: req.method,
        path: req.path,
      });
      next(err);
    }
  };
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      return next(new UnauthorizedError('Authentication required.'));
    }
    const effectiveRoles = allowedRoles.includes('ORGANISATION_ADMIN') && !allowedRoles.includes('NGO_ADMIN')
      ? [...allowedRoles, 'NGO_ADMIN' as UserRole]
      : allowedRoles;

    if (!effectiveRoles.includes(req.authUser.role)) {
      logAuthFailure(`Forbidden role ${req.authUser.role} attempted ${req.method} ${req.path}`, {
        actorUserId: req.authUser.userId,
        actorRole: req.authUser.role,
      });
      return next(
        new ForbiddenError(
          `Role ${req.authUser.role} is not authorised for this operation.`
        )
      );
    }
    next();
  };
}

export function sanitizeUserForClient(user: UserRecord) {
  const {
    passwordHash: _ph,
    passwordSalt: _ps,
    verificationCodeHash: _vh,
    resetCodeHash: _rh,
    ...safe
  } = user;
  return safe;
}
