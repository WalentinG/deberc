import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ConfigError, loadConfig, secretFileFor } from '../src/config.ts'

const dirs: string[] = []
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'dn-config-'))
  dirs.push(d)
  return d
}
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))

describe('loadConfig', () => {
  it('без BOT_TOKEN — понятная ошибка', () => {
    expect(() => loadConfig({}, tmp())).toThrow(ConfigError)
    expect(() => loadConfig({ BOT_TOKEN: '  ' }, tmp())).toThrow(/BOT_TOKEN/)
  })

  it('значения по умолчанию: порт 8787, база ./data/deberts.sqlite относительно server/', () => {
    const base = tmp()
    const c = loadConfig({ BOT_TOKEN: '1:x', JWT_SECRET: 's' }, base)
    expect(c).toMatchObject({ botToken: '1:x', jwtSecret: 's', jwtSecretSource: 'env', port: 8787 })
    expect(c.dbPath).toBe(join(base, 'data', 'deberts.sqlite'))
    expect(statSync(join(base, 'data')).isDirectory()).toBe(true)
    expect(c.allowedOrigins).toBeUndefined()
  })

  it('кривой PORT — ошибка', () => {
    expect(() => loadConfig({ BOT_TOKEN: '1:x', PORT: 'abc' }, tmp())).toThrow(/PORT/)
  })

  it('пустой JWT_SECRET: создаётся один раз, сохраняется рядом с базой (0600) и переиспользуется', () => {
    const base = tmp()
    const env = { BOT_TOKEN: '1:x', DB_PATH: 'db/app.sqlite' }
    const first = loadConfig(env, base)
    expect(first.jwtSecretSource).toBe('generated')
    expect(first.jwtSecret.length).toBeGreaterThanOrEqual(64)
    const file = secretFileFor(first.dbPath)
    expect(file).toBe(join(base, 'db', 'jwt-secret'))
    expect(readFileSync(file, 'utf8').trim()).toBe(first.jwtSecret)
    expect(statSync(file).mode & 0o777).toBe(0o600)

    const second = loadConfig(env, base)
    expect(second).toMatchObject({ jwtSecret: first.jwtSecret, jwtSecretSource: 'file' })
  })

  it('JWT_SECRET из окружения важнее файла', () => {
    const base = tmp()
    loadConfig({ BOT_TOKEN: '1:x' }, base)
    expect(loadConfig({ BOT_TOKEN: '1:x', JWT_SECRET: 'mine' }, base)).toMatchObject({ jwtSecret: 'mine', jwtSecretSource: 'env' })
  })
})
