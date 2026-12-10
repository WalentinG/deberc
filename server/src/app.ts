import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { Db } from './db.ts'
import { sqlStorage, type Storage } from './storage.ts'
import { fail } from './errors.ts'
import { validateInitData } from './telegram.ts'
import { issueToken, verifyToken } from './token.ts'
import { VERSION } from './version.ts'
import { MAX_BODY_BYTES, MAX_PUSH_CHANGES, parseCursor } from './sync.ts'
import type { Context } from 'hono'
import { INVITE_ROLES, SHARE_ENTITIES, ShareFailure, type InviteRole, type ShareEntity } from './sharing.ts'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { clientIp, createRateLimiter, type RateBucket, type RateLimiter } from './ratelimit.ts'
import { schemaVersion } from './schema.ts'

/**
 * Окружение запроса: настройки (env / .env на своём сервере, wrangler.toml и секреты в Workers)
 * и база. На своём сервере DB — файл SQLite (node:sqlite), в Workers — binding D1.
 */
export interface Bindings {
  DB: Db
  BOT_TOKEN: string
  JWT_SECRET: string
  /** Сколько секунд initData считается свежей (по умолчанию 86400). */
  AUTH_MAX_AGE_SECONDS?: string
  /** Разрешённые Origin через запятую (по умолчанию — DEFAULT_ORIGINS). */
  ALLOWED_ORIGINS?: string
  /** Ссылка на Mini App для приглашений: https://t.me/<бот>/<приложение>. Нет — url в приглашении null. */
  BOT_APP_URL?: string
}

export const DEFAULT_ORIGINS = ['https://walenting.github.io', 'http://localhost:5173', 'http://127.0.0.1:5173']
export const DEFAULT_AUTH_MAX_AGE_SECONDS = 24 * 60 * 60

export interface AppOptions {
  /** Часы, unix-миллисекунды. В тестах подменяются. */
  now?: () => number
  /** Как получить хранилище из окружения. По умолчанию — SQL поверх env.DB. */
  storage?: (env: Bindings) => Storage
  /** Ограничение частоты (src/ratelimit.ts). По умолчанию — своё в памяти; false — выключить. */
  rateLimiter?: RateLimiter | false
  /** Журнал запросов: одна строка на запрос, без персональных данных (redactPath). Нет — не пишем. */
  log?: (line: string) => void
}

/**
 * Путь запроса для журнала — без персональных данных: коды приглашений, id сущностей и пользователей
 * заменяются заглушками. Query-строку не пишем вовсе.
 */
export function redactPath(path: string): string {
  const p = path.split('?')[0] ?? ''
  return p
    .replace(/^(\/v1\/invites\/)[^/]+/, '$1:code')
    .replace(/^(\/v1\/access\/[^/]+\/)[^/]+/, '$1:id')
    .replace(/^(\/v1\/members\/[^/]+\/)[^/]+\/[^/]+/, '$1:id/:userId')
}

