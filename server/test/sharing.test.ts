import { describe, expect, it } from 'vitest'
import type { Change } from '../src/sync.ts'
import { CODE_RE, INVITE_TTL_MS, newCode } from '../src/sharing.ts'
import { alice, harness, makeInitData, sec, type Harness } from './helpers.ts'

// Общий доступ: приглашения, роли, участники, «С кем играл», общие партии и «переотдача» записей новому участнику.

const bob = { id: 444555666, first_name: 'Bob', username: 'bob', photo_url: 'https://t.me/i/userpic/320/bob.svg' }
const carol = { id: 777888999, first_name: 'Carol' }

interface SyncBody {
  changes: Change[]
  cursor: string
  rejected: { type: string; id: string; code: string }[]
}

/** Пользователь: свой токен, свой курсор синхронизации и запросы к API от его имени. */
async function user(h: Harness, u: object = alice) {
  const { token } = await h.login(await makeInitData({ user: u, authDate: sec(h.clock.now) }))
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await h.request(`/v1${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const json = (await res.json()) as Record<string, unknown> & { error?: { code: string } }
    return { status: res.status, json, code: json.error?.code }
  }
  const p = {
    cursor: '0',
    call,
    async sync(changes: unknown[] = []): Promise<SyncBody> {
      const r = await call('POST', '/sync', { cursor: p.cursor, changes })
      expect(r.status).toBe(200)
      const body = r.json as unknown as SyncBody
      p.cursor = body.cursor
      return body
    },
    async invite(entity: string, id: string, role: string) {
      return call('POST', '/invites', { entity, id, role })
    },
    async accept(code: string) {
      return call('POST', `/invites/${code}/accept`)
    },
  }
  return p
}

const T = 1_765_368_000_000
const teams = (a = 'Вв', b = 'Жж', ids?: { A?: (number | null)[]; B?: (number | null)[] }) => ({
  A: { name: a, players: ['', ''], ...(ids?.A ? { userIds: ids.A } : {}) },
  B: { name: b, players: ['', ''], ...(ids?.B ? { userIds: ids.B } : {}) },
})
const matchData = (patch: Record<string, unknown> = {}) => ({
  createdAt: T,
  teams: teams(),
  rules: { target: 1001 },
  firstDealer: 'A',
  finishedAt: null,
  ...patch,
})
const match = (id: string, patch: Record<string, unknown> = {}, updatedAt = T): Change => ({ type: 'match', id, updatedAt, data: matchData(patch) })
const hand = (matchId: string, id: string, cardsA: number, updatedAt = T): Change => ({
  type: 'hand',
  id,
  matchId,
  updatedAt,
  data: { createdAt: updatedAt, input: { playing: 'A', cardsA } },
})
const rr = (id: string, players = ['Аня', 'Боря', 'Вера', 'Гена'], extra: Record<string, unknown> = {}) => ({
  roundRobin: { id, players, seats: { A: [0, 1], B: [2, 3] }, ...extra },
})
const ids = (b: SyncBody) => b.changes.map((c) => `${c.type}:${c.id}`)

describe('коды приглашений', () => {
  it('12 знаков [A-Za-z0-9], каждый раз новый', () => {
    const codes = new Set(Array.from({ length: 500 }, newCode))
    expect(codes.size).toBe(500)
    for (const c of codes) expect(c).toMatch(CODE_RE)
  })
})

describe('POST /v1/invites — кто может звать', () => {
  it('владелец зовёт редактора и зрителя; срок — 7 дней; url — из BOT_APP_URL', async () => {
    const h = harness({ BOT_APP_URL: 'https://t.me/klabor_bot/app' })
    const a = await user(h)
    await a.sync([match('m1')])
    const r = await a.invite('match', 'm1', 'editor')
    expect(r.status).toBe(201)
    expect(r.json).toMatchObject({ entity: 'match', id: 'm1', role: 'editor', expiresAt: new Date(h.clock.now + INVITE_TTL_MS).toISOString() })
    expect(r.json.code).toMatch(CODE_RE)
    expect(r.json.url).toBe(`https://t.me/klabor_bot/app?startapp=${r.json.code}`)
    expect((await a.invite('match', 'm1', 'viewer')).status).toBe(201)
  })

  it('без BOT_APP_URL — url: null', async () => {
    const h = harness()
    const a = await user(h)
    await a.sync([match('m1')])
    expect((await a.invite('match', 'm1', 'viewer')).json.url).toBeNull()
  })

  it('редактор зовёт только зрителей; зритель — никого; чужая или несуществующая партия — 404; кривое тело — 400', async () => {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    const c = await user(h, carol)
    await a.sync([match('m1')])
    await b.accept((await a.invite('match', 'm1', 'editor')).json.code as string)
    await c.accept((await a.invite('match', 'm1', 'viewer')).json.code as string)

    expect((await b.invite('match', 'm1', 'viewer')).status).toBe(201)
    expect(await b.invite('match', 'm1', 'editor')).toMatchObject({ status: 403, code: 'forbidden' })
    expect(await c.invite('match', 'm1', 'viewer')).toMatchObject({ status: 403, code: 'forbidden' })
    const stranger = await user(h, { id: 1, first_name: 'X' })
    expect(await stranger.invite('match', 'm1', 'viewer')).toMatchObject({ status: 404, code: 'not_found' })
    expect(await a.invite('match', 'nope', 'viewer')).toMatchObject({ status: 404, code: 'not_found' })
    expect(await a.invite('series', 'm1', 'viewer')).toMatchObject({ status: 404, code: 'not_found' })
    expect(await a.invite('match', 'm1', 'owner')).toMatchObject({ status: 400, code: 'bad_request' })
  })

  it('без токена — 401', async () => {
    const h = harness()
    const res = await h.request('/v1/invites', { method: 'POST', body: '{}' })
    expect(res.status).toBe(401)
  })
})

