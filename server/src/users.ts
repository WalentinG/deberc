import type { Db } from './db.ts'
import type { TelegramUser } from './telegram.ts'

interface UserRow {
  id: number
  first_name: string
  last_name: string | null
  username: string | null
  language_code: string | null
  is_premium: number
  photo_url: string | null
  allows_write_to_pm: number
  created_at: string
  last_seen_at: string
}

/** Профиль в ответах API (camelCase, см. docs/API.md). */
export interface Profile {
  id: number
  firstName: string
  lastName: string | null
  username: string | null
  languageCode: string | null
  isPremium: boolean
  photoUrl: string | null
  allowsWriteToPm: boolean
  createdAt: string
  lastSeenAt: string
}

const toProfile = (r: UserRow): Profile => ({
  id: Number(r.id),
  firstName: r.first_name,
  lastName: r.last_name,
  username: r.username,
  languageCode: r.language_code,
  isPremium: r.is_premium === 1,
  photoUrl: r.photo_url,
  allowsWriteToPm: r.allows_write_to_pm === 1,
  createdAt: r.created_at,
  lastSeenAt: r.last_seen_at,
})

/** Создать пользователя или обновить его данные из Telegram; created_at не меняется. */
export async function upsertUser(db: Db, u: TelegramUser, nowIso: string): Promise<Profile> {
  const row = await db
    .prepare(
      `INSERT INTO users (id, first_name, last_name, username, language_code, is_premium, photo_url,
                          allows_write_to_pm, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         first_name = excluded.first_name,
         last_name = excluded.last_name,
         username = excluded.username,
         language_code = excluded.language_code,
         is_premium = excluded.is_premium,
         photo_url = excluded.photo_url,
         allows_write_to_pm = excluded.allows_write_to_pm,
         last_seen_at = excluded.last_seen_at
       RETURNING *`,
    )
    .bind(
      u.id,
      u.first_name,
      u.last_name ?? null,
      u.username ?? null,
      u.language_code ?? null,
      u.is_premium ? 1 : 0,
      u.photo_url ?? null,
      u.allows_write_to_pm ? 1 : 0,
      nowIso,
      nowIso,
    )
    .first<UserRow>()
  if (!row) throw new Error('upsert returned no row')
  return toProfile(row)
}

export async function findUser(db: Db, id: number): Promise<Profile | null> {
  const row = await db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>()
  return row ? toProfile(row) : null
}
