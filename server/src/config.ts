// Настройки сервера на своём ПК/сервере — из переменных окружения (и файла .env, см. main.ts).
import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export interface Config {
  botToken: string
  jwtSecret: string
  /** Откуда взят JWT_SECRET — для лога при старте. */
  jwtSecretSource: 'env' | 'file' | 'generated' | 'memory'
  port: number
  dbPath: string
  allowedOrigins?: string
  authMaxAgeSeconds?: string
  /** Ссылка на Mini App (https://t.me/<бот>/<приложение>) — для поля url в приглашениях. */
  botAppUrl?: string
}

export class ConfigError extends Error {}

/** Файл с автоматически созданным JWT_SECRET — рядом с базой, чтобы переживал перезапуски и пересборку контейнера. */
export const secretFileFor = (dbPath: string) => join(dirname(dbPath), 'jwt-secret')

export function loadConfig(env: Record<string, string | undefined>, baseDir: string): Config {
  const botToken = env.BOT_TOKEN?.trim() ?? ''
  if (!botToken) {
    throw new ConfigError('BOT_TOKEN is not set. Put the bot token from @BotFather into server/.env (see .env.example).')
  }
  const port = Number(env.PORT || 8787)
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new ConfigError(`PORT is invalid: ${env.PORT}`)

  const rawDbPath = env.DB_PATH?.trim() || './data/deberts.sqlite'
  const dbPath = rawDbPath === ':memory:' ? rawDbPath : resolve(baseDir, rawDbPath)
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true })

  const { secret, source } = resolveJwtSecret(env.JWT_SECRET?.trim() ?? '', dbPath)
  return {
    botToken,
    jwtSecret: secret,
    jwtSecretSource: source,
    port,
    dbPath,
    allowedOrigins: env.ALLOWED_ORIGINS?.trim() || undefined,
    authMaxAgeSeconds: env.AUTH_MAX_AGE_SECONDS?.trim() || undefined,
    botAppUrl: env.BOT_APP_URL?.trim() || undefined,
  }
}

function resolveJwtSecret(fromEnv: string, dbPath: string): { secret: string; source: Config['jwtSecretSource'] } {
  if (fromEnv) return { secret: fromEnv, source: 'env' }
  const fresh = () => randomBytes(48).toString('base64url')
  if (dbPath === ':memory:') return { secret: fresh(), source: 'memory' }
  const file = secretFileFor(dbPath)
  if (existsSync(file)) {
    const saved = readFileSync(file, 'utf8').trim()
    if (saved) return { secret: saved, source: 'file' }
  }
  const secret = fresh()
  writeFileSync(file, secret + '\n', { mode: 0o600 })
  chmodSync(file, 0o600)
  return { secret, source: 'generated' }
}