describe('приглашение: превью, принятие, срок, отзыв', () => {
  it('превью: что за партия, кто позвал, роль; ещё не участник', async () => {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    await a.sync([match('m1')])
    const code = (await a.invite('match', 'm1', 'viewer')).json.code as string
    const p = await b.call('GET', `/invites/${code}`)
    expect(p.status).toBe(200)
    expect(p.json).toMatchObject({
      entity: 'match',
      id: 'm1',
      role: 'viewer',
      teams: ['Вв', 'Жж'],
      myRole: null,
      invitedBy: { id: alice.id, firstName: 'Alice', username: 'alice', photoUrl: alice.photo_url },
    })
  })

  it('превью круговой — имена игроков; серии — пары', async () => {
    const h = harness()
    const a = await user(h)
    await a.sync([match('r1', rr('RR')), match('s1', { seriesId: 'S', teams: teams('Мы', 'Вы') })])
    const b = await user(h, bob)
    const pr = await b.call('GET', `/invites/${(await a.invite('roundRobin', 'RR', 'viewer')).json.code}`)
    expect(pr.json).toMatchObject({ entity: 'roundRobin', id: 'RR', players: ['Аня', 'Боря', 'Вера', 'Гена'] })
    const ps = await b.call('GET', `/invites/${(await a.invite('series', 'S', 'editor')).json.code}`)
    expect(ps.json).toMatchObject({ entity: 'series', id: 'S', teams: ['Мы', 'Вы'], role: 'editor' })
  })

  it('принятие отдаёт данные партии и добавляет в участники; повторное — ничего не ломает', async () => {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    await a.sync([match('m1'), hand('m1', 'h1', 100)])
    const code = (await a.invite('match', 'm1', 'editor')).json.code as string
    const r = await b.accept(code)
    expect(r.status).toBe(200)
    expect(r.json).toMatchObject({ entity: 'match', id: 'm1', role: 'editor' })
    expect((r.json.changes as Change[]).map((c) => `${c.type}:${c.id}`)).toEqual(['match:m1', 'hand:h1'])
    expect((await b.accept(code)).json).toMatchObject({ role: 'editor' })
    // Владелец по своей ссылке остаётся владельцем.
    expect((await a.accept(code)).json).toMatchObject({ role: 'owner' })
  })

  it('уже редактор, принял ссылку зрителя — остаётся редактором (роль не понижается)', async () => {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    await a.sync([match('m1')])
    await b.accept((await a.invite('match', 'm1', 'editor')).json.code as string)
    expect((await b.accept((await a.invite('match', 'm1', 'viewer')).json.code as string)).json.role).toBe('editor')
  })

  it('просроченный код — 410 invite_expired; отозванный — 410 invite_revoked; неизвестный — 404', async () => {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    await a.sync([match('m1')])
    const old = (await a.invite('match', 'm1', 'viewer')).json.code as string
    const revoked = (await a.invite('match', 'm1', 'viewer')).json.code as string
    expect((await a.call('DELETE', `/invites/${revoked}`)).status).toBe(200)
    expect(await b.call('GET', `/invites/${revoked}`)).toMatchObject({ status: 410, code: 'invite_revoked' })
    expect(await b.accept(revoked)).toMatchObject({ status: 410, code: 'invite_revoked' })

    h.clock.now += INVITE_TTL_MS + 1000
    const b2 = await user(h, bob)
    expect(await b2.call('GET', `/invites/${old}`)).toMatchObject({ status: 410, code: 'invite_expired' })
    expect(await b2.accept(old)).toMatchObject({ status: 410, code: 'invite_expired' })
    expect(await b2.accept('AAAAAAAAAAAA')).toMatchObject({ status: 404, code: 'invite_not_found' })
    expect(await b2.accept('bad')).toMatchObject({ status: 404, code: 'invite_not_found' })
    // Не участник — ничего не читает.
    expect((await b2.sync()).changes).toEqual([])
  })

  it('отозвать может владелец или автор приглашения, остальные — 403', async () => {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    const c = await user(h, carol)
    await a.sync([match('m1')])
    await b.accept((await a.invite('match', 'm1', 'editor')).json.code as string)
    await c.accept((await a.invite('match', 'm1', 'editor')).json.code as string)
    const byBob = (await b.invite('match', 'm1', 'viewer')).json.code as string
    expect(await c.call('DELETE', `/invites/${byBob}`)).toMatchObject({ status: 403, code: 'forbidden' })
    expect((await b.call('DELETE', `/invites/${byBob}`)).status).toBe(200)
    const byBob2 = (await b.invite('match', 'm1', 'viewer')).json.code as string
    expect((await a.call('DELETE', `/invites/${byBob2}`)).status).toBe(200)
  })
})