export function createApp(opts: AppOptions = {}) {
  const nowMs = opts.now ?? Date.now
  const nowSec = () => Math.floor(nowMs() / 1000)
  const getStorage = opts.storage ?? ((env: Bindings) => sqlStorage(env.DB))

  const limiter = opts.rateLimiter === false ? null : (opts.rateLimiter ?? createRateLimiter())
  const log = opts.log

  const app = new Hono<{ Bindings: Bindings }>().basePath('/v1')

  // Журнал: метод, путь без id и кодов, статус, время. Ни IP, ни токенов, ни тел запросов. /health не пишем —
  // его каждые 30 с дёргает healthcheck Docker.
  if (log) {
    app.use('*', async (c, next) => {
      const started = Date.now()
      await next()
      if (c.req.path === '/v1/health' && c.res.status === 200) return
      log(`${new Date(nowMs()).toISOString()} ${c.req.method} ${redactPath(c.req.path)} ${c.res.status} ${Date.now() - started}ms`)
    })
  }

  app.use('*', (c, next) => {
    const allowed = c.env.ALLOWED_ORIGINS
      ? c.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
      : DEFAULT_ORIGINS
    return cors({
      origin: (origin) => (allowed.includes(origin) ? origin : null),
      allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Authorization', 'Content-Type'],
      maxAge: 86400,
    })(c, next)
  })

  app.get('/health', async (c) => c.json({ ok: true, version: VERSION, schema: await schemaVersion(c.env.DB) }))

  /** Лимит исчерпан — готовый ответ 429 с Retry-After; иначе null. */
  const limited = (c: Context, bucket: RateBucket, key: string): Response | null => {
    if (!limiter) return null
    const r = limiter.hit(bucket, key, nowMs())
    if (r.ok) return null
    c.header('Retry-After', String(r.retryAfterSec))
    return fail(c, 429, 'rate_limited', `Too many requests, retry in ${r.retryAfterSec} s`)
  }

  app.post('/auth/telegram', async (c) => {
    const tooMany = limited(c, 'auth', clientIp((n) => c.req.header(n)))
    if (tooMany) return tooMany
    const { BOT_TOKEN, JWT_SECRET } = c.env
    if (!BOT_TOKEN || !JWT_SECRET) return fail(c, 500, 'misconfigured', 'Server secrets are not configured')

    let body: unknown
    try {
      body = await c.req.json()
    } catch {
      return fail(c, 400, 'bad_request', 'Body must be JSON: { "initData": string }')
    }
    const initData = (body as { initData?: unknown } | null)?.initData
    if (typeof initData !== 'string' || initData === '') {
      return fail(c, 400, 'bad_request', 'Body must be JSON: { "initData": string }')
    }

    const maxAge = Number(c.env.AUTH_MAX_AGE_SECONDS) || DEFAULT_AUTH_MAX_AGE_SECONDS
    const now = nowSec()
    const result = await validateInitData(initData, BOT_TOKEN, { maxAgeSeconds: maxAge, now })
    if (!result.ok) {
      switch (result.reason) {
        case 'expired':
          return fail(c, 401, 'init_data_expired', 'initData is too old, reopen the Mini App')
        case 'no_user':
          return fail(c, 400, 'user_missing', 'initData has no valid user field')
        default:
          return fail(c, 401, 'invalid_init_data', 'initData signature is invalid')
      }
    }

    const user = await getStorage(c.env).users.upsertFromTelegram(result.user, new Date(nowMs()).toISOString())
    const { token, expiresAt } = await issueToken(user.id, JWT_SECRET, now)
    return c.json({ token, expiresAt: new Date(expiresAt * 1000).toISOString(), user })
  })

  type Ctx = Context<{ Bindings: Bindings }>

  /** Пользователь по Bearer-токену или готовый ответ с ошибкой (401 / 500). */
  async function requireUser(c: Ctx): Promise<{ userId: number } | { error: Response }> {
    if (!c.env.JWT_SECRET) return { error: fail(c, 500, 'misconfigured', 'Server secrets are not configured') }
    const header = c.req.header('Authorization') ?? ''
    const m = /^Bearer\s+(\S+)$/i.exec(header)
    if (!m?.[1]) return { error: fail(c, 401, 'unauthorized', 'Missing Bearer token') }
    const t = await verifyToken(m[1], c.env.JWT_SECRET, nowSec())
    if (!t.ok) {
      return {
        error:
          t.reason === 'expired'
            ? fail(c, 401, 'token_expired', 'Session token expired, sign in again')
            : fail(c, 401, 'unauthorized', 'Invalid session token'),
      }
    }
    return { userId: t.userId }
  }

  app.get('/me', async (c) => {
    const auth = await requireUser(c)
    if ('error' in auth) return auth.error
    const user = await getStorage(c.env).users.findById(auth.userId)
    if (!user) return fail(c, 401, 'unauthorized', 'User not found, sign in again')
    return c.json({ user })
  })

  app.post('/sync', async (c) => {
    const auth = await requireUser(c)
    if ('error' in auth) return auth.error
    const tooMany = limited(c, 'sync', String(auth.userId))
    if (tooMany) return tooMany
    const storage = getStorage(c.env)
    if (!(await storage.users.findById(auth.userId))) return fail(c, 401, 'unauthorized', 'User not found, sign in again')

    if (Number(c.req.header('Content-Length') ?? 0) > MAX_BODY_BYTES) {
      return fail(c, 413, 'payload_too_large', `Body is larger than ${MAX_BODY_BYTES} bytes, send fewer changes`)
    }
    const text = await c.req.text()
    if (text.length > MAX_BODY_BYTES) return fail(c, 413, 'payload_too_large', `Body is larger than ${MAX_BODY_BYTES} bytes, send fewer changes`)
    let body: unknown
    try {
      body = JSON.parse(text)
    } catch {
      return fail(c, 400, 'bad_request', 'Body must be JSON: { "cursor": string, "changes": Change[] }')
    }
    const b = (body ?? {}) as { cursor?: unknown; changes?: unknown }
    const cursor = parseCursor(b.cursor)
    const changes = b.changes === undefined ? [] : b.changes
    if (typeof body !== 'object' || body === null || Array.isArray(body) || cursor === null || !Array.isArray(changes)) {
      return fail(c, 400, 'bad_request', 'Body must be JSON: { "cursor": string, "changes": Change[] }')
    }
    if (changes.length > MAX_PUSH_CHANGES) {
      return fail(c, 400, 'too_many_changes', `At most ${MAX_PUSH_CHANGES} changes per request`)
    }
    const result = await storage.sync.sync(auth.userId, changes, cursor, nowMs())
    return c.json({ ...result, serverTime: new Date(nowMs()).toISOString() })
  })

  // ------------------------------------------------------------------ общий доступ (docs/API.md → «Общий доступ»)

  /** Пользователь по токену, который есть в базе, — или ответ-ошибка. */
  async function signedIn(c: Ctx): Promise<{ userId: number; storage: Storage } | { error: Response }> {
    const auth = await requireUser(c)
    if ('error' in auth) return auth
    const storage = getStorage(c.env)
    if (!(await storage.users.findById(auth.userId))) return { error: fail(c, 401, 'unauthorized', 'User not found, sign in again') }
    return { userId: auth.userId, storage }
  }

  const SHARE_STATUS: Record<ShareFailure['code'], ContentfulStatusCode> = {
    bad_request: 400,
    not_found: 404,
    forbidden: 403,
    invite_not_found: 404,
    invite_expired: 410,
    invite_revoked: 410,
    member_not_found: 404,
  }

  /** Обработчик общего доступа: вход, затем fn; ShareFailure → ошибка с кодом. */
  const share =
    (fn: (c: Ctx, userId: number, storage: Storage) => Promise<Response>, bucket?: RateBucket) =>
    async (c: Ctx): Promise<Response> => {
      const who = await signedIn(c)
      if ('error' in who) return who.error
      const tooMany = bucket ? limited(c, bucket, String(who.userId)) : null
      if (tooMany) return tooMany
      try {
        return await fn(c, who.userId, who.storage)
      } catch (e) {
        if (e instanceof ShareFailure) return fail(c, SHARE_STATUS[e.code], e.code, e.code.replace(/_/g, ' '))
        throw e
      }
    }

  const readJson = async (c: Ctx): Promise<Record<string, unknown>> => {
    try {
      const v = (await c.req.json()) as unknown
      if (typeof v === 'object' && v !== null && !Array.isArray(v)) return v as Record<string, unknown>
    } catch {
      /* ниже — bad_request */
    }
    throw new ShareFailure('bad_request')
  }
  const isEntity = (v: unknown): v is ShareEntity => SHARE_ENTITIES.includes(v as ShareEntity)
  const isRole = (v: unknown): v is InviteRole => INVITE_ROLES.includes(v as InviteRole)
  const ID_RE = /^[A-Za-z0-9_.:-]{1,128}$/
  const entityParams = (c: Ctx): { entity: ShareEntity; id: string } => {
    const entity = c.req.param('entity')
    const id = c.req.param('id') ?? ''
    if (!isEntity(entity) || !ID_RE.test(id)) throw new ShareFailure('bad_request')
    return { entity, id }
  }
  const memberParam = (c: Ctx): number => {
    const n = Number(c.req.param('userId'))
    if (!Number.isSafeInteger(n) || n <= 0) throw new ShareFailure('bad_request')
    return n
  }
  const inviteUrl = (c: Ctx, code: string) => {
    const base = c.env.BOT_APP_URL?.trim().replace(/\/+$/, '')
    return base ? `${base}?startapp=${code}` : null
  }

  app.post(
    '/invites',
    share(async (c, userId, storage) => {
      const b = await readJson(c)
      if (!isEntity(b.entity) || typeof b.id !== 'string' || !ID_RE.test(b.id) || !isRole(b.role)) throw new ShareFailure('bad_request')
      const inv = await storage.sharing.createInvite(userId, b.entity, b.id, b.role, nowMs())
      return c.json({ ...inv, url: inviteUrl(c, inv.code) }, 201)
    }, 'invites'),
  )

  app.get(
    '/invites/:code',
    share(async (c, userId, storage) => c.json(await storage.sharing.preview(userId, c.req.param('code') ?? '', nowMs())), 'invites'),
  )

  app.post(
    '/invites/:code/accept',
    share(async (c, userId, storage) => c.json(await storage.sharing.accept(userId, c.req.param('code') ?? '', nowMs())), 'invites'),
  )

  app.delete(
    '/invites/:code',
    share(async (c, userId, storage) => c.json(await storage.sharing.revoke(userId, c.req.param('code') ?? '', nowMs())), 'invites'),
  )

  app.get(
    '/access/:entity/:id',
    share(async (c, userId, storage) => {
      const { entity, id } = entityParams(c)
      return c.json(await storage.sharing.access(userId, entity, id, nowMs()))
    }),
  )

  app.put(
    '/members/:entity/:id/:userId',
    share(async (c, userId, storage) => {
      const { entity, id } = entityParams(c)
      const b = await readJson(c)
      if (!isRole(b.role)) throw new ShareFailure('bad_request')
      return c.json(await storage.sharing.setRole(userId, entity, id, memberParam(c), b.role))
    }),
  )

  app.delete(
    '/members/:entity/:id/:userId',
    share(async (c, userId, storage) => {
      const { entity, id } = entityParams(c)
      return c.json(await storage.sharing.removeMember(userId, entity, id, memberParam(c)))
    }),
  )

  app.get(
    '/people',
    share(async (c, userId, storage) => c.json({ people: await storage.sharing.people(userId) })),
  )

  app.get(
    '/shared',
    share(async (c, userId, storage) => {
      const { lastWith: _l, ...rest } = await storage.sharing.shared(userId)
      return c.json(rest)
    }),
  )

  app.notFound((c) => fail(c, 404, 'not_found', `No route ${c.req.method} ${c.req.path}`))
  app.onError((err, c) => {
    console.error(err)
    return fail(c, 500, 'internal', 'Internal server error')
  })

  return app
}

export type App = ReturnType<typeof createApp>
