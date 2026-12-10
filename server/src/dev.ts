// Локальный запуск без Cloudflare: Node + node:sqlite вместо D1.
//   npm run dev  → http://localhost:8787/v1/health
// Секреты берутся из server/.dev.vars (см. .dev.vars.example) или из переменных окружения.
import { serve } from '@hono/node-server'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createApp, type Bindings } from './app.ts'
import { applyMigrations, openSqlite } from './sqlite.ts'

function readDevVars(): Record<string, string> {
  const file = join(import.meta.dirname, '..', '.dev.vars')
  if (!existsSync(file)) return {}
  const vars: Record<string, string> = {}
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line)
    if (m?.[1]) vars[m[1]] = (m[2] ?? '').replace(/^"(.*)"$/, '$1')
  }
  return vars
}

const vars = { ...readDevVars(), ...process.env } as Record<string, string | undefined>
const db = openSqlite(vars.DB_FILE ?? join(import.meta.dirname, '..', 'local.sqlite'))
applyMigrations(db)

const env: Bindings = {
  DB: db,
  BOT_TOKEN: vars.BOT_TOKEN ?? '',
  JWT_SECRET: vars.JWT_SECRET ?? '',
  AUTH_MAX_AGE_SECONDS: vars.AUTH_MAX_AGE_SECONDS,
  ALLOWED_ORIGINS: vars.ALLOWED_ORIGINS,
}
if (!env.BOT_TOKEN || !env.JWT_SECRET) console.warn('BOT_TOKEN / JWT_SECRET are not set — /v1/auth/telegram will answer 500')

const app = createApp()
const port = Number(vars.PORT) || 8787
serve({ fetch: (req) => app.fetch(req, env), port }, () => console.log(`Deberts Notes API: http://localhost:${port}/v1/health`))