describe('роли в синхронизации', () => {
  it('зритель читает, но не пишет; редактор пишет — сдача доходит до владельца', async () => {
    const h = harness()
    const a = await user(h)
    const viewer = await user(h, bob)
    const editor = await user(h, carol)
    await a.sync([match('m1'), hand('m1', 'h1', 100)])
    await viewer.accept((await a.invite('match', 'm1', 'viewer')).json.code as string)
    await editor.accept((await a.invite('match', 'm1', 'editor')).json.code as string)

    expect(ids(await viewer.sync())).toEqual(['match:m1', 'hand:h1'])
    const denied = await viewer.sync([hand('m1', 'h2', 50, T + 5), match('m1', { finishedAt: T + 5 }, T + 5)])
    expect(denied.rejected.map((r) => `${r.id}:${r.code}`).sort()).toEqual(['h2:forbidden', 'm1:forbidden'])

    await editor.sync()
    const wrote = await editor.sync([hand('m1', 'h3', 70, T + 10)])
    expect(wrote.rejected).toEqual([])
    expect(ids(await a.sync())).toContain('hand:h3')
  })

  it('приглашение в круговую даёт все её партии — и уже сыгранные, и будущие; пишет только редактор', async () => {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    await a.sync([match('r1', rr('RR')), hand('r1', 'h1', 100), match('r2', rr('RR')), hand('r2', 'h2', 90), match('solo')])
    // Курсор Боба уже далеко (у него свои партии) — старые записи круговой должны прийти всё равно.
    await b.sync([match('bobs')])
    expect(Number(b.cursor)).toBeGreaterThan(0)

    const code = (await a.invite('roundRobin', 'RR', 'viewer')).json.code as string
    const acc = await b.accept(code)
    expect((acc.json.changes as Change[]).map((c) => `${c.type}:${c.id}`)).toEqual(['group:RR', 'match:r1', 'match:r2', 'hand:h1', 'hand:h2'])

    const got = await b.sync()
    expect(ids(got).sort()).toEqual(['group:RR', 'hand:h1', 'hand:h2', 'match:r1', 'match:r2'])
    expect(ids(got)).not.toContain('match:solo')

    // Новая партия круговой — тоже видна.
    await a.sync([match('r3', rr('RR', undefined, { seats: { A: [0, 2], B: [1, 3] } }))])
    expect(ids(await b.sync())).toEqual(['match:r3'])
    // Зритель круговой не может писать ни в её партии, ни новые партии в неё.
    const denied = await b.sync([hand('r3', 'x', 10, T + 1), match('r4', rr('RR'), T + 1)])
    expect(denied.rejected.map((r) => `${r.id}:${r.code}`).sort()).toEqual(['r4:forbidden', 'x:forbidden'])
  })

  it('редактор серии добавляет в неё партию — владелец её видит', async () => {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    await a.sync([match('s1', { seriesId: 'S' })])
    await b.accept((await a.invite('series', 'S', 'editor')).json.code as string)
    await b.sync()
    expect((await b.sync([match('s2', { seriesId: 'S' }, T + 1)])).rejected).toEqual([])
    expect(ids(await a.sync())).toContain('match:s2')
  })

  it('ресинк: курсор нового участника прошёл старые записи — после доступа они приходят обычной синхронизацией', async () => {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    await a.sync([match('m1'), hand('m1', 'h1', 100), hand('m1', 'h2', 80)])
    await b.sync([match('bobs'), hand('bobs', 'x', 1)])
    // Курсор Боба теперь больше seq всех записей m1.
    const before = Number(b.cursor)
    const seqs = h.db.getSync(`SELECT MAX(seq) AS s FROM hands WHERE match_id = 'm1'`) as { s: number }
    expect(before).toBeGreaterThan(seqs.s)

    await b.accept((await a.invite('match', 'm1', 'viewer')).json.code as string)
    expect(ids(await b.sync()).sort()).toEqual(['hand:h1', 'hand:h2', 'match:m1'])
    // Владелец получает их повторно — те же данные, применяются без изменений.
    const again = await a.sync()
    expect(ids(again).sort()).toEqual(['hand:h1', 'hand:h2', 'match:m1'])
  })
})

