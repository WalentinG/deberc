// Настоящий HTTP-сервер на Node с файлом базы: как `npm start` у владельца.
import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../src/config.ts'
import { start, type Running } from '../src/server.ts'
import { BOT_TOKEN, T0, makeInitData } from './helpers.ts'

const cleanup: Array<() => Promise<void> | void> = []
afterEach(async () => {
  for (const f of cleanup.splice(0).reverse()) await f()
})

async function boot(base: string): Promise<Running> {
  const config = loadConfig({ BOT_TOKEN, DB_PATH: 'data/deberts.sqlite' }, base)
  config.port = 0 // свободный порт
  const running = await start(config, { now: () => T0, log: () => {} })
  return running
}

describe('Node-сервер с файлом SQLite', () => {
  it('отвечает на /v1/health, вход и /me переживают перезапуск (база и JWT_SECRET в файлах)', async () => {
    const base = mkdtempSync(join(tmpdir(), 'dn-server-'))
    cleanup.push(() => rmSync(base, { recursive: true, force: true }))

    const first = await boot(base)
    const url = `http://127.0.0.1:${first.port}`
    const health = await fetch(`${url}/v1/health`)
    expect(health.status).toBe(200)
    expect(await health.json()).toMatchObject({ ok: true })

    const auth = await fetch(`${url}/v1/auth/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://walenting.github.io' },
      body: JSON.stringify({ initData: await makeInitData() }),
    })
    expect(auth.status).toBe(200)
    expect(auth.headers.get('access-control-allow-origin')).toBe('https://walenting.github.io')
    const { token, user } = (await auth.json()) as { token: string; user: unknown }
    await first.close()

    expect(existsSync(join(base, 'data', 'deberts.sqlite'))).toBe(true)
    expect(existsSync(join(base, 'data', 'jwt-secret'))).toBe(true)

    const second = await boot(base)
    cleanup.push(() => second.close())
    const me = await fetch(`http://127.0.0.1:${second.port}/v1/me`, { headers: { Authorization: `Bearer ${token}` } })
    expect(me.status).toBe(200)
    expect(await me.json()).toEqual({ user })
  })
})
