import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

export const TOKEN_KEY = 'ct_mobile_session_token';
export const SCHOOL_KEY = 'ct_mobile_school_binding';

export class ApiError extends Error {
  status: number;
  code?: string;
  schoolNotice?: string;
  isNetwork: boolean;
  isUnauthorized: boolean;
  isPaused: boolean;
  data?: unknown;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      schoolNotice?: string;
      isNetwork?: boolean;
      data?: unknown;
    } = {}
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status ?? 0;
    this.code = options.code;
    this.schoolNotice = options.schoolNotice;
    this.isNetwork = Boolean(options.isNetwork);
    this.isUnauthorized = this.status === 401;
    const pausedCodes = new Set([
      'portal_offline',
      'teachers_disabled',
      'students_disabled',
      'student_portal_paused',
      'teacher_portal_paused',
      'not_synced',
    ]);
    this.isPaused =
      (this.status === 403 || this.status === 409) &&
      Boolean(
        options.schoolNotice ||
          (options.code && pausedCodes.has(options.code)) ||
          /paused|disabled|switched off|offline/i.test(message)
      );
    this.data = options.data;
  }
}

let inMemoryToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;
let baseUrlOverride: string | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export function notifyUnauthorized() {
  unauthorizedHandler?.();
}

export function setApiBaseUrlOverride(url: string | null) {
  baseUrlOverride = url ? url.replace(/\/+$/, '') : null;
}

export function getApiBaseUrl(): string {
  if (baseUrlOverride) return baseUrlOverride;
  const fromEnv = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (fromEnv && fromEnv.trim()) {
    return fromEnv.trim().replace(/\/+$/, '');
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  const fromExtra = Constants.expoConfig?.extra?.apiBaseUrl as string | undefined;
  if (fromExtra && fromExtra.trim()) {
    return fromExtra.trim().replace(/\/+$/, '');
  }
  return 'https://portal.cognitara.net';
}

const TOKEN_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

let tokenLoaded = false;
let tokenWrites: Promise<void> = Promise.resolve();

export async function getStoredToken(): Promise<string | null> {
  if (tokenLoaded) return inMemoryToken;
  try {
    let stored: string | null = null;
    if (Platform.OS === 'web') {
      stored = typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_KEY) : null;
    } else {
      stored = await SecureStore.getItemAsync(TOKEN_KEY, TOKEN_STORE_OPTIONS);
      if (!stored) {
        const legacy = await SecureStore.getItemAsync(TOKEN_KEY);
        if (legacy) {
          stored = legacy;
          await SecureStore.setItemAsync(TOKEN_KEY, legacy, TOKEN_STORE_OPTIONS).catch(() => {});
        }
      }
    }
    // A sign-in or sign-out may have finished while the keychain was locked.
    if (!tokenLoaded) {
      inMemoryToken = stored;
      tokenLoaded = true;
    }
  } catch {
    // Keep the keychain read retryable.
  }
  return inMemoryToken;
}

export function setStoredToken(token: string | null): Promise<void> {
  tokenLoaded = true;
  inMemoryToken = token;
  tokenWrites = tokenWrites.then(async () => {
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined') return;
      if (token) window.localStorage.setItem(TOKEN_KEY, token);
      else window.localStorage.removeItem(TOKEN_KEY);
    } else if (token) {
      await SecureStore.setItemAsync(TOKEN_KEY, token, TOKEN_STORE_OPTIONS);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_KEY, TOKEN_STORE_OPTIONS).catch(() => {});
      await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
    }
  }).catch(async () => {
    // Never leave a previous account's token behind after a failed replacement.
    try {
      if (Platform.OS === 'web') window.localStorage.removeItem(TOKEN_KEY);
      else {
        await SecureStore.deleteItemAsync(TOKEN_KEY, TOKEN_STORE_OPTIONS).catch(() => {});
        await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
      }
    } catch { /* Keychain unavailable. No offline session without matching local profile. */ }
  });
  return tokenWrites;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  headers?: Record<string, string>;
  timeoutMs?: number;
  skipAuth?: boolean;
  retries?: number;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const base = getApiBaseUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${base}${normalizedPath}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
  }
  return url.toString();
}

// The portal routes below always return { ok: true } for a completed write.
// A gateway can return HTTP 200 with an HTML login page. Treat it as unknown,
// not success. Student attempts and Copilot have their own receipt contracts.
const confirmedPortalWrites = new Set([
  'auth/me', 'register', 'recover-school-id', 'control', 'roster', 'teacher/students',
  'common-entrance', 'settings', 'subjects', 'logs', 'support', 'results',
  'standardized/exams', 'exams',
]);