describe('участники: список, смена роли, удаление', () => {
  async function setup() {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    const c = await user(h, carol)
    await a.sync([match('r1', rr('RR')), hand('r1', 'h1', 100)])
    await b.accept((await a.invite('roundRobin', 'RR', 'viewer')).json.code as string)
    await c.accept((await a.invite('roundRobin', 'RR', 'editor')).json.code as string)
    return { h, a, b, c }
  }

  it('GET /v1/access: участники с ролями (владелец первым), приглашения видит владелец; у партии — участники через круговую', async () => {
    const { h, a, b, c } = await setup()
    const acc = await a.call('GET', '/access/roundRobin/RR')
    expect(acc.status).toBe(200)
    expect(acc.json).toMatchObject({ entity: 'roundRobin', id: 'RR', ownerId: alice.id, myRole: 'owner' })
    const members = acc.json.members as { userId: number; role: string; via: string; user: { firstName: string } }[]
    expect(members.map((m) => `${m.user.firstName}:${m.role}:${m.via}`)).toEqual(['Alice:owner:direct', 'Carol:editor:direct', 'Bob:viewer:direct'])
    expect((acc.json.invites as unknown[]).length).toBe(2)

    const forMatch = await b.call('GET', '/access/match/r1')
    expect((forMatch.json.members as { userId: number; via: string }[]).map((m) => m.via)).toEqual(['direct', 'group', 'group'])
    expect(forMatch.json.myRole).toBe('viewer')
    expect(forMatch.json.invites).toEqual([])
    // Редактор видит только свои приглашения.
    expect((await c.call('GET', '/access/roundRobin/RR')).json.invites).toEqual([])
    // Чужому — как будто круговой нет.
    const stranger = await user(h, { id: 5, first_name: 'S' })
    expect(await stranger.call('GET', '/access/roundRobin/RR')).toMatchObject({ status: 404, code: 'not_found' })
  })

  it('владелец меняет роль: зритель → редактор может писать; редактор → зритель уже нет', async () => {
    const { a, b, c } = await setup()
    await b.sync()
    await c.sync()
    expect((await a.call('PUT', `/members/roundRobin/RR/${bob.id}`, { role: 'editor' })).json).toEqual({ userId: bob.id, role: 'editor' })
    expect((await b.sync([hand('r1', 'hb', 10, T + 1)])).rejected).toEqual([])
    await a.call('PUT', `/members/roundRobin/RR/${carol.id}`, { role: 'viewer' })
    expect((await c.sync([hand('r1', 'hc', 10, T + 2)])).rejected.map((r) => r.code)).toEqual(['forbidden'])
    // Не владелец роли не меняет; владельца не меняют; кого нет — 404.
    expect(await b.call('PUT', `/members/roundRobin/RR/${carol.id}`, { role: 'editor' })).toMatchObject({ status: 403 })
    expect(await a.call('PUT', `/members/roundRobin/RR/${alice.id}`, { role: 'viewer' })).toMatchObject({ status: 403 })
    expect(await a.call('PUT', `/members/roundRobin/RR/42`, { role: 'viewer' })).toMatchObject({ status: 404, code: 'member_not_found' })
    expect(await a.call('PUT', `/members/roundRobin/RR/${bob.id}`, { role: 'owner' })).toMatchObject({ status: 400 })
  })

  it('владелец убирает участника — тот больше ничего не получает и не пишет; участник может выйти сам', async () => {
    const { a, b, c } = await setup()
    await b.sync()
    expect((await a.call('DELETE', `/members/roundRobin/RR/${bob.id}`)).status).toBe(200)
    await a.sync([hand('r1', 'h2', 50, T + 3)])
    expect((await b.sync()).changes).toEqual([])
    expect(await b.call('GET', '/access/roundRobin/RR')).toMatchObject({ status: 404 })
    // Редактор не убирает других, но может выйти сам.
    expect(await c.call('DELETE', `/members/roundRobin/RR/${alice.id}`)).toMatchObject({ status: 403 })
    expect((await c.call('DELETE', `/members/roundRobin/RR/${carol.id}`)).status).toBe(200)
    expect(await c.call('GET', '/access/roundRobin/RR')).toMatchObject({ status: 404 })
  })
})

