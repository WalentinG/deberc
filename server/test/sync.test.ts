import { describe, expect, it } from 'vitest'
import { canRead, canWrite } from '../src/access.ts'
import { createSync, MAX_BODY_BYTES, MAX_PUSH_CHANGES, type Change } from '../src/sync.ts'
import { alice, harness, makeInitData, sec, type Harness } from './helpers.ts'

const bob = { id: 444555666, first_name: 'Bob' }

interface SyncBody {
  changes: Change[]
  cursor: string
  hasMore: boolean
  rejected: { type: string; id: string; code: string }[]
  serverTime: string
}

/** «Телефон»: свой токен и свой курсор, как у приложения. */
async function phone(h: Harness, user: object = alice) {
  const { token } = await h.login(await makeInitData({ user, authDate: sec(h.clock.now) }))
  const p = {
    cursor: '0',
    raw: (body: unknown) =>
      h.request('/v1/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }),
    async sync(changes: unknown[] = []): Promise<SyncBody> {
      const res = await p.raw({ cursor: p.cursor, changes })
      expect(res.status).toBe(200)
      const body = (await res.json()) as SyncBody
      p.cursor = body.cursor
      return body
    },
  }
  return p
}

const T = 1_765_368_000_000 // 2025-12-10, «время на телефоне»
const matchData = (patch: Record<string, unknown> = {}) => ({
  createdAt: T,
  teams: { A: { name: 'Мы', players: ['', ''] }, B: { name: 'Вы', players: ['', ''] } },
  rules: { target: 1001, baitPenaltyFrom: 3, baitPenalty: 100, skiPenalty: 100 },
  firstDealer: 'A',
  finishedAt: null,
  ...patch,
})
const match = (id: string, updatedAt = T, patch: Record<string, unknown> = {}): Change => ({ type: 'match', id, updatedAt, data: matchData(patch) })
const hand = (matchId: string, id: string, cardsA: number, updatedAt = T): Change => ({
  type: 'hand',
  id,
  matchId,
  updatedAt,
  data: { createdAt: updatedAt, input: { playing: 'A', cardsA, combos: { A: [], B: [] }, bella: null, ski: null } },
})
const del = (c: Pick<Change, 'type' | 'id' | 'matchId'>, updatedAt: number): Change => ({ ...c, updatedAt, deleted: true })

const ids = (b: SyncBody) => b.changes.map((c) => `${c.type}:${c.id}${c.deleted ? ':deleted' : ''}`)
const handCards = (b: SyncBody, id: string) => (b.changes.find((c) => c.type === 'hand' && c.id === id)?.data?.input as { cardsA: number } | undefined)?.cardsA

describe('POST /v1/sync — доступ и форма запроса', () => {
  it('без токена — 401 unauthorized', async () => {
    const h = harness()
    const res = await h.request('/v1/sync', { method: 'POST', body: '{}' })
    expect(res.status).toBe(401)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('unauthorized')
  })

  it('кривое тело или курсор — 400 bad_request; слишком много изменений — 400 too_many_changes; большое тело — 413', async () => {
    const h = harness()
    const p = await phone(h)
    const code = async (res: Response) => [res.status, ((await res.json()) as { error: { code: string } }).error.code]
    expect(await code(await p.raw('not json'))).toEqual([400, 'bad_request'])
    expect(await code(await p.raw({ cursor: 'abc' }))).toEqual([400, 'bad_request'])
    expect(await code(await p.raw({ cursor: '0', changes: {} }))).toEqual([400, 'bad_request'])
    expect(await code(await p.raw({ changes: Array.from({ length: MAX_PUSH_CHANGES + 1 }, (_, i) => match(`m${i}`)) }))).toEqual([
      400,
      'too_many_changes',
    ])
    expect(await code(await p.raw({ changes: [], pad: 'x'.repeat(MAX_BODY_BYTES) }))).toEqual([413, 'payload_too_large'])
  })

  it('пустой обмен — пустой ответ и курсор', async () => {
    const p = await phone(harness())
    const body = await p.sync()
    expect(body).toMatchObject({ changes: [], cursor: '0', hasMore: false, rejected: [] })
  })

  it('кривые записи отклоняются поштучно, остальные принимаются', async () => {
    const p = await phone(harness())
    const body = await p.sync([
      match('ok'),
      { type: 'match', id: 'bad id with spaces', updatedAt: T, data: {} },
      { type: 'match', id: 'nodata', updatedAt: T },
      { type: 'match', id: 'future', updatedAt: Date.UTC(2030, 0, 1), data: {} },
      { type: 'hand', id: 'h1', updatedAt: T, data: {} }, // без matchId
      { type: 'hand', id: 'h2', matchId: 'nope', updatedAt: T, data: {} },
      { type: 'group', id: 'g', updatedAt: T, data: { kind: 'tournament' } },
      { type: 'match', id: 'huge', updatedAt: T, data: { pad: 'x'.repeat(40_000) } },
      { type: 'user', id: 'x', updatedAt: T, data: {} },
    ])
    expect(body.rejected.map((r) => `${r.id}:${r.code}`).sort()).toEqual(
      ['bad id with spaces:invalid', 'nodata:invalid', 'future:invalid', 'h1:invalid', 'h2:unknown_match', 'g:invalid', 'huge:too_large', 'x:invalid'].sort(),
    )
    expect(ids(body)).toEqual(['match:ok'])
  })
})

describe('POST /v1/sync — два телефона одного игрока', () => {
  it('партия и сдачи с одного телефона появляются на другом; данные — ввод, без id/hands/updatedAt внутри', async () => {
    const h = harness()
    const a = await phone(h)
    const b = await phone(h)
    await a.sync([{ ...match('m1'), data: { ...matchData(), id: 'm1', hands: [{ id: 'x' }], updatedAt: 5 } }, hand('m1', 'h1', 100)])

    const got = await b.sync()
    expect(ids(got)).toEqual(['match:m1', 'hand:h1'])
    expect(got.changes[0]).toEqual({ type: 'match', id: 'm1', updatedAt: T, data: matchData(), ownerId: alice.id })
    expect(got.changes[1]).toMatchObject({ type: 'hand', id: 'h1', matchId: 'm1', ownerId: alice.id })
    expect(Number(got.cursor)).toBeGreaterThan(0)
    // Второй раз — ничего нового.
    expect((await b.sync()).changes).toEqual([])
  })

  it('офлайн-правки с обеих сторон: разные сдачи одной партии сливаются, обе доходят до обоих', async () => {
    const h = harness()
    const a = await phone(h)
    const b = await phone(h)
    await a.sync([match('m1'), hand('m1', 'h1', 100)])
    await b.sync()
    // Оба без связи записали по сдаче, потом связь вернулась.
    const fromA = await a.sync([hand('m1', 'hA', 90, T + 10), match('m1', T + 10)])
    const fromB = await b.sync([hand('m1', 'hB', 70, T + 20), match('m1', T + 20)])
    expect(ids(fromB)).toEqual(['match:m1', 'hand:hA', 'hand:hB'])
    const back = await a.sync()
    expect(ids(back)).toEqual(['match:m1', 'hand:hB'])
    expect(fromA.rejected).toEqual([])
  })

  it('одна сдача исправлена на обоих: побеждает более поздняя правка, в каком бы порядке они ни пришли', async () => {
    const h = harness()
    const a = await phone(h)
    const b = await phone(h)
    await a.sync([match('m1'), hand('m1', 'h1', 100)])
    await b.sync()
    await b.sync([hand('m1', 'h1', 80, T + 50)]) // позже, но пришла первой
    await a.sync([hand('m1', 'h1', 60, T + 30)]) // раньше, пришла второй — проигрывает
    const fresh = await phone(h)
    expect(handCards(await fresh.sync(), 'h1')).toBe(80)
  })

  it('удаление против правки: старая правка не воскрешает удалённую партию, более новая — воскрешает со сдачами', async () => {
    const h = harness()
    const a = await phone(h)
    const b = await phone(h)
    await a.sync([match('m1'), hand('m1', 'h1', 100)])
    await b.sync()

    await a.sync([del({ type: 'match', id: 'm1' }, T + 100)])
    const stale = await b.sync([match('m1', T + 50, { finishedAt: T + 50 }), hand('m1', 'h2', 70, T + 50)])
    expect(ids(stale)).toEqual(['match:m1:deleted']) // сдачи удалённой партии не отдаются
    await expect((await phone(h)).sync().then(ids)).resolves.toEqual(['match:m1:deleted'])

    // Кто-то продолжил партию после удаления — она возвращается вместе со всеми сдачами.
    await b.sync([match('m1', T + 200)])
    const back = await a.sync()
    expect(ids(back)).toEqual(['match:m1', 'hand:h1', 'hand:h2'])
  })

  it('удалённая сдача: tombstone доходит до другого телефона, старая правка её не возвращает', async () => {
    const h = harness()
    const a = await phone(h)
    const b = await phone(h)
    await a.sync([match('m1'), hand('m1', 'h1', 100)])
    await b.sync()
    await a.sync([del({ type: 'hand', id: 'h1', matchId: 'm1' }, T + 10)])
    await b.sync([hand('m1', 'h1', 50, T + 5)])
    const fresh = await phone(h)
    expect(ids(await fresh.sync())).toEqual(['match:m1', 'hand:h1:deleted'])
  })

  it('повторная отправка той же пачки ничего не меняет (идемпотентно)', async () => {
    const h = harness()
    const a = await phone(h)
    const b = await phone(h)
    const batch = [match('m1'), hand('m1', 'h1', 100), del({ type: 'hand', id: 'h0', matchId: 'm1' }, T)]
    await a.sync(batch)
    await b.sync()
    const seq = h.db.getSync('SELECT seq FROM sync_counter')
    const again = await a.sync(batch)
    expect(again.rejected).toEqual([])
    expect(h.db.getSync('SELECT seq FROM sync_counter')).toEqual(seq)
    expect((await b.sync()).changes).toEqual([])
  })

  it('равное время, разное содержимое — побеждает пришедшее последним, и другие телефоны его получают', async () => {
    const h = harness()
    const a = await phone(h)
    const b = await phone(h)
    await a.sync([match('m1'), hand('m1', 'h1', 100, T + 1)])
    await b.sync()
    await b.sync([hand('m1', 'h1', 40, T + 1)])
    expect(handCards(await a.sync(), 'h1')).toBe(40)
  })
})

describe('POST /v1/sync — группы (серии и круговые)', () => {
  it('ссылка на серию/круговую создаёт группу владельца; группа приходит на другой телефон', async () => {
    const h = harness()
    const a = await phone(h)
    await a.sync([match('m1', T, { seriesId: 's1' }), match('m2', T, { roundRobin: { id: 'rr1', players: ['a', 'b', 'c', 'd'] } })])
    const got = await (await phone(h)).sync()
    expect(ids(got)).toEqual(['group:s1', 'group:rr1', 'match:m1', 'match:m2'])
    expect(got.changes.find((c) => c.id === 'rr1')?.data).toEqual({ kind: 'roundRobin' })
    expect(h.db.getSync(`SELECT series_id FROM matches WHERE id = 'm1'`)).toEqual({ series_id: 's1' })
  })

  it('явная группа в пачке и повторная ссылка — без дублей', async () => {
    const h = harness()
    const a = await phone(h)
    const r = await a.sync([match('m1', T, { seriesId: 's1' }), { type: 'group', id: 's1', updatedAt: T, data: { kind: 'series' } }, match('m2', T, { seriesId: 's1' })])
    expect(r.rejected).toEqual([])
    expect(h.db.getSync(`SELECT COUNT(*) AS n FROM groups`)).toEqual({ n: 1 })
  })
})

describe('POST /v1/sync — чужие данные', () => {
  it('чужие партии, сдачи и группы не видны; менять чужое нельзя (forbidden)', async () => {
    const h = harness()
    const a = await phone(h)
    await a.sync([match('m1', T, { seriesId: 's1' }), hand('m1', 'h1', 100)])

    const bobPhone = await phone(h, bob)
    expect((await bobPhone.sync()).changes).toEqual([])
    const tries = await bobPhone.sync([
      match('m1', T + 999, { finishedAt: 1 }),
      hand('m1', 'h9', 10, T + 999),
      del({ type: 'match', id: 'm1' }, T + 999),
      { type: 'group', id: 's1', updatedAt: T + 999, data: { kind: 'series' } },
      match('bobs', T, { seriesId: 's1' }), // своя партия в чужую серию
    ])
    expect(tries.rejected.map((r) => `${r.type}:${r.id}:${r.code}`).sort()).toEqual(
      ['match:m1:forbidden', 'hand:h9:forbidden', 'match:m1:forbidden', 'group:s1:forbidden', 'match:bobs:forbidden'].sort(),
    )
    expect(ids(tries)).toEqual([])
    // У владельца ничего не поменялось.
    expect(ids(await (await phone(h)).sync())).toEqual(['group:s1', 'match:m1', 'hand:h1'])
  })

  it('members (этап 4): viewer группы читает все её партии, но не пишет; editor пишет', async () => {
    const h = harness()
    const a = await phone(h)
    await a.sync([match('m1', T, { seriesId: 's1' }), hand('m1', 'h1', 100), match('m2')])
    const bobPhone = await phone(h, bob)
    h.db.exec(`INSERT INTO members (entity_type, entity_id, user_id, role, created_at) VALUES ('group', 's1', ${bob.id}, 'viewer', 'x')`)

    const seen = await bobPhone.sync()
    expect(ids(seen)).toEqual(['group:s1', 'match:m1', 'hand:h1']) // m2 не в серии — не видна
    const entity = { type: 'match' as const, id: 'm1', ownerId: alice.id, seriesId: 's1', roundRobinId: null }
    expect(await canRead(h.db, bob.id, entity)).toBe(true)
    expect(await canWrite(h.db, bob.id, entity)).toBe(false)
    expect((await bobPhone.sync([hand('m1', 'h2', 10, T + 1)])).rejected).toEqual([{ type: 'hand', id: 'h2', matchId: 'm1', code: 'forbidden' }])

    h.db.exec(`UPDATE members SET role = 'editor' WHERE user_id = ${bob.id}`)
    expect(await canWrite(h.db, bob.id, entity)).toBe(true)
    const wrote = await bobPhone.sync([hand('m1', 'h2', 10, T + 1)])
    expect(wrote.rejected).toEqual([])
    expect(ids(await a.sync())).toEqual(['match:m1', 'hand:h2']) // партия приложена к сдаче
  })
})

describe('выборка изменений страницами', () => {
  it('hasMore и курсор; к сдаче всегда приложена её партия', async () => {
    const h = harness()
    const a = await phone(h)
    await a.sync([match('m1'), match('m2'), hand('m1', 'h1', 100), hand('m2', 'h2', 100)])
    await a.sync([match('m1', T + 1)]) // m1 теперь позже своих сдач

    const sync = createSync(h.db)
    const p1 = await sync.pull(alice.id, 0, 2)
    expect(p1.hasMore).toBe(true)
    expect(p1.changes.map((c) => `${c.type}:${c.id}`)).toEqual(['match:m1', 'match:m2', 'hand:h1']) // m1 — приложена к h1
    const p2 = await sync.pull(alice.id, p1.cursor, 2)
    expect(p2.changes.map((c) => `${c.type}:${c.id}`)).toEqual(['match:m2', 'match:m1', 'hand:h2'])
    expect(p2.hasMore).toBe(false)
    expect((await sync.pull(alice.id, p2.cursor, 2)).changes).toEqual([])
  })
})
