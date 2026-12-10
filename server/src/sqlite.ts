// D1-совместимая обёртка над встроенным node:sqlite (Node ≥ 22.13).
// Нужна только для тестов и локального запуска (`npm run dev`) — в Workers не попадает.
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite'
import { createRequire } from 'node:module'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Db, DbStatement, SqlValue } from './db.ts'

// node:sqlite грузим через require: Vite 5 (vitest) не знает этот встроенный модуль и ломает импорт.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: typeof DatabaseSyncType }

export interface SqliteDb extends Db {
  exec(sql: string): void
  close(): void
}

export function openSqlite(path = ':memory:'): SqliteDb {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON')

  const statement = (sql: string, params: SqlValue[]): DbStatement => ({
    bind: (...values) => statement(sql, values),
    first: async <T>() => (db.prepare(sql).get(...params) as T | undefined) ?? null,
    run: async () => db.prepare(sql).run(...params),
    all: async <T>() => ({ results: db.prepare(sql).all(...params) as T[] }),
  })

  return {
    prepare: (sql) => statement(sql, []),
    exec: (sql) => db.exec(sql),
    close: () => db.close(),
  }
}

/** Применить все миграции из server/migrations по порядку имён (как `wrangler d1 migrations apply`). */
export function applyMigrations(db: SqliteDb, dir = join(import.meta.dirname, '..', 'migrations')): void {
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    db.exec(readFileSync(join(dir, file), 'utf8'))
  }
}
