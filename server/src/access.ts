// Кто что может читать и менять. Единственное место с правилами доступа: синхронизация (sync.ts)
// спрашивает только canRead / canWrite, а выборка «изменения после курсора» — те же правила на SQL (READABLE_*).
//
// Правила:
//   - владелец (owner_id) может всё;
//   - запись в members (entity_type, entity_id, user_id, role) даёт роль: owner / editor (читать и менять) / viewer (читать);
//   - доступ к группе (серия или круговая) открывает все её партии (matches.series_id / round_robin_id);
//   - доступ к сдачам — как к их партии.
// Пока в members только владельцы. Этап 4 (ссылка/QR) лишь добавит туда editor/viewer — проверки уже идут через неё.

import type { Db } from './db.ts'

export type Role = 'owner' | 'editor' | 'viewer'

export type Entity =
  | { type: 'group'; id: string; ownerId: number }
  | { type: 'match'; id: string; ownerId: number; seriesId: string | null; roundRobinId: string | null }

const RANK: Record<Role, number> = { viewer: 1, editor: 2, owner: 3 }

/** Самая сильная роль пользователя для сущности; null — доступа нет. */
export async function roleFor(db: Db, userId: number, e: Entity): Promise<Role | null> {
  if (e.ownerId === userId) return 'owner'
  const groups = e.type === 'match' ? [e.seriesId, e.roundRobinId].filter((g): g is string => Boolean(g)) : []
  const { results } = await db
    .prepare(
      `SELECT role FROM members
        WHERE user_id = ?
          AND ((entity_type = ? AND entity_id = ?)
               OR (entity_type = 'group' AND entity_id IN (?, ?)))`,
    )
    .bind(userId, e.type, e.id, groups[0] ?? null, groups[1] ?? null)
    .all<{ role: Role }>()
  let best: Role | null = null
  for (const { role } of results) if (!best || RANK[role] > RANK[best]) best = role
  return best
}

export const canRead = async (db: Db, userId: number, e: Entity): Promise<boolean> => (await roleFor(db, userId, e)) !== null

export const canWrite = async (db: Db, userId: number, e: Entity): Promise<boolean> => {
  const role = await roleFor(db, userId, e)
  return role === 'owner' || role === 'editor'
}

// Те же правила «может читать» на SQL — для выборки изменений. Параметр — id пользователя (2 раза).
/** Группа `g` читаема пользователем ?. */
export const READABLE_GROUP = `(g.owner_id = ? OR EXISTS (SELECT 1 FROM members mb
  WHERE mb.user_id = ? AND mb.entity_type = 'group' AND mb.entity_id = g.id))`

/** Партия `m` читаема пользователем ?. */
export const READABLE_MATCH = `(m.owner_id = ? OR EXISTS (SELECT 1 FROM members mb
  WHERE mb.user_id = ? AND ((mb.entity_type = 'match' AND mb.entity_id = m.id)
                            OR (mb.entity_type = 'group' AND mb.entity_id IN (m.series_id, m.round_robin_id)))))`

/** Записать владельца в members при создании сущности. */
export async function addOwner(db: Db, type: Entity['type'], id: string, userId: number, nowIso: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO members (entity_type, entity_id, user_id, role, created_at) VALUES (?, ?, ?, 'owner', ?)
       ON CONFLICT DO NOTHING`,
    )
    .bind(type, id, userId, nowIso)
    .run()
}

/**
 * Выдать роль (не понижая): нет записи — добавить; была слабее — поднять. Владельца не трогаем.
 * true — доступ появился или вырос (тогда новому участнику надо переотдать записи: sync.resync).
 */
export async function grantRole(
  db: Db,
  type: Entity['type'],
  id: string,
  userId: number,
  role: Exclude<Role, 'owner'>,
  nowIso: string,
): Promise<{ changed: boolean; role: Role; isNew: boolean }> {
  const cur = await db
    .prepare('SELECT role FROM members WHERE entity_type = ? AND entity_id = ? AND user_id = ?')
    .bind(type, id, userId)
    .first<{ role: Role }>()
  if (cur && RANK[cur.role] >= RANK[role]) return { changed: false, role: cur.role, isNew: false }
  if (cur) {
    await db.prepare('UPDATE members SET role = ? WHERE entity_type = ? AND entity_id = ? AND user_id = ?').bind(role, type, id, userId).run()
    return { changed: true, role, isNew: false }
  }
  await db
    .prepare('INSERT INTO members (entity_type, entity_id, user_id, role, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(type, id, userId, role, nowIso)
    .run()
  return { changed: true, role, isNew: true }
}

/** Есть ли у двух пользователей общая партия или группа (для «С кем играл» и автодоступа игрокам). */
export async function shareSomething(db: Db, a: number, b: number): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 AS ok FROM members x JOIN members y ON y.entity_type = x.entity_type AND y.entity_id = x.entity_id
        WHERE x.user_id = ? AND y.user_id = ? LIMIT 1`,
    )
    .bind(a, b)
    .first<{ ok: number }>()
  return Boolean(row)
}

export const roleRank = (r: Role | null): number => (r ? RANK[r] : 0)