describe('GET /v1/shared и GET /v1/people', () => {
  it('shared: мои общие партии с ролью и участниками; свои партии без участников не попадают', async () => {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    await a.sync([match('r1', rr('RR')), match('alone')])
    await b.accept((await a.invite('roundRobin', 'RR', 'viewer')).json.code as string)

    const sa = await a.call('GET', '/shared')
    expect(sa.json.matches).toEqual([{ id: 'r1', role: 'owner', ownerId: alice.id, userIds: [alice.id, bob.id] }])
    expect(sa.json.groups).toEqual([{ id: 'RR', kind: 'roundRobin', role: 'owner', ownerId: alice.id, userIds: [alice.id, bob.id] }])
    const sb = await b.call('GET', '/shared')
    expect(sb.json.matches).toEqual([{ id: 'r1', role: 'viewer', ownerId: alice.id, userIds: [alice.id, bob.id] }])
    expect((sb.json.users as { id: number }[]).map((u) => u.id).sort()).toEqual([alice.id, bob.id].sort())
  })

  it('people: все, с кем есть общие партии, — последний сыгранный первым; без меня и без чужих', async () => {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    const c = await user(h, carol)
    const d = await user(h, { id: 1234, first_name: 'Dan' })
    await a.sync([match('withBob', {}, T), match('withCarol', {}, T + 100)])
    await b.accept((await a.invite('match', 'withBob', 'viewer')).json.code as string)
    await c.accept((await a.invite('match', 'withCarol', 'editor')).json.code as string)
    await d.sync([match('dans')])

    const p = await a.call('GET', '/people')
    const people = p.json.people as { id: number; firstName: string; username: string | null; photoUrl: string | null; lastPlayedAt: string }[]
    expect(people.map((x) => x.firstName)).toEqual(['Carol', 'Bob'])
    expect(people[1]).toMatchObject({ id: bob.id, username: 'bob', photoUrl: bob.photo_url, lastPlayedAt: new Date(T).toISOString() })
    // Боб видит Алису.
    expect(((await b.call('GET', '/people')).json.people as { id: number }[]).map((x) => x.id)).toEqual([alice.id])
    // Дэн ни с кем не играл.
    expect((await d.call('GET', '/people')).json.people).toEqual([])

    // Сыграли с Бобом позже — он первым.
    await b.call('GET', '/people')
    await a.sync([match('withBob', { finishedAt: T + 500 }, T + 500)])
    expect(((await a.call('GET', '/people')).json.people as { firstName: string }[]).map((x) => x.firstName)).toEqual(['Bob', 'Carol'])
  })
})

