import { describe, expect, it } from 'vitest'
import { sign } from 'hono/jwt'
import { DEFAULT_AUTH_MAX_AGE_SECONDS } from '../src/app.ts'
import { TOKEN_TTL_SECONDS } from '../src/token.ts'
import { SCHEMA_VERSION } from '../src/schema.ts'
import { JWT_SECRET, T0, alice, harness, makeInitData, postAuth, sec } from './helpers.ts'

const DAY = 24 * 60 * 60 * 1000

const expectError = async (res: Response, status: number, code: string) => {
  expect(res.status).toBe(status)
  const body = (await res.json()) as { error: { code: string; message: string } }
  expect(body.error.code).toBe(code)
  expect(typeof body.error.message).toBe('string')
}

describe('GET /v1/health', () => {
  it('отвечает ok и версией', async () => {
    const res = await harness().request('/v1/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, version: '0.2.0', schema: SCHEMA_VERSION })
  })
})

describe('POST /v1/auth/telegram', () => {
  it('валидная initData → токен на 30 дней и профиль', async () => {
    const h = harness()
    const res = await postAuth(h, { initData: await makeInitData() })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { token: string; expiresAt: string; user: unknown }
    expect(body.token.split('.')).toHaveLength(3)
    expect(body.expiresAt).toBe(new Date(T0 + 30 * DAY).toISOString())
    expect(body.user).toEqual({
      id: alice.id,
      firstName: 'Alice',
      lastName: 'Doe',
      username: 'alice',
      languageCode: 'ru',
      isPremium: true,
      photoUrl: alice.photo_url,
      allowsWriteToPm: true,
      createdAt: new Date(T0).toISOString(),
      lastSeenAt: new Date(T0).toISOString(),
    })
  })

  it('подделанный hash → 401 invalid_init_data, пользователь не создаётся', async () => {
    const h = harness()
    const p = new URLSearchParams(await makeInitData())
    p.set('hash', '0'.repeat(64))
    await expectError(await postAuth(h, { initData: p.toString() }), 401, 'invalid_init_data')
    expect(await h.db.prepare('SELECT COUNT(*) AS n FROM users').first()).toEqual(expect.objectContaining({ n: 0 }))
  })

  it('просроченный auth_date → 401 init_data_expired', async () => {
    const h = harness()
    const initData = await makeInitData({ authDate: sec(T0) - DEFAULT_AUTH_MAX_AGE_SECONDS - 1 })
    await expectError(await postAuth(h, { initData }), 401, 'init_data_expired')
  })

  it('TTL initData берётся из AUTH_MAX_AGE_SECONDS', async () => {
    const h = harness({ AUTH_MAX_AGE_SECONDS: '300' })
    await expectError(await postAuth(h, { initData: await makeInitData({ authDate: sec(T0) - 301 }) }), 401, 'init_data_expired')
    expect((await postAuth(h, { initData: await makeInitData({ authDate: sec(T0) - 299 }) })).status).toBe(200)
  })

  it('нет user → 400 user_missing', async () => {
    await expectError(await postAuth(harness(), { initData: await makeInitData({ user: null }) }), 400, 'user_missing')
  })

  it('кривое тело → 400 bad_request', async () => {
    const h = harness()
    await expectError(await postAuth(h, 'not json'), 400, 'bad_request')
    await expectError(await postAuth(h, {}), 400, 'bad_request')
    await expectError(await postAuth(h, { initData: 42 }), 400, 'bad_request')
  })

  it('без секретов на сервере → 500 misconfigured', async () => {
    await expectError(await postAuth(harness({ BOT_TOKEN: '' }), { initData: await makeInitData() }), 500, 'misconfigured')
  })

  it('повторный вход обновляет данные пользователя, created_at сохраняется', async () => {
    const h = harness()
    await h.login()
    h.clock.now = T0 + 3 * DAY
    const changed = { id: alice.id, first_name: 'Alicia', username: 'alicia', language_code: 'uk' }
    const second = await h.login(await makeInitData({ user: changed, authDate: sec(h.clock.now) }))
    expect(second.user).toEqual({
      id: alice.id,
      firstName: 'Alicia',
      lastName: null,
      username: 'alicia',
      languageCode: 'uk',
      isPremium: false,
      photoUrl: null,
      allowsWriteToPm: false,
      createdAt: new Date(T0).toISOString(),
      lastSeenAt: new Date(T0 + 3 * DAY).toISOString(),
    })
    expect(await h.db.prepare('SELECT COUNT(*) AS n FROM users').first()).toEqual(expect.objectContaining({ n: 1 }))
  })
})

describe('GET /v1/me', () => {
  const me = (h: ReturnType<typeof harness>, token?: string) =>
    h.request('/v1/me', token === undefined ? {} : { headers: { Authorization: `Bearer ${token}` } })

  it('с токеном → профиль', async () => {
    const h = harness()
    const { token, user } = await h.login()
    const res = await me(h, token)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ user })
  })

  it('без токена → 401 unauthorized', async () => {
    await expectError(await me(harness()), 401, 'unauthorized')
  })

  it('мусор вместо токена или чужая подпись → 401 unauthorized', async () => {
    const h = harness()
    await h.login()
    await expectError(await me(h, 'abc.def.ghi'), 401, 'unauthorized')
    const now = sec(T0)
    const forged = await sign({ sub: String(alice.id), iat: now, exp: now + 3600, iss: 'deberts-notes' }, 'other-secret', 'HS256')
    await expectError(await me(h, forged), 401, 'unauthorized')
  })

  it('протухший токен (через 30 дней) → 401 token_expired', async () => {
    const h = harness()
    const { token } = await h.login()
    h.clock.now = T0 + TOKEN_TTL_SECONDS * 1000 - 1000
    expect((await me(h, token)).status).toBe(200)
    h.clock.now = T0 + TOKEN_TTL_SECONDS * 1000
    await expectError(await me(h, token), 401, 'token_expired')
  })

  it('токен на несуществующего пользователя → 401 unauthorized', async () => {
    const h = harness()
    const now = sec(T0)
    const token = await sign({ sub: '42', iat: now, exp: now + 3600, iss: 'deberts-notes' }, JWT_SECRET, 'HS256')
    await expectError(await me(h, token), 401, 'unauthorized')
  })
})

describe('CORS и ошибки', () => {
  it('разрешённые Origin получают CORS-заголовки, чужие — нет', async () => {
    const h = harness()
    for (const origin of ['https://walenting.github.io', 'http://localhost:5173']) {
      const res = await h.request('/v1/me', {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' },
      })
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(origin)
      expect(res.headers.get('Access-Control-Allow-Headers')?.toLowerCase()).toContain('authorization')
    }
    const evil = await h.request('/v1/health', { headers: { Origin: 'https://evil.example' } })
    expect(evil.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })

  it('ALLOWED_ORIGINS переопределяет список', async () => {
    const h = harness({ ALLOWED_ORIGINS: 'https://example.org' })
    const res = await h.request('/v1/health', { headers: { Origin: 'https://example.org' } })
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://example.org')
  })

  it('неизвестный путь → 404 в едином формате', async () => {
    await expectError(await harness().request('/v1/nope'), 404, 'not_found')
  })
})
