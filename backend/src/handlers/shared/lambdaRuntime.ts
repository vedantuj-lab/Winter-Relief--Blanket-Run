import type {
  APIGatewayProxyEvent,
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
  Context,
} from 'aws-lambda';
import type { ZodType } from 'zod';
import { defaultStore, type TransactionalStore } from '../../repositories/store.ts';
import type { UserRecord, UserRole } from '../../models/types.ts';
import { resolveAuthenticatedUser } from '../../middleware/auth.ts';
import {
  AppError,
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from '../../utils/errors.ts';
import { emitStructuredLog, logApiError } from '../../utils/logger.ts';

export type AnyApiGatewayEvent = APIGatewayProxyEventV2 | APIGatewayProxyEvent;

export interface ParsedLambdaRequest {
  method: string;
  path: string;
  headers: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
  rawEvent: AnyApiGatewayEvent;
  requestId: string;
}

function normalizeHeaders(raw?: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (v !== undefined) out[k.toLowerCase()] = v;
  }
  return out;
}

function normalizePath(rawPath: string): string {
  // Strip stage prefix if present and strip `/api` prefix so handlers match canonical `/donations`, `/users/me`, etc.
  let p = rawPath || '/';
  const apiIdx = p.indexOf('/api/');
  if (apiIdx !== -1) {
    p = p.slice(apiIdx + 4);
  } else if (p === '/api') {
    p = '/';
  }
  return p.startsWith('/') ? p : `/${p}`;
}

export function parseApiGatewayEvent(
  event: AnyApiGatewayEvent,
  context?: Partial<Context>
): ParsedLambdaRequest {
  const isV2 = 'version' in event && event.version === '2.0';
  const method = (
    isV2
      ? (event as APIGatewayProxyEventV2).requestContext.http.method
      : (event as APIGatewayProxyEvent).httpMethod
  ).toUpperCase();

  const rawPath = isV2
    ? (event as APIGatewayProxyEventV2).rawPath
    : (event as APIGatewayProxyEvent).path;

  const headers = normalizeHeaders(event.headers);
  const cookies = (event as APIGatewayProxyEventV2).cookies;
  if (cookies && cookies.length > 0 && !headers.cookie) {
    headers.cookie = cookies.join('; ');
  }

  const query: Record<string, string> = {};
  if (event.queryStringParameters) {
    for (const [k, v] of Object.entries(event.queryStringParameters)) {
      if (typeof v === 'string') query[k] = v;
    }
  }

  let body: unknown = {};
  if (event.body) {
    const rawStr = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf-8')
      : event.body;
    if (rawStr.trim()) {
      try {
        body = JSON.parse(rawStr);
      } catch {
        throw new ValidationError('Invalid JSON request payload.');
      }
    }
  }

  const requestId =
    context?.awsRequestId ||
    (event.requestContext as { requestId?: string })?.requestId ||
    'local-lambda-req';

  return {
    method,
    path: normalizePath(rawPath),
    headers,
    query,
    body,
    rawEvent: event,
    requestId,
  };
}

function getCorsHeaders(): Record<string, string> {
  const origin = process.env.APP_ORIGIN_URL || process.env.APP_URL || '';
  return {
    'Content-Type': 'application/json',
    ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Headers': 'Authorization,Content-Type,Idempotency-Key',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Credentials': 'true',
  };
}

export function jsonResponse(
  statusCode: number,
  body: unknown,
  cookies?: string[]
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: getCorsHeaders(),
    ...(cookies && cookies.length > 0 ? { cookies } : {}),
    body: JSON.stringify(body),
  };
}

