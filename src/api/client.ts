// Клиент API сервера (контракт — docs/API.md). Ничего не знает о Telegram, сторе и localStorage:
// базовый адрес, fetch и таймаут передаются снаружи — так его легко проверить с fetch-заглушкой.

/** Профиль пользователя — как его отдаёт сервер (данные из Telegram). */
export interface Profile {
  /** Telegram user id. */
  id: number;
  firstName: string;
  lastName: string | null;
  username: string | null;
  languageCode: string | null;
  isPremium: boolean;
  photoUrl: string | null;
  allowsWriteToPm: boolean;
  createdAt: string;
  lastSeenAt: string;
}

export interface AuthResult {
  token: string;
  /** ISO 8601. */
  expiresAt: string;
  user: Profile;
}

export interface Health {
  ok: boolean;
  version: string;
}

/**
 * Ошибка запроса. kind: network — сеть (нет интернета, сервер недоступен), timeout — не дождались ответа,
 * http — сервер ответил ошибкой; code — стабильный код из `{ error: { code } }` (для network/timeout — 'network'/'timeout').
 */
export class ApiError extends Error {
  constructor(
    readonly kind: 'network' | 'timeout' | 'http',
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** 401 по токену: токен выбросить и войти заново (API.md: unauthorized / token_expired). */
export const isAuthError = (e: unknown): e is ApiError =>
  e instanceof ApiError && e.status === 401 && (e.code === 'unauthorized' || e.code === 'token_expired');

/** Сервер недоступен: нет сети, не дождались ответа или 5xx — «нет связи», повторить позже. */
export const isConnectivityError = (e: unknown): e is ApiError =>
  e instanceof ApiError && (e.kind === 'network' || e.kind === 'timeout' || e.status >= 500);

/** Изменение одной записи в обмене /v1/sync (docs/API.md → «Синхронизация»). */
export interface SyncChange {
  type: 'group' | 'match' | 'hand';
  id: string;
  /** Только у сдачи. */
  matchId?: string;
  /** Когда запись изменили на телефоне, мс. */
  updatedAt: number;
  deleted?: boolean;
  data?: Record<string, unknown>;
  /** Только в ответе. */
  ownerId?: number;
}

export interface SyncRequest {
  cursor: string;
  changes: SyncChange[];
}

export interface SyncResponse {
  changes: SyncChange[];
  cursor: string;
  hasMore: boolean;
  rejected: { type: string; id: string; matchId?: string; code: string }[];
  serverTime?: string;
}

export interface ApiOptions {
  /** Адрес API без /v1 и слэша в конце. */
  baseUrl: string;
  /** По умолчанию — глобальный fetch. */
  fetch?: typeof fetch;
  /** Сколько ждать ответа, мс. По умолчанию 10 с. */
  timeoutMs?: number;
}

export interface Api {
  health(): Promise<Health>;
  authTelegram(initData: string): Promise<AuthResult>;
  me(token: string): Promise<Profile>;
  sync(token: string, body: SyncRequest): Promise<SyncResponse>;
}

export const DEFAULT_TIMEOUT_MS = 10_000;

export function createApi({ baseUrl, fetch: fetchFn, timeoutMs = DEFAULT_TIMEOUT_MS }: ApiOptions): Api {
  const base = baseUrl.replace(/\/+$/, '');

  async function request<T>(method: 'GET' | 'POST', path: string, opts: { body?: unknown; token?: string } = {}): Promise<T> {
    const doFetch = fetchFn ?? globalThis.fetch.bind(globalThis);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    let res: Response;
    let text: string;
    try {
      res = await doFetch(`${base}/v1${path}`, {
        method,
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: controller.signal,
      });
      text = await res.text();
    } catch (e) {
      if (timedOut) throw new ApiError('timeout', 0, 'timeout', `${method} ${path}: no answer in ${timeoutMs} ms`);
      throw new ApiError('network', 0, 'network', `${method} ${path}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      clearTimeout(timer);
    }

    let json: unknown;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined;
    }

    if (!res.ok) {
      const err = (json as { error?: { code?: unknown; message?: unknown } } | undefined)?.error;
      const code = typeof err?.code === 'string' ? err.code : res.status >= 500 ? 'internal' : 'http_error';
      const message = typeof err?.message === 'string' ? err.message : `${method} ${path}: HTTP ${res.status}`;
      throw new ApiError('http', res.status, code, message);
    }
    if (json === undefined || json === null || typeof json !== 'object') {
      throw new ApiError('http', res.status, 'bad_response', `${method} ${path}: not a JSON object`);
    }
    return json as T;
  }

  return {
    health: () => request<Health>('GET', '/health'),
    authTelegram: async (initData) => {
      const r = await request<AuthResult>('POST', '/auth/telegram', { body: { initData } });
      if (typeof r.token !== 'string' || typeof r.expiresAt !== 'string' || !isProfile(r.user)) {
        throw new ApiError('http', 200, 'bad_response', 'POST /auth/telegram: unexpected body');
      }
      return r;
    },
    me: async (token) => {
      const r = await request<{ user?: unknown }>('GET', '/me', { token });
      if (!isProfile(r.user)) throw new ApiError('http', 200, 'bad_response', 'GET /me: unexpected body');
      return r.user;
    },
    sync: async (token, body) => {
      const r = await request<Partial<SyncResponse>>('POST', '/sync', { body, token });
      if (!Array.isArray(r.changes) || typeof r.cursor !== 'string') {
        throw new ApiError('http', 200, 'bad_response', 'POST /sync: unexpected body');
      }
      return { changes: r.changes, cursor: r.cursor, hasMore: r.hasMore === true, rejected: Array.isArray(r.rejected) ? r.rejected : [] };
    },
  };
}

/** Похоже ли на профиль (минимум, без которого UI не покажет имя). */
export function isProfile(v: unknown): v is Profile {
  const p = v as Partial<Profile> | null | undefined;
  return Boolean(p && typeof p === 'object' && typeof p.id === 'number' && typeof p.firstName === 'string');
}
