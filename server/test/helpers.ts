import { createApp, type Bindings } from '../src/app.ts'
import { signInitData, type TelegramUser } from '../src/telegram.ts'
import { applyMigrations, openSqlite, type SqliteDb } from '../src/sqlite.ts'

// Тестовые секреты — не настоящие.
export const BOT_TOKEN = '123456789:TEST-bot-token-not-real'
export const JWT_SECRET = 'test-jwt-secret-not-real'

/** 2026-12-10T12:00:00Z */
export const T0 = Date.UTC(2026, 11, 10, 12, 0, 0)
export const sec = (ms: number) => Math.floor(ms / 1000)

export const alice: TelegramUser = {
  id: 111222333,
  first_name: 'Alice',
  last_name: 'Doe',
  username: 'alice',
  language_code: 'ru',
  is_premium: true,
  photo_url: 'https://t.me/i/userpic/320/alice.svg',
  allows_write_to_pm: true,
}

/** initData так, как её собирает Telegram: query-строка, подпись ботом. */
export async function makeInitData(
  opts: { user?: object | null; authDate?: number; botToken?: string; extra?: Record<string, string> } = {},
): Promise<string> {
  const params = new URLSearchParams()
  params.set('query_id', 'AAHdF6IQAAAAAN0XohDhrOrc')
  if (opts.user !== null) params.set('user', JSON.stringify(opts.user ?? alice))
  params.set('auth_date', String(opts.authDate ?? sec(T0)))
  params.set('signature', 'not-checked-by-hmac-but-part-of-data-check-string')
  for (const [k, v] of Object.entries(opts.extra ?? {})) params.set(k, v)
  params.set('hash', await signInitData(params, opts.botToken ?? BOT_TOKEN))
  return params.toString()
}

export interface Harness {
  db: SqliteDb
  env: Bindings
  clock: { now: number }
  request: (path: string, init?: RequestInit) => Promise<Response>
  login: (initData?: string) => Promise<{ token: string; expiresAt: string; user: Record<string, unknown> }>
}

export function harness(envOverrides: Partial<Bindings> = {}): Harness {
  const db = openSqlite()
  applyMigrations(db)
  const clock = { now: T0 }
  const app = createApp({ now: () => clock.now })
  const env: Bindings = { DB: db, BOT_TOKEN, JWT_SECRET, ...envOverrides }
  const request = (path: string, init?: RequestInit) => Promise.resolve(app.request(path, init, env))
  const login = async (initData?: string) => {
    const res = await request('/v1/auth/telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData: initData ?? (await makeInitData({ authDate: sec(clock.now) })) }),
    })
    if (res.status !== 200) throw new Error(`login failed: ${res.status} ${await res.text()}`)
    return res.json()
  }
  return { db, env, clock, request, login }
}

export const postAuth = (h: Harness, body: unknown) =>
  h.request('/v1/auth/telegram', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