export function validateSchema<T>(schema: ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`).join('; '),
      parsed.error.issues
    );
  }
  return parsed.data;
}

export async function authenticateLambdaRequest(
  req: ParsedLambdaRequest,
  store: TransactionalStore = defaultStore
): Promise<{ user: UserRecord; token: string }> {
  await store.ensureHydrated();

  // If API Gateway JWT Authorizer already verified the Cognito JWT at the gateway edge,
  // still resolve the authoritative `UserRecord` from DynamoDB by `sub` or `email` (never trust client role strings).
  const v2Auth = (
    req.rawEvent.requestContext as {
      authorizer?: { jwt?: { claims?: Record<string, unknown> } };
    }
  )?.authorizer?.jwt?.claims;

  if (v2Auth && !req.headers.authorization && !req.headers.cookie) {
    const sub = typeof v2Auth.sub === 'string' ? v2Auth.sub : undefined;
    const email = typeof v2Auth.email === 'string' ? v2Auth.email.toLowerCase() : undefined;
    const user = store.read((state) =>
      Object.values(state.users).find(
        (u) => (sub && u.cognitoSub === sub) || (email && u.email.toLowerCase() === email)
      )
    );
    if (!user) {
      throw new UnauthorizedError('Authenticated Cognito user is not provisioned in Winter Relief.');
    }
    if (user.accountStatus === 'SUSPENDED') {
      throw new ForbiddenError('Account is suspended.');
    }
    if (!user.emailVerified || user.accountStatus === 'PENDING_VERIFICATION') {
      throw new ForbiddenError('Email verification is required.');
    }
    return { user, token: '' };
  }

  return resolveAuthenticatedUser({
    store,
    authorizationHeader: req.headers.authorization,
    cookieHeader: req.headers.cookie,
  });
}

export function assertRoles(user: UserRecord, ...allowedRoles: UserRole[]): void {
  const effectiveRoles =
    allowedRoles.includes('ORGANISATION_ADMIN') && !allowedRoles.includes('NGO_ADMIN')
      ? [...allowedRoles, 'NGO_ADMIN' as UserRole]
      : allowedRoles;

  if (!effectiveRoles.includes(user.role)) {
    throw new ForbiddenError(`Role ${user.role} is not authorised for this operation.`);
  }
}

export function matchPath(pattern: string, actualPath: string): Record<string, string> | null {
  const pSegs = pattern.split('/').filter(Boolean);
  const aSegs = actualPath.split('/').filter(Boolean);
  if (pSegs.length !== aSegs.length) return null;

  const params: Record<string, string> = {};
  for (let i = 0; i < pSegs.length; i++) {
    if (pSegs[i].startsWith(':')) {
      params[pSegs[i].slice(1)] = decodeURIComponent(aSegs[i]);
    } else if (pSegs[i] !== aSegs[i]) {
      return null;
    }
  }
  return params;
}

export function createLambdaHandler(
  functionName: string,
  dispatcher: (
    req: ParsedLambdaRequest,
    store: TransactionalStore
  ) => Promise<APIGatewayProxyStructuredResultV2>
) {
  return async (
    event: AnyApiGatewayEvent,
    context?: Partial<Context>
  ): Promise<APIGatewayProxyStructuredResultV2> => {
    let parsed: ParsedLambdaRequest | undefined;
    try {
      parsed = parseApiGatewayEvent(event, context);
      if (parsed.method === 'OPTIONS') {
        return jsonResponse(204, {});
      }

      emitStructuredLog({
        level: 'INFO',
        metricEvent: 'SYSTEM_EVENT',
        lambdaFunction: functionName,
        requestId: parsed.requestId,
        method: parsed.method,
        path: parsed.path,
        message: `Executing ${functionName}`,
      });

      return await dispatcher(parsed, defaultStore);
    } catch (err) {
      if (err instanceof AppError) {
        logApiError({
          message: err.message,
          statusCode: err.statusCode,
          errorCode: err.code,
          method: parsed?.method,
          path: parsed?.path,
          requestId: parsed?.requestId,
        });
        return jsonResponse(err.statusCode, {
          error: { code: err.code, message: err.message, details: err.details },
        });
      }

      logApiError({
        message: err instanceof Error ? err.message : 'Unhandled Lambda exception',
        statusCode: 500,
        errorCode: 'INTERNAL_SERVER_ERROR',
        method: parsed?.method,
        path: parsed?.path,
        requestId: parsed?.requestId,
      });
      return jsonResponse(500, {
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected error occurred while processing the request.',
        },
      });
    }
  };
}
