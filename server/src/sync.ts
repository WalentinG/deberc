// Синхронизация партий, сдач и групп (серии, круговые) — POST /v1/sync, контракт в docs/API.md.
//
// Модель: каждая запись (группа, партия без сдач, сдача) сливается отдельно, last-write-wins по updatedAt
// с телефона. Удаление — тоже запись (tombstone: deleted_at), чтобы оно дошло до других устройств и не
// «воскресло» от старой правки. Повторная отправка того же — ничего не меняет (идемпотентно).
// Каждое изменение на сервере получает номер seq из общего счётчика; клиент забирает всё, что после его курсора.
// Счёт сервер не считает и не хранит.

import { addOwner, canWrite, grantRole, roleFor, READABLE_GROUP, READABLE_MATCH, shareSomething, type Entity } from './access.ts'
import type { Db } from './db.ts'

export type ChangeType = 'group' | 'match' | 'hand'

/** Изменение одной записи — и в запросе, и в ответе. */
export interface Change {
  type: ChangeType
  id: string
  /** Только у сдачи: id партии. */
  matchId?: string
  /** Когда запись изменили на телефоне (мс с 1970) — по нему решается, кто новее. */
  updatedAt: number
  /** Удалена (tombstone). Тогда data нет. */
  deleted?: boolean
  /** Содержимое записи (для удалённых — нет). Группа: { kind }; партия: Match без id/hands/updatedAt; сдача: { input, createdAt }. */
  data?: Record<string, unknown>
  /** Только в ответе: владелец записи (Telegram id). */
  ownerId?: number
}

export type RejectCode = 'invalid' | 'forbidden' | 'unknown_match' | 'too_large'

export interface Rejected {
  type: string
  id: string
  matchId?: string
  code: RejectCode
}

export interface SyncResult {
  changes: Change[]
  cursor: string
  hasMore: boolean
  rejected: Rejected[]
}

/** Сколько изменений принимаем за один запрос. */
export const MAX_PUSH_CHANGES = 500
/** Сколько изменений отдаём за один ответ (дальше — hasMore и следующий запрос). */
export const PULL_LIMIT = 500
/** Предел размера одной записи (JSON data), байт. Партия ~1–2 КБ, сдача ~0,3 КБ. */
export const MAX_RECORD_BYTES = 32 * 1024
/** Предел тела запроса /v1/sync, байт. */
export const MAX_BODY_BYTES = 2 * 1024 * 1024
/** updatedAt из будущего дальше чем на год — явная ошибка часов/клиента. */
const MAX_FUTURE_MS = 366 * 24 * 60 * 60 * 1000

const ID_RE = /^[A-Za-z0-9_.:-]{1,128}$/
const GROUP_KINDS = ['series', 'roundRobin'] as const
type GroupKind = (typeof GROUP_KINDS)[number]

