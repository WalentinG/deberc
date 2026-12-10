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

/** Сервер недоступен: нет сети, не дождались ответа, 5xx или 429 (слишком часто) — «нет связи», повторить позже. */
export const isConnectivityError = (e: unknown): e is ApiError =>
  e instanceof ApiError && (e.kind === 'network' || e.kind === 'timeout' || e.status >= 500 || e.status === 429);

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

// ---------- Общий доступ (docs/API.md → «Общий доступ») ----------

/** Что можно пошарить: партию, серию, круговую. */
export type ShareEntity = 'match' | 'series' | 'roundRobin';
export type Role = 'owner' | 'editor' | 'viewer';
export type InviteRole = 'editor' | 'viewer';

/** Человек: аватарка, имя, @username. */
export interface Person {
  id: number;
  firstName: string;
  lastName: string | null;
  username: string | null;
  photoUrl: string | null;
}

/** «С кем играл»: человек и когда последний раз играли вместе (ISO; null — общая группа без партий). */
export interface PlayedWith extends Person {
  lastPlayedAt: string | null;
}

export interface Invite {
  code: string;
  entity: ShareEntity;
  id: string;
  role: InviteRole;
  expiresAt: string;
  /** Готовая ссылка, если на сервере задан BOT_APP_URL; иначе null — ссылку собирает приложение. */
  url: string | null;
}

/** Превью приглашения: что это, кто позвал, роль. */
export interface InvitePreview {
  code: string;
  entity: ShareEntity;
  id: string;
  role: InviteRole;
  expiresAt: string;
  invitedBy: Person | null;
  /** Пары партии или серии. */
  teams?: [string, string];
  /** Игроки круговой. */
  players?: string[];
  /** Моя роль сейчас; null — доступа ещё нет. */
  myRole: Role | null;
}

export interface AcceptResult {
  entity: ShareEntity;
  id: string;
  role: Role;
  /** Всё содержимое сущности (как изменения /v1/sync) — показать сразу. */
  changes: SyncChange[];
}

export interface Member {
  userId: number;
  user: Person;
  role: Role;
  /** direct — участник этой сущности; group — через серию/круговую партии. */
  via: 'direct' | 'group';
}

export interface AccessInfo {
  entity: ShareEntity;
  id: string;
  ownerId: number;
  myRole: Role;
  members: Member[];
  invites: { code: string; role: InviteRole; expiresAt: string; createdBy: number }[];
}

/** Мои общие партии и группы: роль, владелец, участники (для аватарок и прав в интерфейсе). */
export interface SharedInfo {
  matches: { id: string; role: Role; ownerId: number; userIds: number[] }[];
  groups: { id: string; kind: 'series' | 'roundRobin'; role: Role; ownerId: number; userIds: number[] }[];
  users: Person[];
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
  createInvite(token: string, body: { entity: ShareEntity; id: string; role: InviteRole }): Promise<Invite>;
  invitePreview(token: string, code: string): Promise<InvitePreview>;
  acceptInvite(token: string, code: string): Promise<AcceptResult>;
  revokeInvite(token: string, code: string): Promise<void>;
  access(token: string, entity: ShareEntity, id: string): Promise<AccessInfo>;
  setMemberRole(token: string, entity: ShareEntity, id: string, userId: number, role: InviteRole): Promise<void>;
  removeMember(token: string, entity: ShareEntity, id: string, userId: number): Promise<void>;
  people(token: string): Promise<PlayedWith[]>;
  shared(token: string): Promise<SharedInfo>;
}

export const DEFAULT_TIMEOUT_MS = 10_000;

export function createApi({ baseUrl, fetch: fetchFn, timeoutMs = DEFAULT_TIMEOUT_MS }: ApiOptions): Api {
  const base = baseUrl.replace(/\/+$/, '');

  async function request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, opts: { body?: unknown; token?: string } = {}): Promise<T> {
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
    createInvite: (token, body) => request<Invite>('POST', '/invites', { body, token }),
    invitePreview: (token, code) => request<InvitePreview>('GET', `/invites/${encodeURIComponent(code)}`, { token }),
    acceptInvite: async (token, code) => {
      const r = await request<AcceptResult>('POST', `/invites/${encodeURIComponent(code)}/accept`, { token });
      return { ...r, changes: Array.isArray(r.changes) ? r.changes : [] };
    },
    revokeInvite: async (token, code) => {
      await request('DELETE', `/invites/${encodeURIComponent(code)}`, { token });
    },
    access: (token, entity, id) => request<AccessInfo>('GET', `/access/${entity}/${encodeURIComponent(id)}`, { token }),
    setMemberRole: async (token, entity, id, userId, role) => {
      await request('PUT', `/members/${entity}/${encodeURIComponent(id)}/${userId}`, { body: { role }, token });
    },
    removeMember: async (token, entity, id, userId) => {
      await request('DELETE', `/members/${entity}/${encodeURIComponent(id)}/${userId}`, { token });
    },
    people: async (token) => {
      const r = await request<{ people?: unknown }>('GET', '/people', { token });
      return Array.isArray(r.people) ? (r.people as PlayedWith[]).filter(isPerson) : [];
    },
    shared: async (token) => {
      const r = await request<Partial<SharedInfo>>('GET', '/shared', { token });
      return {
        matches: Array.isArray(r.matches) ? r.matches : [],
        groups: Array.isArray(r.groups) ? r.groups : [],
        users: Array.isArray(r.users) ? r.users.filter(isPerson) : [],
      };
    },
  };
}

/** Похоже ли на человека из ответа (id и имя). */
export function isPerson(v: unknown): v is Person {
  const p = v as Partial<Person> | null | undefined;
  return Boolean(p && typeof p === 'object' && typeof p.id === 'number' && typeof p.firstName === 'string');
}

/** Похоже ли на профиль (минимум, без которого UI не покажет имя). */
export function isProfile(v: unknown): v is Profile {
  const p = v as Partial<Profile> | null | undefined;
  return Boolean(p && typeof p === 'object' && typeof p.id === 'number' && typeof p.firstName === 'string');
}
