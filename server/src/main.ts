// `npm start`: читает server/.env (если есть), применяет миграции и запускает API.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { ConfigError, loadConfig, secretFileFor } from './config.ts'
import { start } from './server.ts'

const baseDir = join(import.meta.dirname, '..')
const envFile = join(baseDir, '.env')
// Переменные окружения важнее файла: loadEnvFile не перезаписывает уже заданные.
if (existsSync(envFile)) process.loadEnvFile(envFile)

try {
  const config = loadConfig(process.env, baseDir)
  if (config.jwtSecretSource === 'generated') console.log(`JWT_SECRET was empty — generated one and saved to ${secretFileFor(config.dbPath)}`)
  if (config.jwtSecretSource === 'memory') console.warn('JWT_SECRET is empty and DB is in memory — tokens will not survive a restart')
  const running = await start(config)
  const stop = () => {
    console.log('Shutting down…')
    running.close().then(() => process.exit(0))
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
} catch (e) {
  if (e instanceof ConfigError) {
    console.error(`Config error: ${e.message}`)
    process.exit(1)
  }
  throw e
}