interface Row {
  id: string
  owner_id: number
  data: string
  updated_at: number
  deleted_at: number | null
  seq: number
}
interface GroupRow extends Row {
  kind: GroupKind
}
interface MatchRow extends Row {
  series_id: string | null
  round_robin_id: string | null
}
interface HandRow extends Row {
  match_id: string
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Проверка формы изменения. Возвращает код отказа или нормализованное изменение. */
export function validateChange(raw: unknown, nowMs: number): Change | { reject: Rejected } {
  const r = isObject(raw) ? raw : {}
  const type = r.type
  const id = typeof r.id === 'string' ? r.id : ''
  const matchId = typeof r.matchId === 'string' ? r.matchId : undefined
  const bad = (code: RejectCode) => ({ reject: { type: String(type ?? ''), id, ...(matchId ? { matchId } : {}), code } })
  if (type !== 'group' && type !== 'match' && type !== 'hand') return bad('invalid')
  if (!ID_RE.test(id)) return bad('invalid')
  if (type === 'hand' && (!matchId || !ID_RE.test(matchId))) return bad('invalid')
  const updatedAt = r.updatedAt
  if (typeof updatedAt !== 'number' || !Number.isSafeInteger(updatedAt) || updatedAt < 0 || updatedAt > nowMs + MAX_FUTURE_MS) {
    return bad('invalid')
  }
  if (r.deleted !== undefined && typeof r.deleted !== 'boolean') return bad('invalid')
  const deleted = r.deleted === true
  const change: Change = { type, id, updatedAt, ...(type === 'hand' ? { matchId } : {}) }
  if (deleted) {
    change.deleted = true
    return change
  }
  if (!isObject(r.data)) return bad('invalid')
  const data = cleanData(type, r.data)
  if (JSON.stringify(data).length > MAX_RECORD_BYTES) return bad('too_large')
  if (type === 'group' && !GROUP_KINDS.includes(data.kind as GroupKind)) return bad('invalid')
  if (type === 'match') {
    if (data.seriesId !== undefined && !(typeof data.seriesId === 'string' && ID_RE.test(data.seriesId))) return bad('invalid')
    const rr = data.roundRobin
    if (rr !== undefined && !(isObject(rr) && typeof rr.id === 'string' && ID_RE.test(rr.id))) return bad('invalid')
  }
  change.data = data
  return change
}

/** Поля, которые живут вне data (ключ, сдачи отдельными записями, время записи), — выбрасываем. */
function cleanData(type: ChangeType, data: Record<string, unknown>): Record<string, unknown> {
  const out = { ...data }
  delete out.id
  delete out.updatedAt
  if (type === 'match') delete out.hands
  if (type === 'hand') delete out.matchId
  return out
}

const matchGroups = (data: Record<string, unknown> | undefined) => ({
  seriesId: typeof data?.seriesId === 'string' ? data.seriesId : null,
  roundRobinId: isObject(data?.roundRobin) && typeof data.roundRobin.id === 'string' ? data.roundRobin.id : null,
})

/** Telegram id игроков за столом из данных партии (teams.*.userIds, roundRobin.userIds) — см. playerIds на телефоне. */
export function playerIds(data: Record<string, unknown> | undefined | null): number[] {
  const out = new Set<number>()
  const take = (v: unknown) => {
    if (!Array.isArray(v)) return
    for (const x of v) if (typeof x === 'number' && Number.isSafeInteger(x) && x > 0) out.add(x)
  }
  const teams = isObject(data?.teams) ? data.teams : {}
  for (const t of Object.values(teams)) if (isObject(t)) take(t.userIds)
  if (isObject(data?.roundRobin)) take(data.roundRobin.userIds)
  return [...out]
}

/** Что «переотдать» новому участнику: партия или группа целиком. */
export type Target = { type: 'match' | 'group'; id: string }

const matchEntity = (m: Pick<MatchRow, 'id' | 'owner_id' | 'series_id' | 'round_robin_id'>): Entity => ({
  type: 'match',
  id: m.id,
  ownerId: Number(m.owner_id),
  seriesId: m.series_id,
  roundRobinId: m.round_robin_id,
})

/** Изменение старее записи на сервере или повторяет её — не применяем. При равном времени и разном содержимом — побеждает пришедшее. */
function isStaleOrSame(existing: Row, c: Change, dataJson: string | null): boolean {
  const existingAt = Number(existing.updated_at)
  if (c.updatedAt < existingAt) return true
  if (c.updatedAt > existingAt) return false
  const existingDeleted = existing.deleted_at !== null
  if (Boolean(c.deleted) !== existingDeleted) return false
  return c.deleted ? true : existing.data === dataJson
}

// ---------------------------------------------------------------------------------------------
// Один запрос /v1/sync — строго по очереди с другими (см. withLock): курсор не должен «перескочить»
// изменение, которое другой запрос уже пронумеровал, но ещё не записал.
// ---------------------------------------------------------------------------------------------

const locks = new WeakMap<object, Promise<unknown>>()

export function withLock<T>(key: object, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve()
  const run = prev.then(fn, fn)
  locks.set(
    key,
    run.catch(() => undefined),
  )
  return run
}

export function createSync(db: Db) {
  const nextSeq = async (): Promise<number> => {
    const row = await db.prepare('UPDATE sync_counter SET seq = seq + 1 WHERE id = 1 RETURNING seq').first<{ seq: number }>()
    if (!row) throw new Error('sync_counter is missing')
    return Number(row.seq)
  }
  const currentSeq = async (): Promise<number> =>
    Number((await db.prepare('SELECT seq FROM sync_counter WHERE id = 1').first<{ seq: number }>())?.seq ?? 0)

  const getGroup = (id: string) => db.prepare('SELECT * FROM groups WHERE id = ?').bind(id).first<GroupRow>()
  const getMatch = (id: string) => db.prepare('SELECT * FROM matches WHERE id = ?').bind(id).first<MatchRow>()

  /** Группа, на которую ссылается партия: нет — создаём (владелец — автор); есть чужая — нужен доступ на запись. */
  async function ensureGroup(userId: number, kind: GroupKind, id: string, at: number, nowIso: string): Promise<boolean> {
    const g = await getGroup(id)
    if (g) return g.kind === kind && canWrite(db, userId, { type: 'group', id, ownerId: Number(g.owner_id) })
    await insertGroup(userId, { type: 'group', id, updatedAt: at, data: { kind } }, kind, nowIso)
    return true
  }

  async function insertGroup(userId: number, c: Change, kind: GroupKind, nowIso: string) {
    await db
      .prepare(
        `INSERT INTO groups (id, owner_id, kind, data, updated_at, deleted_at, seq, updated_by, created_at, server_updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(c.id, userId, kind, JSON.stringify(c.data ?? { kind }), c.updatedAt, c.deleted ? c.updatedAt : null, await nextSeq(), userId, nowIso, nowIso)
      .run()
    await addOwner(db, 'group', c.id, userId, nowIso)
  }

  async function applyGroup(userId: number, c: Change, nowIso: string): Promise<RejectCode | null> {
    const dataJson = c.data ? JSON.stringify(c.data) : null
    const g = await getGroup(c.id)
    if (!g) {
      // Удаление группы, которой нет: запоминаем tombstone (вид неизвестен — пусть будет серия).
      const kind = (c.data?.kind as GroupKind | undefined) ?? 'series'
      await insertGroup(userId, c, kind, nowIso)
      return null
    }
    const groupEntity: Entity = { type: 'group', id: g.id, ownerId: Number(g.owner_id) }
    if (!(await canWrite(db, userId, groupEntity))) return 'forbidden'
    // Удалить серию / круговую целиком может только владелец (редактор правит, но не удаляет).
    if (c.deleted && g.deleted_at === null && (await roleFor(db, userId, groupEntity)) !== 'owner') return 'forbidden'
    if (c.data && c.data.kind !== g.kind) return 'invalid'
    if (isStaleOrSame(g, c, dataJson)) return null
    await db
      .prepare(`UPDATE groups SET data = ?, updated_at = ?, deleted_at = ?, seq = ?, updated_by = ?, server_updated_at = ? WHERE id = ?`)
      .bind(dataJson ?? g.data, c.updatedAt, c.deleted ? c.updatedAt : null, await nextSeq(), userId, nowIso, g.id)
      .run()
    return null
  }

  async function applyMatch(userId: number, c: Change, nowIso: string): Promise<RejectCode | null> {
    const dataJson = c.data ? JSON.stringify(c.data) : null
    const existing = await getMatch(c.id)
    if (existing && !(await canWrite(db, userId, matchEntity(existing)))) return 'forbidden'
    // Удалить партию целиком может только владелец: редактор пишет сдачи, но не удаляет чужую партию.
    if (existing && c.deleted && existing.deleted_at === null && (await roleFor(db, userId, matchEntity(existing))) !== 'owner') {
      return 'forbidden'
    }

    const groups = c.data
      ? matchGroups(c.data)
      : { seriesId: existing?.series_id ?? null, roundRobinId: existing?.round_robin_id ?? null }
    if (existing && isStaleOrSame(existing, c, dataJson)) return null

    // Новая ссылка на группу: своя — создаём при необходимости, чужая — нужна запись в неё.
    if (groups.seriesId && groups.seriesId !== existing?.series_id) {
      if (!(await ensureGroup(userId, 'series', groups.seriesId, c.updatedAt, nowIso))) return 'forbidden'
    }
    if (groups.roundRobinId && groups.roundRobinId !== existing?.round_robin_id) {
      if (!(await ensureGroup(userId, 'roundRobin', groups.roundRobinId, c.updatedAt, nowIso))) return 'forbidden'
    }

    const deletedAt = c.deleted ? c.updatedAt : null
    if (!existing) {
      await db
        .prepare(
          `INSERT INTO matches (id, owner_id, series_id, round_robin_id, data, updated_at, deleted_at, seq, updated_by, created_at, server_updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(c.id, userId, groups.seriesId, groups.roundRobinId, dataJson ?? '{}', c.updatedAt, deletedAt, await nextSeq(), userId, nowIso, nowIso)
        .run()
      await addOwner(db, 'match', c.id, userId, nowIso)
      await grantPlayers(userId, userId, c.id, c.data, null, groups.roundRobinId, nowIso)
      return null
    }

    await db
      .prepare(
        `UPDATE matches SET series_id = ?, round_robin_id = ?, data = ?, updated_at = ?, deleted_at = ?, seq = ?, updated_by = ?,
                server_updated_at = ? WHERE id = ?`,
      )
      .bind(groups.seriesId, groups.roundRobinId, dataJson ?? existing.data, c.updatedAt, deletedAt, await nextSeq(), userId, nowIso, c.id)
      .run()

    // Партия «воскресла» (правка новее удаления): её сдачи пока удалённой не отдавались — отдаём заново.
    if (existing.deleted_at !== null && !c.deleted) {
      const { results } = await db
        .prepare('SELECT id FROM hands WHERE match_id = ? AND deleted_at IS NULL ORDER BY seq')
        .bind(c.id)
        .all<{ id: string }>()
      for (const h of results) {
        await db.prepare('UPDATE hands SET seq = ? WHERE match_id = ? AND id = ?').bind(await nextSeq(), c.id, h.id).run()
      }
    }
    if (c.data) await grantPlayers(userId, Number(existing.owner_id), c.id, c.data, JSON.parse(existing.data) as Record<string, unknown>, groups.roundRobinId, nowIso)
    return null
  }

  /**
   * Игроки за столом с аккаунтом (выбраны по аватарке) получают доступ редактора: к круговой целиком
   * (если писал её владелец), иначе — к партии. Только новые в этой правке (убранного владельцем не возвращаем
   * при каждой следующей правке), только если пишет владелец партии и только тем, с кем у него уже есть общие
   * партии («С кем играл») — чужой id так не подсунуть.
   */
  async function grantPlayers(
    writer: number,
    ownerId: number,
    matchId: string,
    data: Record<string, unknown> | undefined,
    before: Record<string, unknown> | null,
    roundRobinId: string | null,
    nowIso: string,
  ): Promise<void> {
    if (writer !== ownerId) return
    const had = new Set(playerIds(before))
    const fresh = playerIds(data).filter((id) => id !== writer && !had.has(id))
    if (fresh.length === 0) return
    let target: Target | null = null
    if (roundRobinId) {
      const g = await getGroup(roundRobinId)
      if (g && Number(g.owner_id) === writer) target = { type: 'group', id: roundRobinId }
    }
    target ??= { type: 'match', id: matchId }
    for (const id of fresh) {
      if (!(await shareSomething(db, writer, id))) continue
      const r = await grantRole(db, target.type, target.id, id, 'editor', nowIso)
      if (r.isNew) await resync(target)
    }
  }

  async function applyHand(userId: number, c: Change, nowIso: string): Promise<RejectCode | null> {
    const match = await getMatch(c.matchId!)
    if (!match) return 'unknown_match'
    if (!(await canWrite(db, userId, matchEntity(match)))) return 'forbidden'
    const dataJson = c.data ? JSON.stringify(c.data) : null
    const existing = await db.prepare('SELECT * FROM hands WHERE match_id = ? AND id = ?').bind(c.matchId!, c.id).first<HandRow>()
    const deletedAt = c.deleted ? c.updatedAt : null
    if (!existing) {
      await db
        .prepare(
          `INSERT INTO hands (match_id, id, data, updated_at, deleted_at, seq, updated_by, created_at, server_updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(c.matchId!, c.id, dataJson ?? '{}', c.updatedAt, deletedAt, await nextSeq(), userId, nowIso, nowIso)
        .run()
      return null
    }
    if (isStaleOrSame({ ...existing, owner_id: match.owner_id }, c, dataJson)) return null
    await db
      .prepare(`UPDATE hands SET data = ?, updated_at = ?, deleted_at = ?, seq = ?, updated_by = ?, server_updated_at = ? WHERE match_id = ? AND id = ?`)
      .bind(dataJson ?? existing.data, c.updatedAt, deletedAt, await nextSeq(), userId, nowIso, c.matchId!, c.id)
      .run()
    return null
  }

  /** Партии цели: сама партия или все партии группы (серии / круговой). */
  async function targetMatches(t: Target): Promise<MatchRow[]> {
    if (t.type === 'match') {
      const m = await getMatch(t.id)
      return m ? [m] : []
    }
    return (
      await db.prepare('SELECT * FROM matches WHERE series_id = ? OR round_robin_id = ? ORDER BY created_at, id').bind(t.id, t.id).all<MatchRow>()
    ).results
  }

  /**
   * «Переотдать» записи цели: новые номера seq группе, её партиям и их сдачам. Курсор нового участника уже прошёл
   * их старые номера — без этого он бы их никогда не получил. Остальные получат их ещё раз и применят идемпотентно.
   * Вызывать внутри withLock (номера seq раздаются по очереди).
   */
  async function resync(t: Target): Promise<void> {
    if (t.type === 'group') {
      const g = await getGroup(t.id)
      if (g) await db.prepare('UPDATE groups SET seq = ? WHERE id = ?').bind(await nextSeq(), g.id).run()
    }
    for (const m of await targetMatches(t)) {
      await db.prepare('UPDATE matches SET seq = ? WHERE id = ?').bind(await nextSeq(), m.id).run()
      if (m.deleted_at !== null) continue
      const { results } = await db
        .prepare('SELECT id FROM hands WHERE match_id = ? AND deleted_at IS NULL ORDER BY seq')
        .bind(m.id)
        .all<{ id: string }>()
      for (const h of results) {
        await db.prepare('UPDATE hands SET seq = ? WHERE match_id = ? AND id = ?').bind(await nextSeq(), m.id, h.id).run()
      }
    }
  }

  /** Всё живое по цели — в формате изменений /v1/sync (ответ на принятие приглашения). */
  async function snapshot(t: Target): Promise<Change[]> {
    const out: Change[] = []
    if (t.type === 'group') {
      const g = await getGroup(t.id)
      if (g) out.push(toChange('group', g, Number(g.owner_id)))
    }
    const hands: Change[] = []
    for (const m of await targetMatches(t)) {
      if (m.deleted_at !== null) continue
      out.push(toChange('match', m, Number(m.owner_id)))
      const { results } = await db
        .prepare('SELECT * FROM hands WHERE match_id = ? AND deleted_at IS NULL ORDER BY seq')
        .bind(m.id)
        .all<HandRow>()
      for (const h of results) hands.push(toChange('hand', h, Number(m.owner_id)))
    }
    return [...out, ...hands]
  }

  /** Принять пачку: сначала группы, потом партии, потом сдачи (сдаче нужна партия). */
  async function push(userId: number, raw: unknown[], nowMs: number): Promise<Rejected[]> {
    const nowIso = new Date(nowMs).toISOString()
    const rejected: Rejected[] = []
    const valid: Change[] = []
    for (const r of raw) {
      const v = validateChange(r, nowMs)
      if ('reject' in v) rejected.push(v.reject)
      else valid.push(v)
    }
    const order: Record<ChangeType, number> = { group: 0, match: 1, hand: 2 }
    valid.sort((a, b) => order[a.type] - order[b.type])
    for (const c of valid) {
      const code =
        c.type === 'group' ? await applyGroup(userId, c, nowIso) : c.type === 'match' ? await applyMatch(userId, c, nowIso) : await applyHand(userId, c, nowIso)
      if (code) rejected.push({ type: c.type, id: c.id, ...(c.matchId ? { matchId: c.matchId } : {}), code })
    }
    return rejected
  }

  function toChange(type: ChangeType, r: Row & { match_id?: string }, ownerId: number): Change {
    const c: Change = { type, id: r.id, updatedAt: Number(r.updated_at) }
    if (r.match_id) c.matchId = r.match_id
    if (r.deleted_at !== null) c.deleted = true
    else c.data = JSON.parse(r.data) as Record<string, unknown>
    c.ownerId = ownerId
    return c
  }

  /**
   * Изменения после курсора по всему, что пользователь может читать. Сдачи удалённых партий не отдаются
   * (их отдадут заново, если партия вернётся). К сдачам в ответе всегда приложены их партии — даже если
   * партия менялась раньше курсора или позже этой страницы: клиенту не придётся держать «сироту».
   */
  async function pull(userId: number, cursor: number, limit = PULL_LIMIT): Promise<{ changes: Change[]; cursor: number; hasMore: boolean }> {
    const head = await currentSeq()
    const take = limit + 1
    const groups = (
      await db
        .prepare(`SELECT g.* FROM groups g WHERE g.seq > ? AND ${READABLE_GROUP} ORDER BY g.seq LIMIT ?`)
        .bind(cursor, userId, userId, take)
        .all<GroupRow>()
    ).results
    const matches = (
      await db
        .prepare(`SELECT m.* FROM matches m WHERE m.seq > ? AND ${READABLE_MATCH} ORDER BY m.seq LIMIT ?`)
        .bind(cursor, userId, userId, take)
        .all<MatchRow>()
    ).results
    const hands = (
      await db
        .prepare(
          `SELECT h.*, m.owner_id AS owner_id FROM hands h JOIN matches m ON m.id = h.match_id
            WHERE h.seq > ? AND m.deleted_at IS NULL AND ${READABLE_MATCH} ORDER BY h.seq LIMIT ?`,
        )
        .bind(cursor, userId, userId, take)
        .all<HandRow>()
    ).results

    type Tagged = { seq: number; type: ChangeType; row: Row }
    const all: Tagged[] = [
      ...groups.map((row) => ({ seq: Number(row.seq), type: 'group' as const, row })),
      ...matches.map((row) => ({ seq: Number(row.seq), type: 'match' as const, row })),
      ...hands.map((row) => ({ seq: Number(row.seq), type: 'hand' as const, row })),
    ].sort((a, b) => a.seq - b.seq)
    const hasMore = all.length > limit
    const page = all.slice(0, limit)
    const nextCursor = hasMore ? page[page.length - 1]!.seq : Math.max(cursor, head)

    const pageGroups = page.filter((t) => t.type === 'group').map((t) => toChange('group', t.row, Number(t.row.owner_id)))
    const pageMatches = page.filter((t) => t.type === 'match')
    const pageHands = page.filter((t) => t.type === 'hand')

    // Партии сдач, которых нет на этой странице.
    const have = new Set(pageMatches.map((t) => t.row.id))
    const missing = [...new Set(pageHands.map((t) => (t.row as HandRow).match_id))].filter((id) => !have.has(id))
    const context: MatchRow[] = []
    for (const id of missing) {
      const m = await getMatch(id)
      if (m) context.push(m)
    }

    const changes: Change[] = [
      ...pageGroups,
      ...context.map((m) => toChange('match', m, Number(m.owner_id))),
      ...pageMatches.map((t) => toChange('match', t.row, Number(t.row.owner_id))),
      ...pageHands.map((t) => toChange('hand', t.row as HandRow, Number(t.row.owner_id))),
    ]
    return { changes, cursor: nextCursor, hasMore }
  }

  return {
    /** Один обмен: принять изменения клиента, затем отдать изменения после курсора. */
    sync: (userId: number, raw: unknown[], cursor: number, nowMs: number): Promise<SyncResult> =>
      withLock(db, async () => {
        const rejected = await push(userId, raw, nowMs)
        const out = await pull(userId, cursor)
        return { changes: out.changes, cursor: String(out.cursor), hasMore: out.hasMore, rejected }
      }),
    push,
    pull,
    resync,
    snapshot,
  }
}

export type SyncRepo = ReturnType<typeof createSync>

/** Курсор из запроса: '' / отсутствие — с начала; иначе неотрицательное целое строкой. null — мусор. */
export function parseCursor(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return 0
  if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) return v
  if (typeof v === 'string' && /^\d{1,15}$/.test(v)) return Number(v)
  return null
}

