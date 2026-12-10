import { describe, expect, it } from 'vitest'
import { dataCheckString, signInitData, validateInitData } from '../src/telegram.ts'
import { BOT_TOKEN, T0, alice, makeInitData, sec } from './helpers.ts'

const opts = { maxAgeSeconds: 86400, now: sec(T0) }

describe('validateInitData', () => {
  it('принимает initData, подписанную токеном бота', async () => {
    const r = await validateInitData(await makeInitData(), BOT_TOKEN, opts)
    expect(r).toEqual({ ok: true, user: alice, authDate: sec(T0) })
  })

  it('data_check_string: все поля, кроме hash, по алфавиту через \\n', () => {
    const p = new URLSearchParams('user=%7B%7D&auth_date=1&hash=abc&query_id=q')
    expect(dataCheckString(p)).toBe('auth_date=1\nquery_id=q\nuser={}')
  })

  it('известный пример: подпись совпадает с эталонной реализацией (HMAC через node:crypto)', async () => {
    const { createHmac } = await import('node:crypto')
    const p = new URLSearchParams(await makeInitData())
    const secret = createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest()
    const expected = createHmac('sha256', secret).update(dataCheckString(p)).digest('hex')
    expect(await signInitData(p, BOT_TOKEN)).toBe(expected)
    expect(p.get('hash')).toBe(expected)
  })

  it('подделанный hash → bad_hash', async () => {
    const p = new URLSearchParams(await makeInitData())
    const h = p.get('hash')!
    p.set('hash', (h[0] === 'a' ? 'b' : 'a') + h.slice(1))
    expect(await validateInitData(p.toString(), BOT_TOKEN, opts)).toEqual({ ok: false, reason: 'bad_hash' })
  })

  it('изменённые данные при старом hash → bad_hash', async () => {
    const p = new URLSearchParams(await makeInitData())
    p.set('user', JSON.stringify({ ...alice, id: 1 }))
    expect(await validateInitData(p.toString(), BOT_TOKEN, opts)).toEqual({ ok: false, reason: 'bad_hash' })
  })

  it('подпись другим ботом → bad_hash', async () => {
    const initData = await makeInitData({ botToken: '999:other-bot' })
    expect(await validateInitData(initData, BOT_TOKEN, opts)).toEqual({ ok: false, reason: 'bad_hash' })
  })

  it('без hash или auth_date → malformed', async () => {
    const p = new URLSearchParams(await makeInitData())
    p.delete('hash')
    expect(await validateInitData(p.toString(), BOT_TOKEN, opts)).toEqual({ ok: false, reason: 'malformed' })
    expect(await validateInitData('garbage', BOT_TOKEN, opts)).toEqual({ ok: false, reason: 'malformed' })
  })

  it('auth_date старше TTL → expired; ровно на границе — ещё годна', async () => {
    const old = await makeInitData({ authDate: sec(T0) - 86401 })
    expect(await validateInitData(old, BOT_TOKEN, opts)).toEqual({ ok: false, reason: 'expired' })
    const edge = await makeInitData({ authDate: sec(T0) - 86400 })
    expect((await validateInitData(edge, BOT_TOKEN, opts)).ok).toBe(true)
  })

  it('TTL настраивается', async () => {
    const initData = await makeInitData({ authDate: sec(T0) - 120 })
    expect(await validateInitData(initData, BOT_TOKEN, { ...opts, maxAgeSeconds: 60 })).toEqual({ ok: false, reason: 'expired' })
  })

  it('auth_date из будущего больше чем на минуту → expired', async () => {
    const initData = await makeInitData({ authDate: sec(T0) + 3600 })
    expect(await validateInitData(initData, BOT_TOKEN, opts)).toEqual({ ok: false, reason: 'expired' })
  })

  it('нет user или user без id/first_name → no_user', async () => {
    for (const user of [null, { first_name: 'X' }, { id: 'abc', first_name: 'X' }, { id: 5 }]) {
      const initData = await makeInitData({ user })
      expect(await validateInitData(initData, BOT_TOKEN, opts)).toEqual({ ok: false, reason: 'no_user' })
    }
  })

  it('необязательные поля user могут отсутствовать', async () => {
    const r = await validateInitData(await makeInitData({ user: { id: 7, first_name: 'Bob' } }), BOT_TOKEN, opts)
    expect(r).toEqual({
      ok: true,
      authDate: sec(T0),
      user: { id: 7, first_name: 'Bob', is_premium: false, allows_write_to_pm: false },
    })
  })
})
