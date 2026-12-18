export type LogLevel = 'INFO' | 'WARN' | 'ERROR';

export type MetricEventKind =
  | 'AUTH_FAILURE'
  | 'INVENTORY_RESERVATION_FAILURE'
  | 'TRANSFER_FAILURE'
  | 'HANDOVER_VERIFICATION_FAILURE'
  | 'API_ERROR'
  | 'LAMBDA_FAILURE'
  | 'SYSTEM_EVENT';

const REDACTED_KEYS = new Set([
  'password',
  'newpassword',
  'oldpassword',
  'passcode',
  'token',
  'accesstoken',
  'idtoken',
  'refreshtoken',
  'authorization',
  'cookie',
  'secret',
  'sessionsecret',
  'onetimecode',
  'plaincodepreview',
  'passwordhash',
  'passwordsalt',
  'verificationcodehash',
  'resetcodehash',
  'handovercodehash',
  'privatepickupaddress',
]);

export function redactSensitiveFields(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (value.startsWith('Bearer ')) return 'Bearer [REDACTED]';
    return value;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveFields(item, depth + 1));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (REDACTED_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactSensitiveFields(v, depth + 1);
    }
  }
  return out;
}

export interface StructuredLogPayload {
  level: LogLevel;
  metricEvent: MetricEventKind;
  message: string;
  lambdaFunction?: string;
  requestId?: string;
  method?: string;
  path?: string;
  statusCode?: number;
  errorCode?: string;
  actorUserId?: string;
  actorRole?: string;
  entityId?: string;
  details?: Record<string, unknown>;
}

export function emitStructuredLog(payload: StructuredLogPayload): void {
  const entry = {
    timestamp: new Date().toISOString(),
    service: 'winter-relief',
    environment: process.env.NODE_ENV || 'development',
    lambdaFunction:
      payload.lambdaFunction || process.env.AWS_LAMBDA_FUNCTION_NAME || 'winter-relief-local-api',
    level: payload.level,
    metricEvent: payload.metricEvent,
    message: payload.message,
    ...(payload.requestId ? { requestId: payload.requestId } : {}),
    ...(payload.method ? { method: payload.method } : {}),
    ...(payload.path ? { path: payload.path } : {}),
    ...(payload.statusCode !== undefined ? { statusCode: payload.statusCode } : {}),
    ...(payload.errorCode ? { errorCode: payload.errorCode } : {}),
    ...(payload.actorUserId ? { actorUserId: payload.actorUserId } : {}),
    ...(payload.actorRole ? { actorRole: payload.actorRole } : {}),
    ...(payload.entityId ? { entityId: payload.entityId } : {}),
    ...(payload.details
      ? { details: redactSensitiveFields(payload.details) as Record<string, unknown> }
      : {}),
  };

  const line = JSON.stringify(entry);
  if (payload.level === 'ERROR') {
    console.error(line);
  } else if (payload.level === 'WARN') {
    console.warn(line);
  } else {
    console.info(line);
  }
}

export function logAuthFailure(message: string, details?: Record<string, unknown>): void {
  emitStructuredLog({
    level: 'WARN',
    metricEvent: 'AUTH_FAILURE',
    errorCode: 'AUTH_FAILURE',
    statusCode: 401,
    message,
    details,
  });
}

export function logInventoryReservationFailure(
  message: string,
  details?: Record<string, unknown>
): void {
  emitStructuredLog({
    level: 'WARN',
    metricEvent: 'INVENTORY_RESERVATION_FAILURE',
    errorCode: 'INVENTORY_RESERVATION_FAILURE',
    message,
    details,
  });
}

export function logTransferFailure(message: string, details?: Record<string, unknown>): void {
  emitStructuredLog({
    level: 'WARN',
    metricEvent: 'TRANSFER_FAILURE',
    errorCode: 'TRANSFER_FAILURE',
    message,
    details,
  });
}

export function logHandoverFailure(message: string, details?: Record<string, unknown>): void {
  emitStructuredLog({
    level: 'WARN',
    metricEvent: 'HANDOVER_VERIFICATION_FAILURE',
    errorCode: 'HANDOVER_VERIFICATION_FAILURE',
    message,
    details,
  });
}

export function logApiError(params: {
  message: string;
  statusCode: number;
  errorCode: string;
  method?: string;
  path?: string;
  requestId?: string;
  actorUserId?: string;
}): void {
  emitStructuredLog({
    level: params.statusCode >= 500 ? 'ERROR' : 'WARN',
    metricEvent: params.statusCode >= 500 ? 'LAMBDA_FAILURE' : 'API_ERROR',
    ...params,
  });
}
