import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { applyMigrations, openSqlite } from '../src/sqlite.ts'
import { VERSION } from '../src/version.ts'

describe('миграции', () => {
  const match = (id: string, owner: number) =>
    `INSERT INTO matches (id, owner_id, data, updated_at, seq, created_at, server_updated_at) VALUES ('${id}', ${owner}, '{}', 1, 1, 'x', 'x')`

  it('создают users, groups, matches, hands, members, invites; повторное применение безопасно', () => {
    const db = openSqlite()
    applyMigrations(db)
    applyMigrations(db)
    db.exec(`INSERT INTO users (id, first_name, created_at, last_seen_at) VALUES (1, 'A', 'x', 'x')`)
    db.exec(match('m1', 1))
    expect(() => db.exec(match('m2', 999))).toThrow()
    db.exec(`INSERT INTO hands (match_id, id, data, updated_at, seq, created_at, server_updated_at) VALUES ('m1', 'h1', '{}', 1, 2, 'x', 'x')`)
    expect(() => db.exec(`INSERT INTO hands (match_id, id, data, updated_at, seq, created_at, server_updated_at) VALUES ('nope', 'h1', '{}', 1, 2, 'x', 'x')`)).toThrow()
    expect(() => db.exec(`INSERT INTO members (entity_type, entity_id, user_id, role, created_at) VALUES ('match', 'm1', 1, 'admin', 'x')`)).toThrow()
    expect(db.getSync('SELECT seq FROM sync_counter')).toEqual({ seq: 0 })
    expect(db.getSync('SELECT COUNT(*) AS n FROM schema_migrations')).toEqual({ n: 3 })
    expect(() => db.exec(`INSERT INTO invites (code, entity_type, entity_id, kind, role, created_by, created_at, expires_at) VALUES ('c', 'match', 'm1', 'match', 'owner', 1, 'x', 'x')`)).toThrow()
  })

  it('база до учёта миграций (0001 без журнала): 0001 доприменяется, черновик matches заменяется, данные users целы', () => {
    const db = openSqlite()
    db.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'))
    db.exec(`INSERT INTO users (id, first_name, created_at, last_seen_at) VALUES (7, 'Old', 'x', 'x')`)
    applyMigrations(db)
    expect(db.getSync('SELECT first_name FROM users WHERE id = 7')).toEqual({ first_name: 'Old' })
    expect(db.getSync(`SELECT COUNT(*) AS n FROM pragma_table_info('matches') WHERE name = 'seq'`)).toEqual({ n: 1 })
  })
})

describe('версия', () => {
  it('src/version.ts совпадает с package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
    expect(VERSION).toBe(pkg.version)
  })
})
