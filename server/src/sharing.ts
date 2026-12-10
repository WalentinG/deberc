// Общий доступ (этап 4): приглашения по ссылке / QR, участники и роли, «С кем играл», общие партии для телефона.
// Контракт — docs/API.md → «Общий доступ». Права проверяет access.ts (roleFor), записи «переотдаёт» sync.resync.
//
// Сущность для людей — партия, серия или круговая (ShareEntity). В базе: партия — members.entity_type 'match',
// серия и круговая — 'group' (таблица groups, kind). Доступ к группе открывает все её партии, включая будущие.

import { grantRole, roleFor, roleRank, type Entity, type Role } from './access.ts'
import type { Db } from './db.ts'
import type { Change, SyncRepo, Target } from './sync.ts'
import { withLock } from './sync.ts'

export type ShareEntity = 'match' | 'series' | 'roundRobin'
export type InviteRole = 'editor' | 'viewer'

export const SHARE_ENTITIES: readonly ShareEntity[] = ['match', 'series', 'roundRobin']
export const INVITE_ROLES: readonly InviteRole[] = ['editor', 'viewer']

/** Срок приглашения по умолчанию — 7 дней. */
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000
/** Сколько хранить просроченное или отозванное приглашение до чистки (purgeInvites). */
export const INVITE_PURGE_GRACE_MS = 30 * 24 * 60 * 60 * 1000
/** Длина кода: 12 знаков [A-Za-z0-9] ≈ 71 бит — не угадать и не перебрать. */
export const CODE_LENGTH = 12
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
export const CODE_RE = /^[A-Za-z0-9]{12}$/

/** Короткий неугадываемый код (crypto.getRandomValues, без смещения: 248 = 4·62). */
export function newCode(): string {
  let out = ''
  while (out.length < CODE_LENGTH) {
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    for (const b of bytes) {
      if (b < 248 && out.length < CODE_LENGTH) out += ALPHABET[b % 62]
    }
  }
  return out
}

/** Человек в ответах (аватарка, имя, @username). */
export interface Person {
  id: number
  firstName: string
  lastName: string | null
  username: string | null
  photoUrl: string | null
}

export type ShareError =
  | 'not_found'
  | 'forbidden'
  | 'invite_not_found'
  | 'invite_expired'
  | 'invite_revoked'
  | 'member_not_found'
  | 'bad_request'

export class ShareFailure extends Error {
  // Без parameter property (`constructor(readonly code)`): Node запускает .ts в strip-only режиме, такое не умеет.
  readonly code: ShareError
  constructor(code: ShareError) {
    super(code)
    this.code = code
  }
}

interface Resolved {
  entity: ShareEntity
  id: string
  type: Entity['type']
  ownerId: number
  /** Для проверки прав (roleFor). */
  access: Entity
}

interface InviteRow {
  code: string
  entity_type: 'match' | 'group'
  entity_id: string
  kind: ShareEntity
  role: InviteRole
  created_by: number
  created_at: string
  expires_at: string
  revoked_at: string | null
  uses: number
}

interface UserRow {
  id: number
  first_name: string
  last_name: string | null
  username: string | null
  photo_url: string | null
}

const toPerson = (r: UserRow): Person => ({
  id: Number(r.id),
  firstName: r.first_name,
  lastName: r.last_name,
  username: r.username,
  photoUrl: r.photo_url,
})

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const parse = (s: string): Record<string, unknown> => {
  try {
    const v = JSON.parse(s) as unknown
    return isObject(v) ? v : {}
  } catch {
    return {}
  }
}

/** Названия пар партии: ['Вв', 'Жж']. */
function teamNames(data: Record<string, unknown>): [string, string] {
  const t = isObject(data.teams) ? data.teams : {}
  const name = (k: string) => (isObject(t[k]) && typeof t[k].name === 'string' ? (t[k].name as string) : '')
  return [name('A'), name('B')]
}

