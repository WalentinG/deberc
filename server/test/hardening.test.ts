// Этап 5: права на удаление, ограничение частоты, чистка приглашений, журнал запросов, версия схемы.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, redactPath } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { clientIp, createRateLimiter, RATE_RULES } from '../src/ratelimit.ts'
import { SCHEMA_VERSION } from '../src/schema.ts'
import { start } from '../src/server.ts'
import { applyMigrations, openSqlite } from '../src/sqlite.ts'
import { sqlStorage } from '../src/storage.ts'
import type { Change } from '../src/sync.ts'
import { BOT_TOKEN, JWT_SECRET, T0, alice, harness, makeInitData, sec, type Harness } from './helpers.ts'

const bob = { id: 444555666, first_name: 'Bob' }
const carol = { id: 777888999, first_name: 'Carol' }
const DAY = 24 * 60 * 60 * 1000

interface SyncBody {
  changes: Change[]
  cursor: string
  rejected: { type: string; id: string; code: string }[]
}

async function user(h: Harness, u: object = alice) {
  const { token } = await h.login(await makeInitData({ user: u, authDate: sec(h.clock.now) }))
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await h.request(`/v1${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const json = (await res.json()) as Record<string, unknown> & { error?: { code: string } }
    return { status: res.status, json, code: json.error?.code, retryAfter: res.headers.get('Retry-After') }
  }
  const p = {
    cursor: '0',
    call,
    async sync(changes: unknown[] = []): Promise<SyncBody> {
      const r = await call('POST', '/sync', { cursor: p.cursor, changes })
      expect(r.status).toBe(200)
      const b = r.json as unknown as SyncBody
      p.cursor = b.cursor
      return b
    },
    async join(code: string) {
      const r = await call('POST', `/invites/${code}/accept`)
      expect(r.status).toBe(200)
    },
    async invite(entity: string, id: string, role: string) {
      const r = await call('POST', '/invites', { entity, id, role })
      expect(r.status).toBe(201)
      return r.json.code as string
    },
  }
  return p
}

const T = 1_765_368_000_000
const match = (id: string, updatedAt = T, patch: Record<string, unknown> = {}): Change => ({
  type: 'match',
  id,
  updatedAt,
  data: { createdAt: T, teams: { A: { name: 'Мы', players: ['', ''] }, B: { name: 'Вы', players: ['', ''] } }, rules: { target: 1001 }, firstDealer: 'A', finishedAt: null, ...patch },
})
const hand = (matchId: string, id: string, updatedAt = T): Change => ({
  type: 'hand',
  id,
  matchId,
  updatedAt,
  data: { createdAt: updatedAt, input: { playing: 'A', cardsA: 100 } },
})
const del = (c: Pick<Change, 'type' | 'id' | 'matchId'>, updatedAt: number): Change => ({ ...c, updatedAt, deleted: true })

describe('удаление: партию и группу целиком удаляет только владелец', () => {
  it('редактор пишет и удаляет сдачи, но удаление партии отклоняется (forbidden); зритель — тоже; владелец удаляет', async () => {
    const h = harness()
    const a = await user(h)
    await a.sync([match('m1'), hand('m1', 'h1')])
    const b = await user(h, bob)
    await b.join(await a.invite('match', 'm1', 'editor'))
    const c = await user(h, carol)
    await c.join(await a.invite('match', 'm1', 'viewer'))

    const byEditor = await b.sync([hand('m1', 'h2', T + 1), del({ type: 'hand', id: 'h1', matchId: 'm1' }, T + 2), del({ type: 'match', id: 'm1' }, T + 3)])
    expect(byEditor.rejected).toEqual([{ type: 'match', id: 'm1', code: 'forbidden' }])
    expect((await c.sync([del({ type: 'match', id: 'm1' }, T + 4)])).rejected).toEqual([{ type: 'match', id: 'm1', code: 'forbidden' }])

    // Партия жива у владельца: правка редактора (сдачи) применилась, удаление — нет.
    const seen = await a.sync()
    const seenIds = seen.changes.map((x) => `${x.type}:${x.id}${x.deleted ? ':deleted' : ''}`)
    expect(seenIds).toContain('hand:h2')
    expect(seenIds).toContain('hand:h1:deleted')
    expect(seenIds).not.toContain('match:m1:deleted')

    // Редактор по-прежнему может править саму партию (например, закончить её).
    expect((await b.sync([match('m1', T + 5, { finishedAt: T + 5 })])).rejected).toEqual([])

    expect((await a.sync([del({ type: 'match', id: 'm1' }, T + 6)])).rejected).toEqual([])
    expect((await b.sync()).changes.find((x) => x.type === 'match')?.deleted).toBe(true)
  })

  it('серия: редактор группы не удаляет ни серию, ни её партии; владелец серии удаляет партию, записанную редактором', async () => {
    const h = harness()
    const a = await user(h)
    await a.sync([match('m1', T, { seriesId: 'S1' })])
    const b = await user(h, bob)
    await b.join(await a.invite('series', 'S1', 'editor'))

    expect((await b.sync([match('m2', T + 1, { seriesId: 'S1' })])).rejected).toEqual([]) // реванш в чужой серии — можно
    const r = await b.sync([del({ type: 'group', id: 'S1' }, T + 2), del({ type: 'match', id: 'm1' }, T + 3)])
    expect(r.rejected).toEqual([
      { type: 'group', id: 'S1', code: 'forbidden' },
      { type: 'match', id: 'm1', code: 'forbidden' },
    ])
    // m2 создал редактор — он её владелец и может удалить; владелец серии — тоже может.
    expect((await a.sync([del({ type: 'match', id: 'm2' }, T + 4), del({ type: 'group', id: 'S1' }, T + 5)])).rejected).toEqual([])
  })
})

describe('ограничение частоты (429)', () => {
  const json = { 'Content-Type': 'application/json' }

  it('вход: не больше 20 в минуту с одного IP; другой IP не затронут; через минуту снова можно', async () => {
    const h = harness()
    const initData = await makeInitData({ authDate: sec(h.clock.now) })
    const login = (ip: string) =>
      h.request('/v1/auth/telegram', { method: 'POST', headers: { ...json, 'X-Forwarded-For': ip }, body: JSON.stringify({ initData }) })
    for (let i = 0; i < RATE_RULES.auth.limit; i++) expect((await login('1.1.1.1')).status).toBe(200)
    const blocked = await login('1.1.1.1')
    expect(blocked.status).toBe(429)
    expect(blocked.headers.get('Retry-After')).toBe('60')
    expect(await blocked.json()).toEqual({ error: { code: 'rate_limited', message: expect.any(String) } })
    expect((await login('2.2.2.2')).status).toBe(200)
    h.clock.now += 60_000
    expect((await login('1.1.1.1')).status).toBe(200)
  })

  it('синхронизация: по пользователю (120 в минуту); соседу лимит не мешает', async () => {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    for (let i = 0; i < RATE_RULES.sync.limit; i++) await a.sync()
    const r = await a.call('POST', '/sync', { cursor: '0', changes: [] })
    expect(r).toMatchObject({ status: 429, code: 'rate_limited' })
    expect(Number(r.retryAfter)).toBeGreaterThan(0)
    await b.sync()
    h.clock.now += 61_000
    await a.sync()
  })

  it('приглашения: создание, превью и принятие — общий лимит на пользователя (30 в минуту)', async () => {
    const h = harness()
    const a = await user(h)
    await a.sync([match('m1')])
    const code = await a.invite('match', 'm1', 'viewer')
    for (let i = 1; i < RATE_RULES.invites.limit; i++) expect((await a.call('GET', `/invites/${code}`)).status).toBe(200)
    expect(await a.call('GET', `/invites/${code}`)).toMatchObject({ status: 429, code: 'rate_limited' })
    expect(await a.call('POST', '/invites', { entity: 'match', id: 'm1', role: 'viewer' })).toMatchObject({ status: 429 })
    // Остальные маршруты общего доступа лимитом приглашений не затронуты.
    expect((await a.call('GET', '/shared')).status).toBe(200)
  })

  it('rateLimiter: false — без ограничений', async () => {
    const db = openSqlite()
    applyMigrations(db)
    const app = createApp({ now: () => T0, rateLimiter: false })
    const env = { DB: db, BOT_TOKEN, JWT_SECRET }
    const initData = await makeInitData({ authDate: sec(T0) })
    for (let i = 0; i < RATE_RULES.auth.limit + 5; i++) {
      const res = await app.request('/v1/auth/telegram', { method: 'POST', headers: json, body: JSON.stringify({ initData }) }, env)
      expect(res.status).toBe(200)
    }
  })

  it('окна считаются по ключу и чистятся', () => {
    const rl = createRateLimiter({ auth: { limit: 2, windowMs: 1000 }, sync: { limit: 1, windowMs: 1000 }, invites: { limit: 1, windowMs: 1000 } })
    expect(rl.hit('auth', 'x', 0)).toEqual({ ok: true })
    expect(rl.hit('auth', 'x', 10)).toEqual({ ok: true })
    expect(rl.hit('auth', 'x', 500)).toEqual({ ok: false, retryAfterSec: 1 })
    expect(rl.hit('sync', 'x', 500)).toEqual({ ok: true }) // другая корзина — свой счёт
    expect(rl.hit('auth', 'x', 1000)).toEqual({ ok: true })
  })

  it('IP: последний адрес X-Forwarded-For (его поставил наш прокси), затем CF-Connecting-IP', () => {
    const hdr = (h: Record<string, string>) => (n: string) => h[n]
    expect(clientIp(hdr({ 'X-Forwarded-For': '6.6.6.6, 1.2.3.4' }))).toBe('1.2.3.4')
    expect(clientIp(hdr({ 'CF-Connecting-IP': '5.5.5.5' }))).toBe('5.5.5.5')
    expect(clientIp(hdr({}))).toBe('unknown')
  })
})

describe('чистка приглашений', () => {
  it('стирает просроченные и отозванные больше 30 дней назад; свежие просроченные ещё отвечают invite_expired', async () => {
    const h = harness()
    const a = await user(h)
    await a.sync([match('m1')])
    const old = await a.invite('match', 'm1', 'viewer')
    const revoked = await a.invite('match', 'm1', 'viewer')
    expect((await a.call('DELETE', `/invites/${revoked}`)).status).toBe(200)

    h.clock.now += 20 * DAY
    const recent = await a.invite('match', 'm1', 'editor')
    const sharing = sqlStorage(h.db).sharing
    expect(await sharing.purgeInvites(h.clock.now)).toBe(0)

    h.clock.now += 20 * DAY // old истекло 33 дня назад, revoked отозвано 40 дней назад, recent истекло 13 дней назад
    expect(await sharing.purgeInvites(h.clock.now)).toBe(2)
    const left = await h.db.prepare('SELECT code FROM invites').all<{ code: string }>()
    expect(left.results.map((r) => r.code)).toEqual([recent])
    const b = await user(h, bob)
    expect(await b.call('GET', `/invites/${recent}`)).toMatchObject({ status: 410, code: 'invite_expired' })
    expect(await b.call('GET', `/invites/${old}`)).toMatchObject({ status: 404, code: 'invite_not_found' })
  })

  it('сервер чистит приглашения при старте', async () => {
    const base = mkdtempSync(join(tmpdir(), 'dn-purge-'))
    try {
      const config = loadConfig({ BOT_TOKEN, DB_PATH: 'data/deberts.sqlite' }, base)
      config.port = 0
      const first = await start(config, { now: () => T0, log: () => {}, requestLog: () => {} })
      const url = `http://127.0.0.1:${first.port}`
      const auth = await fetch(`${url}/v1/auth/telegram`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initData: await makeInitData() }),
      })
      const { token } = (await auth.json()) as { token: string }
      const call = (path: string, body: unknown) =>
        fetch(`${url}/v1${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) })
      await call('/sync', { cursor: '0', changes: [match('m1')] })
      expect((await call('/invites', { entity: 'match', id: 'm1', role: 'viewer' })).status).toBe(201)
      await first.close()

      const logs: string[] = []
      const second = await start(config, { now: () => T0 + 60 * DAY, log: (m) => logs.push(m), requestLog: () => {} })
      await new Promise((r) => setTimeout(r, 20))
      await second.close()
      expect(logs).toContain('Purged 1 expired invite(s)')
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })
})

describe('журнал запросов', () => {
  it('одна строка на запрос: время, метод, путь без кодов и id, статус; без IP, токенов и имён; /health не пишется', async () => {
    const db = openSqlite()
    applyMigrations(db)
    const lines: string[] = []
    const app = createApp({ now: () => T0, log: (l) => lines.push(l) })
    const env = { DB: db, BOT_TOKEN, JWT_SECRET }
    const auth = await app.request(
      '/v1/auth/telegram',
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '9.8.7.6' }, body: JSON.stringify({ initData: await makeInitData() }) },
      env,
    )
    const { token } = (await auth.json()) as { token: string }
    await app.request('/v1/health', {}, env)
    await app.request('/v1/invites/AbCdEfGh1234', { headers: { Authorization: `Bearer ${token}` } }, env)
    await app.request(`/v1/members/match/m-secret/${alice.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }, env)

    expect(lines).toHaveLength(3)
    expect(lines[0]).toMatch(/^2026-12-10T12:00:00\.000Z POST \/v1\/auth\/telegram 200 \d+ms$/)
    expect(lines[1]).toMatch(/ GET \/v1\/invites\/:code 404 /)
    expect(lines[2]).toMatch(/ DELETE \/v1\/members\/match\/:id\/:userId 404 /)
    const all = lines.join('\n')
    for (const secret of ['9.8.7.6', token, 'AbCdEfGh1234', 'm-secret', String(alice.id), 'Alice']) expect(all).not.toContain(secret)
  })

  it('redactPath', () => {
    expect(redactPath('/v1/invites/abc/accept?x=1')).toBe('/v1/invites/:code/accept')
    expect(redactPath('/v1/access/series/S1')).toBe('/v1/access/series/:id')
    expect(redactPath('/v1/sync')).toBe('/v1/sync')
  })
})

describe('GET /v1/health — версия схемы', () => {
  it('schema = номер последней миграции, совпадает с SCHEMA_VERSION и файлами migrations/', async () => {
    const files = readdirSync(new URL('../migrations', import.meta.url)).filter((f) => f.endsWith('.sql')).sort()
    expect(Number(/^(\d+)_/.exec(files.at(-1)!)![1])).toBe(SCHEMA_VERSION)
    const res = await harness().request('/v1/health')
    expect(await res.json()).toMatchObject({ ok: true, schema: SCHEMA_VERSION })
  })

  it('без журнала миграций — schema: null', async () => {
    const h = harness()
    h.db.exec('DROP TABLE schema_migrations')
    expect(await (await h.request('/v1/health')).json()).toMatchObject({ ok: true, schema: null })
  })
})

