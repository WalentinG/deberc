import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { Db } from './db.ts'
import { sqlStorage, type Storage } from './storage.ts'
import { fail } from './errors.ts'
import { validateInitData } from './telegram.ts'
import { issueToken, verifyToken } from './token.ts'
import { VERSION } from './version.ts'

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
}

export const DEFAULT_ORIGINS = ['https://walenting.github.io', 'http://localhost:5173', 'http://127.0.0.1:5173']
export const DEFAULT_AUTH_MAX_AGE_SECONDS = 24 * 60 * 60

export interface AppOptions {
  /** Часы, unix-миллисекунды. В тестах подменяются. */
  now?: () => number
  /** Как получить хранилище из окружения. По умолчанию — SQL поверх env.DB. */
  storage?: (env: Bindings) => Storage
}

export function createApp(opts: AppOptions = {}) {
  const nowMs = opts.now ?? Date.now
  const nowSec = () => Math.floor(nowMs() / 1000)
  const getStorage = opts.storage ?? ((env: Bindings) => sqlStorage(env.DB))

  const app = new Hono<{ Bindings: Bindings }>().basePath('/v1')

  app.use('*', (c, next) => {
    const allowed = c.env.ALLOWED_ORIGINS
      ? c.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
      : DEFAULT_ORIGINS
    return cors({
      origin: (origin) => (allowed.includes(origin) ? origin : null),
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Authorization', 'Content-Type'],
      maxAge: 86400,
    })(c, next)
  })

  app.get('/health', (c) => c.json({ ok: true, version: VERSION }))

  app.post('/auth/telegram', async (c) => {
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

  app.get('/me', async (c) => {
    if (!c.env.JWT_SECRET) return fail(c, 500, 'misconfigured', 'Server secrets are not configured')
    const header = c.req.header('Authorization') ?? ''
    const m = /^Bearer\s+(\S+)$/i.exec(header)
    if (!m?.[1]) return fail(c, 401, 'unauthorized', 'Missing Bearer token')

    const t = await verifyToken(m[1], c.env.JWT_SECRET, nowSec())
    if (!t.ok) {
      return t.reason === 'expired'
        ? fail(c, 401, 'token_expired', 'Session token expired, sign in again')
        : fail(c, 401, 'unauthorized', 'Invalid session token')
    }
    const user = await getStorage(c.env).users.findById(t.userId)
    if (!user) return fail(c, 401, 'unauthorized', 'User not found, sign in again')
    return c.json({ user })
  })

  app.notFound((c) => fail(c, 404, 'not_found', `No route ${c.req.method} ${c.req.path}`))
  app.onError((err, c) => {
    console.error(err)
    return fail(c, 500, 'internal', 'Internal server error')
  })

  return app
}

export type App = ReturnType<typeof createApp>
