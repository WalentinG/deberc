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
  /** Синхронное чтение одной строки (миграции при старте). */
  getSync(sql: string, ...params: SqlValue[]): Record<string, unknown> | undefined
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
    getSync: (sql, ...params) => db.prepare(sql).get(...params) as Record<string, unknown> | undefined,
    close: () => db.close(),
  }
}

/**
 * Применить миграции из server/migrations по порядку имён (как `wrangler d1 migrations apply`).
 * Применённые записываются в schema_migrations и второй раз не запускаются. 0001 идемпотентна, поэтому базы,
 * созданные до учёта миграций, просто «доприменяют» её и получают запись в журнале.
 * Каждая миграция — в транзакции: упала посередине — база остаётся как была.
 */
export function applyMigrations(db: SqliteDb, dir = join(import.meta.dirname, '..', 'migrations')): void {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)')
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    if (db.getSync('SELECT 1 AS ok FROM schema_migrations WHERE name = ?', file)) continue
    db.exec('BEGIN')
    try {
      db.exec(readFileSync(join(dir, file), 'utf8'))
      db.exec(`INSERT INTO schema_migrations (name, applied_at) VALUES ('${file.replace(/'/g, "''")}', '${new Date().toISOString()}')`)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
}