function needsWriteConfirmation(path: string): boolean {
  const prefix = '/api/v1/portal/';
  if (!path.startsWith(prefix)) return false;
  const route = path.slice(prefix.length);
  return confirmedPortalWrites.has(route) || /^exams\/(?:\d+(?:\/questions)?|bulk)$/.test(route);
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    method = 'GET',
    body,
    query,
    headers = {},
    timeoutMs = 20000,
    skipAuth = false,
    retries: requestedRetries = 0,
    signal,
  } = options;

  // A timed-out mutation may already have been committed on the server.
  const retries = method === 'GET' ? requestedRetries : 0;
  const url = buildUrl(path, query);
  const token = skipAuth ? null : await getStoredToken();

  const requestHeaders: Record<string, string> = {
    Accept: 'application/json',
    ...headers,
  };

  if (token) {
    requestHeaders.Authorization = `Bearer ${token}`;
  }

  let fetchBody: string | FormData | undefined;
  if (body !== undefined && body !== null) {
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      fetchBody = body;
    } else {
      requestHeaders['Content-Type'] = 'application/json';
      fetchBody = JSON.stringify(body);
    }
  }

  // A user may change accounts while a request is in flight or backing off.
  // Do not apply the previous user's data or 401 to the current session.
  const assertSession = () => {
    if (!skipAuth && token !== inMemoryToken) {
      throw new ApiError('Your session changed. Refresh to continue.', { status: 409, code: 'session_changed' });
    }
  };

  let attempt = 0;
  while (true) {
    assertSession();
    if (signal?.aborted) throw new ApiError('Cancelled.', { code: 'ABORTED' });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener('abort', onExternalAbort);

    try {
      const response = await fetch(url, {
        method,
        headers: requestHeaders,
        body: fetchBody,
        credentials: Platform.OS === 'web' ? 'include' : 'omit',
        signal: controller.signal,
      });

      let parsed: any = null;
      let invalidJson = false;
      const text = await response.text();
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
      if (controller.signal.aborted) throw Object.assign(new Error(), { name: 'AbortError' });
      assertSession();
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          invalidJson = true;
          parsed = { raw: text };
        }
      }

      if (!response.ok) {
        const machineCode =
          parsed?.code ||
          (typeof parsed?.error === 'string' && /^[a-z0-9_]+$/i.test(parsed.error)
            ? parsed.error
            : undefined);
        const message =
          parsed?.message ||
          (typeof parsed?.error === 'string' ? parsed.error : undefined) ||
          (response.status === 401
            ? 'Invalid username or password.'
            : response.status === 403
            ? 'Access restricted for this account.'
            : `Request failed (${response.status})`);

        const isPasswordCheck = path.includes('/auth/me') && method === 'PATCH';
        if (response.status === 401 && !skipAuth && !path.includes('/auth/login') && !isPasswordCheck) {
          unauthorizedHandler?.();
        }

        const err = new ApiError(message, {
          status: response.status,
          code: machineCode,
          schoolNotice: parsed?.school_notice,
          data: parsed,
        });

        if (attempt < retries && response.status >= 500) {
          attempt += 1;
          await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt - 1)));
          continue;
        }
        throw err;
      }

      if (method !== 'GET' && needsWriteConfirmation(path) && parsed?.ok !== true) {
        const message = parsed?.ok === false && typeof parsed.message === 'string' && parsed.message.trim();
        throw new ApiError(message || 'The portal did not confirm this change. Refresh before trying again.', {
          status: 502, code: 'unconfirmed_write',
        });
      }
      if (method === 'GET' && (invalidJson || !parsed || typeof parsed !== 'object')) {
        throw new ApiError('The portal returned an unreadable response. Please try again.', {
          status: 502, code: path === '/api/v1/portal/resolve' ? 'invalid_school' : 'invalid_response',
        });
      }
      return parsed as T;
    } catch (error: any) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);

      if (signal?.aborted) throw new ApiError('Cancelled.', { code: 'ABORTED' });
      if (error instanceof ApiError) {
        throw error;
      }

      const isAbort = error?.name === 'AbortError';
      if (attempt < retries && !signal?.aborted) {
        attempt += 1;
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt - 1)));
        continue;
      }

      throw new ApiError(
        isAbort ? 'Connection timed out. Please try again.' : 'Unable to reach your school portal.',
        { status: 0, isNetwork: true }
      );
    }
  }
}
