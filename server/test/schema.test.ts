import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { applyMigrations, openSqlite } from '../src/sqlite.ts'
import { VERSION } from '../src/version.ts'

describe('миграции', () => {
  it('создают users и matches; повторное применение безопасно', () => {
    const db = openSqlite()
    applyMigrations(db)
    applyMigrations(db)
    db.exec(`INSERT INTO users (id, first_name, created_at, last_seen_at) VALUES (1, 'A', 'x', 'x')`)
    db.exec(`INSERT INTO matches (id, owner_id, data, created_at, updated_at) VALUES ('m1', 1, '{}', 'x', 'x')`)
    expect(() => db.exec(`INSERT INTO matches (id, owner_id, data, created_at, updated_at) VALUES ('m2', 999, '{}', 'x', 'x')`)).toThrow()
  })
})

describe('версия', () => {
  it('src/version.ts совпадает с package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
    expect(VERSION).toBe(pkg.version)
  })
})
