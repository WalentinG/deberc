// Версия схемы базы — номер последней применённой миграции (0003_sharing.sql → 3).
// Отдаётся в GET /v1/health: видно, обновилась ли база после `git pull && docker compose up -d --build`.
import type { Db } from './db.ts'

/** Номер последней миграции в коде (server/migrations). Тест сверяет его с файлами. */
export const SCHEMA_VERSION = 3

const numberOf = (name: unknown): number | null => {
  const m = typeof name === 'string' ? /^(\d+)_/.exec(name) : null
  return m ? Number(m[1]) : null
}

/**
 * Номер последней миграции, применённой к базе: журнал schema_migrations (свой сервер)
 * или d1_migrations (Cloudflare D1). Нет журнала или база недоступна — null.
 */
export async function schemaVersion(db: Db | undefined): Promise<number | null> {
  if (!db) return null
  for (const table of ['schema_migrations', 'd1_migrations']) {
    try {
      const row = await db.prepare(`SELECT name FROM ${table} ORDER BY name DESC LIMIT 1`).first<{ name: string }>()
      if (row) return numberOf(row.name)
    } catch {
      /* таблицы нет — пробуем следующую */
    }
  }
  return null
}