describe('игроки за столом получают доступ редактора', () => {
  it('владелец выбрал в партии знакомого игрока (userIds) — тот видит партию и пишет; незнакомого — нет', async () => {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    const c = await user(h, carol)
    // Знакомы с Бобом по прошлой партии.
    await a.sync([match('old')])
    await b.accept((await a.invite('match', 'old', 'viewer')).json.code as string)
    await b.sync()

    await a.sync([match('m2', { teams: teams('Мы', 'Вы', { A: [alice.id, bob.id], B: [carol.id, null] }) }), hand('m2', 'h1', 100)])
    expect(ids(await b.sync()).sort()).toEqual(['hand:h1', 'match:m2'])
    expect((await b.sync([hand('m2', 'h2', 70, T + 1)])).rejected).toEqual([])
    // Кэрол с Алисой не знакома — доступа нет.
    expect((await c.sync()).changes).toEqual([])
  })

  it('круговая: игроки получают доступ ко всей круговой; убранный владельцем не возвращается следующей правкой', async () => {
    const h = harness()
    const a = await user(h)
    const b = await user(h, bob)
    await a.sync([match('old')])
    await b.accept((await a.invite('match', 'old', 'viewer')).json.code as string)
    await b.sync()

    await a.sync([match('r1', rr('RR', undefined, { userIds: [alice.id, bob.id, null, null] }))])
    await a.sync([match('r2', rr('RR', undefined, { userIds: [alice.id, bob.id, null, null] }))])
    const got = await b.sync()
    expect(ids(got).sort()).toEqual(['group:RR', 'match:r1', 'match:r2'])
    expect((await a.call('GET', '/access/roundRobin/RR')).json.members).toEqual(
      expect.arrayContaining([expect.objectContaining({ userId: bob.id, role: 'editor' })]),
    )
    await a.call('DELETE', `/members/roundRobin/RR/${bob.id}`)
    await a.sync([match('r1', { ...rr('RR', undefined, { userIds: [alice.id, bob.id, null, null] }), finishedAt: T + 9 }, T + 9)])
    expect(await b.call('GET', '/access/roundRobin/RR')).toMatchObject({ status: 404 })
  })
})