export function createSharing(db: Db, sync: SyncRepo) {
  async function resolve(entity: ShareEntity, id: string): Promise<Resolved | null> {
    if (entity === 'match') {
      const m = await db
        .prepare('SELECT id, owner_id, series_id, round_robin_id, deleted_at FROM matches WHERE id = ?')
        .bind(id)
        .first<{ id: string; owner_id: number; series_id: string | null; round_robin_id: string | null; deleted_at: number | null }>()
      if (!m || m.deleted_at !== null) return null
      const ownerId = Number(m.owner_id)
      return {
        entity,
        id,
        type: 'match',
        ownerId,
        access: { type: 'match', id, ownerId, seriesId: m.series_id, roundRobinId: m.round_robin_id },
      }
    }
    const g = await db
      .prepare('SELECT id, owner_id, kind, deleted_at FROM groups WHERE id = ?')
      .bind(id)
      .first<{ id: string; owner_id: number; kind: string; deleted_at: number | null }>()
    if (!g || g.deleted_at !== null || g.kind !== entity) return null
    const ownerId = Number(g.owner_id)
    return { entity, id, type: 'group', ownerId, access: { type: 'group', id, ownerId } }
  }

  /** Сущность, которую пользователь может читать, и его роль. Нет доступа — как будто сущности нет (404). */
  async function readable(userId: number, entity: ShareEntity, id: string): Promise<{ r: Resolved; role: Role }> {
    const r = await resolve(entity, id)
    if (!r) throw new ShareFailure('not_found')
    const role = await roleFor(db, userId, r.access)
    if (!role) throw new ShareFailure('not_found')
    return { r, role }
  }

  const users = async (ids: number[]): Promise<Map<number, Person>> => {
    const out = new Map<number, Person>()
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100)
      if (chunk.length === 0) continue
      const { results } = await db
        .prepare(`SELECT id, first_name, last_name, username, photo_url FROM users WHERE id IN (${chunk.map(() => '?').join(',')})`)
        .bind(...chunk)
        .all<UserRow>()
      for (const u of results) out.set(Number(u.id), toPerson(u))
    }
    return out
  }

  /** Что показать в приглашении: пары партии / серии, игроки круговой. */
  async function describe(r: Resolved): Promise<{ teams?: [string, string]; players?: string[] }> {
    if (r.entity === 'match') {
      const m = await db.prepare('SELECT data FROM matches WHERE id = ?').bind(r.id).first<{ data: string }>()
      return { teams: teamNames(parse(m?.data ?? '{}')) }
    }
    const m = await db
      .prepare(
        `SELECT data FROM matches WHERE (series_id = ? OR round_robin_id = ?) AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1`,
      )
      .bind(r.id, r.id)
      .first<{ data: string }>()
    const data = parse(m?.data ?? '{}')
    if (r.entity === 'roundRobin') {
      const rr = isObject(data.roundRobin) ? data.roundRobin : {}
      const players = Array.isArray(rr.players) ? rr.players.filter((p): p is string => typeof p === 'string') : []
      return { players }
    }
    return { teams: teamNames(data) }
  }

  async function loadInvite(code: string, nowMs: number): Promise<InviteRow> {
    if (!CODE_RE.test(code)) throw new ShareFailure('invite_not_found')
    const inv = await db.prepare('SELECT * FROM invites WHERE code = ?').bind(code).first<InviteRow>()
    if (!inv) throw new ShareFailure('invite_not_found')
    if (inv.revoked_at) throw new ShareFailure('invite_revoked')
    if (Date.parse(inv.expires_at) <= nowMs) throw new ShareFailure('invite_expired')
    return inv
  }

  return {
    /**
     * Создать приглашение. Права: владелец — editor или viewer; редактор — только viewer
     * (позвать посмотреть может, раздавать право записи — нет); зритель — никого.
     */
    async createInvite(userId: number, entity: ShareEntity, id: string, role: InviteRole, nowMs: number, ttlMs = INVITE_TTL_MS) {
      const { r, role: mine } = await readable(userId, entity, id)
      if (mine === 'viewer' || (mine === 'editor' && role !== 'viewer')) throw new ShareFailure('forbidden')
      const code = newCode()
      const expiresAt = new Date(nowMs + ttlMs).toISOString()
      await db
        .prepare(
          `INSERT INTO invites (code, entity_type, entity_id, kind, role, created_by, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(code, r.type, r.id, r.entity, role, userId, new Date(nowMs).toISOString(), expiresAt)
        .run()
      return { code, entity, id, role, expiresAt }
    },

    /** Превью приглашения: что это, кто позвал, с какой ролью, есть ли уже доступ. */
    async preview(userId: number, code: string, nowMs: number) {
      const inv = await loadInvite(code, nowMs)
      const r = await resolve(inv.kind, inv.entity_id)
      if (!r) throw new ShareFailure('invite_not_found')
      const by = (await users([Number(inv.created_by)])).get(Number(inv.created_by)) ?? null
      return {
        code,
        entity: inv.kind,
        id: inv.entity_id,
        role: inv.role,
        expiresAt: inv.expires_at,
        invitedBy: by,
        ...(await describe(r)),
        myRole: await roleFor(db, userId, r.access),
      }
    },

    /**
     * Принять: роль из приглашения (уже есть сильнее — остаётся сильнее). Новому участнику записи «переотдаются»
     * (resync), а в ответе — всё содержимое сущности, чтобы телефон показал его сразу.
     */
    accept(userId: number, code: string, nowMs: number) {
      return withLock(db, async () => {
        const inv = await loadInvite(code, nowMs)
        const r = await resolve(inv.kind, inv.entity_id)
        if (!r) throw new ShareFailure('invite_not_found')
        const target: Target = { type: r.type, id: r.id }
        const before = await roleFor(db, userId, r.access)
        let role: Role = before ?? inv.role
        if (roleRank(before) < roleRank(inv.role)) {
          await grantRole(db, r.type, r.id, userId, inv.role, new Date(nowMs).toISOString())
          role = inv.role
          await db.prepare('UPDATE invites SET uses = uses + 1 WHERE code = ?').bind(code).run()
          // Читать раньше не мог — его курсор прошёл старые записи: переотдаём.
          if (!before) await sync.resync(target)
        }
        const changes: Change[] = await sync.snapshot(target)
        return { entity: inv.kind, id: inv.entity_id, role, changes }
      })
    },

    /**
     * Чистка: стереть приглашения, которые просрочены или отозваны больше `graceMs` назад (по умолчанию 30 дней).
     * Пока срок не вышел, открывший старую ссылку видит понятное «приглашение истекло/отозвано», а не «не найдено».
     * Возвращает, сколько стёрто. Вызывается сервером при старте и раз в час (server.ts).
     */
    async purgeInvites(nowMs: number, graceMs = INVITE_PURGE_GRACE_MS): Promise<number> {
      const before = new Date(nowMs - graceMs).toISOString()
      const res = await db
        .prepare('DELETE FROM invites WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)')
        .bind(before, before)
        .run()
      return Number((res as { changes?: number; meta?: { changes?: number } }).changes ?? (res as { meta?: { changes?: number } }).meta?.changes ?? 0)
    },

    /** Отозвать приглашение: владелец сущности или тот, кто его создал. */
    async revoke(userId: number, code: string, nowMs: number) {
      if (!CODE_RE.test(code)) throw new ShareFailure('invite_not_found')
      const inv = await db.prepare('SELECT * FROM invites WHERE code = ?').bind(code).first<InviteRow>()
      if (!inv) throw new ShareFailure('invite_not_found')
      const r = await resolve(inv.kind, inv.entity_id)
      const owner = r ? (await roleFor(db, userId, r.access)) === 'owner' : false
      if (!owner && Number(inv.created_by) !== userId) throw new ShareFailure('forbidden')
      if (!inv.revoked_at) await db.prepare('UPDATE invites SET revoked_at = ? WHERE code = ?').bind(new Date(nowMs).toISOString(), code).run()
      return { ok: true }
    },

    /**
     * Участники и приглашения сущности. Участники партии — и прямые, и через её серию/круговую (via: 'group').
     * Приглашения: владелец видит все действующие, редактор — свои, зритель — никаких.
     */
    async access(userId: number, entity: ShareEntity, id: string, nowMs: number) {
      const { r, role } = await readable(userId, entity, id)
      const rows: { user_id: number; role: Role; via: 'match' | 'group'; created_at: string }[] = []
      const direct = await db
        .prepare('SELECT user_id, role, created_at FROM members WHERE entity_type = ? AND entity_id = ?')
        .bind(r.type, r.id)
        .all<{ user_id: number; role: Role; created_at: string }>()
      rows.push(...direct.results.map((x) => ({ ...x, via: r.type })))
      if (r.access.type === 'match') {
        const groups = [r.access.seriesId, r.access.roundRobinId].filter((g): g is string => Boolean(g))
        for (const g of groups) {
          const viaGroup = await db
            .prepare(`SELECT user_id, role, created_at FROM members WHERE entity_type = 'group' AND entity_id = ?`)
            .bind(g)
            .all<{ user_id: number; role: Role; created_at: string }>()
          rows.push(...viaGroup.results.map((x) => ({ ...x, via: 'group' as const })))
        }
      }
      // Один человек — одна строка: самая сильная роль; прямая запись важнее (её можно менять).
      const best = new Map<number, (typeof rows)[number]>()
      for (const row of rows) {
        const id = Number(row.user_id)
        const cur = best.get(id)
        if (!cur || roleRank(row.role) > roleRank(cur.role) || (roleRank(row.role) === roleRank(cur.role) && row.via === r.type)) best.set(id, row)
      }
      const people = await users([...best.keys()])
      const members = [...best.entries()]
        .map(([id, row]) => ({ user: people.get(id) ?? null, userId: id, role: Number(id) === r.ownerId ? ('owner' as Role) : row.role, via: row.via === r.type ? 'direct' : 'group', since: row.created_at }))
        .filter((m) => m.user !== null)
        .sort((a, b) => roleRank(b.role) - roleRank(a.role) || a.since.localeCompare(b.since))
        .map(({ since: _s, ...m }) => m)

      let invites: { code: string; role: InviteRole; expiresAt: string; createdBy: number }[] = []
      if (role === 'owner' || role === 'editor') {
        const { results } = await db
          .prepare('SELECT * FROM invites WHERE entity_type = ? AND entity_id = ? AND revoked_at IS NULL ORDER BY created_at DESC')
          .bind(r.type, r.id)
          .all<InviteRow>()
        invites = results
          .filter((i) => Date.parse(i.expires_at) > nowMs && (role === 'owner' || Number(i.created_by) === userId))
          .map((i) => ({ code: i.code, role: i.role, expiresAt: i.expires_at, createdBy: Number(i.created_by) }))
      }
      return { entity, id, ownerId: r.ownerId, myRole: role, members, invites }
    },

    /** Сменить роль прямого участника — только владелец; владельца не меняем. */
    async setRole(userId: number, entity: ShareEntity, id: string, memberId: number, role: InviteRole) {
      const { r, role: mine } = await readable(userId, entity, id)
      if (mine !== 'owner') throw new ShareFailure('forbidden')
      if (memberId === r.ownerId) throw new ShareFailure('forbidden')
      const cur = await db
        .prepare('SELECT role FROM members WHERE entity_type = ? AND entity_id = ? AND user_id = ?')
        .bind(r.type, r.id, memberId)
        .first<{ role: Role }>()
      if (!cur) throw new ShareFailure('member_not_found')
      // Роль меняется в обе стороны; читать он мог и раньше — переотдавать нечего.
      await db.prepare('UPDATE members SET role = ? WHERE entity_type = ? AND entity_id = ? AND user_id = ?').bind(role, r.type, r.id, memberId).run()
      return { userId: memberId, role }
    },

    /** Убрать участника: владелец — любого, кроме себя; участник — себя («выйти»). */
    async removeMember(userId: number, entity: ShareEntity, id: string, memberId: number) {
      const { r, role: mine } = await readable(userId, entity, id)
      if (memberId === r.ownerId) throw new ShareFailure('forbidden')
      if (mine !== 'owner' && memberId !== userId) throw new ShareFailure('forbidden')
      const cur = await db
        .prepare('SELECT role FROM members WHERE entity_type = ? AND entity_id = ? AND user_id = ?')
        .bind(r.type, r.id, memberId)
        .first<{ role: Role }>()
      if (!cur) throw new ShareFailure('member_not_found')
      await db.prepare('DELETE FROM members WHERE entity_type = ? AND entity_id = ? AND user_id = ?').bind(r.type, r.id, memberId).run()
      return { ok: true }
    },

    /**
     * Общие партии этого пользователя для телефона: своя роль (зритель — только смотрит), владелец и кто ещё имеет
     * доступ (для аватарок на главной). Только партии, где кроме меня кто-то есть. Плюс группы (серии, круговые).
     */
    async shared(userId: number) {
      // Все строки members по сущностям, где я участник.
      const rows = (
        await db
          .prepare(
            `SELECT m2.entity_type, m2.entity_id, m2.user_id, m2.role FROM members m1
               JOIN members m2 ON m2.entity_type = m1.entity_type AND m2.entity_id = m1.entity_id
              WHERE m1.user_id = ?`,
          )
          .bind(userId)
          .all<{ entity_type: 'match' | 'group'; entity_id: string; user_id: number; role: Role }>()
      ).results
      const membersOf = new Map<string, { userId: number; role: Role }[]>()
      const key = (t: string, id: string) => `${t}:${id}`
      for (const r of rows) {
        const k = key(r.entity_type, r.entity_id)
        const list = membersOf.get(k) ?? []
        list.push({ userId: Number(r.user_id), role: r.role })
        membersOf.set(k, list)
      }
      const myGroups = rows.filter((r) => r.entity_type === 'group' && Number(r.user_id) === userId).map((r) => r.entity_id)
      const myMatches = rows.filter((r) => r.entity_type === 'match' && Number(r.user_id) === userId).map((r) => r.entity_id)

      // Партии: прямые и через мои группы.
      type M = { id: string; owner_id: number; series_id: string | null; round_robin_id: string | null; updated_at: number }
      const matches = new Map<string, M>()
      const cols = 'id, owner_id, series_id, round_robin_id, updated_at'
      /** where(ph) — условие с плейсхолдерами списка; times — сколько раз список подставляется. */
      const loadMatches = async (ids: string[], where: (ph: string) => string, times: number) => {
        for (let i = 0; i < ids.length; i += 100) {
          const chunk = ids.slice(i, i + 100)
          const ph = chunk.map(() => '?').join(',')
          const binds = Array.from({ length: times }, () => chunk).flat()
          const { results } = await db.prepare(`SELECT ${cols} FROM matches WHERE deleted_at IS NULL AND ${where(ph)}`).bind(...binds).all<M>()
          for (const m of results) matches.set(m.id, m)
        }
      }
      await loadMatches(myMatches, (ph) => `id IN (${ph})`, 1)
      await loadMatches(myGroups, (ph) => `(series_id IN (${ph}) OR round_robin_id IN (${ph}))`, 2)

      // Участники групп этих партий, где я сам не участник группы (доступ к партии напрямую, а группа чужая).
      const extraGroups = new Set<string>()
      for (const m of matches.values()) {
        for (const g of [m.series_id, m.round_robin_id]) if (g && !membersOf.has(key('group', g))) extraGroups.add(g)
      }
      for (const g of extraGroups) {
        const { results } = await db
          .prepare(`SELECT user_id, role FROM members WHERE entity_type = 'group' AND entity_id = ?`)
          .bind(g)
          .all<{ user_id: number; role: Role }>()
        membersOf.set(key('group', g), results.map((r) => ({ userId: Number(r.user_id), role: r.role })))
      }

      const outMatches: { id: string; role: Role; ownerId: number; userIds: number[] }[] = []
      const lastWith = new Map<number, number>()
      for (const m of matches.values()) {
        const lists = [key('match', m.id), ...[m.series_id, m.round_robin_id].filter(Boolean).map((g) => key('group', g!))].map(
          (k) => membersOf.get(k) ?? [],
        )
        const all = new Map<number, Role>()
        for (const list of lists) for (const x of list) if (roleRank(x.role) > roleRank(all.get(x.userId) ?? null)) all.set(x.userId, x.role)
        const ownerId = Number(m.owner_id)
        all.set(ownerId, 'owner')
        const mine = ownerId === userId ? 'owner' : all.get(userId)
        if (!mine || all.size < 2) continue
        const userIds = [ownerId, ...[...all.keys()].filter((id) => id !== ownerId)]
        outMatches.push({ id: m.id, role: mine, ownerId, userIds })
        for (const id of userIds) if (id !== userId) lastWith.set(id, Math.max(lastWith.get(id) ?? 0, Number(m.updated_at)))
      }

      const groupRows = myGroups.length
        ? (
            await db
              .prepare(`SELECT id, kind, owner_id FROM groups WHERE deleted_at IS NULL AND id IN (${myGroups.map(() => '?').join(',')})`)
              .bind(...myGroups)
              .all<{ id: string; kind: 'series' | 'roundRobin'; owner_id: number }>()
          ).results
        : []
      const outGroups = groupRows
        .map((g) => {
          const list = membersOf.get(key('group', g.id)) ?? []
          const mine = Number(g.owner_id) === userId ? 'owner' : list.find((x) => x.userId === userId)?.role
          return { id: g.id, kind: g.kind, role: mine as Role, ownerId: Number(g.owner_id), userIds: list.map((x) => x.userId) }
        })
        .filter((g) => g.role && g.userIds.length > 1)
      for (const g of outGroups) for (const id of g.userIds) if (id !== userId && !lastWith.has(id)) lastWith.set(id, 0)

      const ids = new Set<number>([...outMatches.flatMap((m) => m.userIds), ...outGroups.flatMap((g) => g.userIds)])
      const people = await users([...ids])
      return { matches: outMatches, groups: outGroups, users: [...people.values()], lastWith }
    },

    /** «С кем играл»: все, с кем есть общие партии или группы, — сначала те, с кем играли последними. */
    async people(userId: number) {
      const s = await this.shared(userId)
      const byId = new Map(s.users.map((u) => [u.id, u]))
      return [...s.lastWith.entries()]
        .filter(([id]) => id !== userId && byId.has(id))
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .map(([id, at]) => ({ ...byId.get(id)!, lastPlayedAt: at > 0 ? new Date(at).toISOString() : null }))
    },
  }
}

export type SharingRepo = ReturnType<typeof createSharing>
