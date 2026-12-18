// Session tokens are held strictly in JS memory (never in localStorage/sessionStorage).
// Session persistence across page reloads relies on server-issued HttpOnly cookies (`wr_session`, `wr_refresh`).
let memoryBearerToken: string | null = null;
let memoryRefreshToken: string | null = null;
let sessionExpiredHandler: (() => void) | null = null;
let activeRefreshPromise: Promise<boolean> | null = null;

const API_BASE_URL = (
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL ||
  '/api'
).replace(/\/$/, '');

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

export function setInMemoryToken(token: string | null): void {
  memoryBearerToken = token;
}

export function setInMemoryTokens(token: string | null, refreshToken?: string | null): void {
  memoryBearerToken = token;
  if (refreshToken !== undefined) {
    memoryRefreshToken = refreshToken;
  }
}

export function getInMemoryToken(): string | null {
  return memoryBearerToken;
}

export function setOnSessionExpired(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function attemptTokenRefresh(): Promise<boolean> {
  if (activeRefreshPromise) return activeRefreshPromise;

  activeRefreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(memoryRefreshToken ? { refreshToken: memoryRefreshToken } : {}),
      });
      if (!response.ok) {
        return false;
      }
      const data = (await response.json()) as { token?: string; refreshToken?: string };
      if (!data.token) return false;
      setInMemoryTokens(data.token, data.refreshToken ?? memoryRefreshToken);
      return true;
    } catch {
      return false;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

const NON_REFRESHABLE_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/verify',
  '/auth/refresh',
  '/auth/bootstrap-admin',
  '/auth/forgot-password',
  '/auth/reset-password',
]);

export async function apiRequest<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    idempotencyKey?: string;
    skipAuthRefresh?: boolean;
  }
): Promise<T> {
  const executeFetch = async () => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (memoryBearerToken) {
      headers['Authorization'] = `Bearer ${memoryBearerToken}`;
    }
    if (options?.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }

    return fetch(`${API_BASE_URL}${path}`, {
      method: options?.method || 'GET',
      headers,
      credentials: 'include',
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  };

  let response = await executeFetch();

  if (
    response.status === 401 &&
    !options?.skipAuthRefresh &&
    !NON_REFRESHABLE_PATHS.has(path.split('?')[0])
  ) {
    const refreshed = await attemptTokenRefresh();
    if (refreshed) {
      response = await executeFetch();
    } else if (memoryBearerToken || memoryRefreshToken) {
      setInMemoryTokens(null, null);
      sessionExpiredHandler?.();
    }
  }

  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  }

  if (!response.ok) {
    const errObj = parsed.error as { message?: string; code?: string } | undefined;
    throw new ApiClientError(
      errObj?.message || `Request failed (${response.status})`,
      response.status,
      errObj?.code || 'HTTP_ERROR'
    );
  }

  return parsed as T;
}

export function createIdempotencyKey(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}
