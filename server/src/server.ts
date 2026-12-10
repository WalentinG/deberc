// Сервер на Node: Hono + @hono/node-server + SQLite-файл (node:sqlite).
import { serve, type ServerType } from '@hono/node-server'
import type { AddressInfo } from 'node:net'
import { createApp, type Bindings } from './app.ts'
import type { Config } from './config.ts'
import { applyMigrations, openSqlite } from './sqlite.ts'

export interface Running {
  port: number
  close: () => Promise<void>
}

export function start(config: Config, opts: { now?: () => number; log?: (msg: string) => void } = {}): Promise<Running> {
  const log = opts.log ?? console.log
  const db = openSqlite(config.dbPath)
  db.exec('PRAGMA journal_mode = WAL') // читатели не ждут писателя; для :memory: не влияет
  db.exec('PRAGMA busy_timeout = 5000')
  applyMigrations(db)

  const env: Bindings = {
    DB: db,
    BOT_TOKEN: config.botToken,
    JWT_SECRET: config.jwtSecret,
    AUTH_MAX_AGE_SECONDS: config.authMaxAgeSeconds,
    ALLOWED_ORIGINS: config.allowedOrigins,
    BOT_APP_URL: config.botAppUrl,
  }
  const app = createApp({ now: opts.now })

  return new Promise((resolveStart) => {
    const server: ServerType = serve({ fetch: (req) => app.fetch(req, env), port: config.port }, (info: AddressInfo) => {
      log(`Deberts Notes API listening on :${info.port} (db: ${config.dbPath})`)
      resolveStart({
        port: info.port,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => {
              db.close()
              done()
            })
          }),
      })
    })
  })
}
