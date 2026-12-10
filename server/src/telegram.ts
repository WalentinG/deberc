// Проверка initData Telegram Mini Apps:
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
//   data_check_string = все поля, кроме hash, «key=value», по алфавиту, через \n
//   secret_key        = HMAC_SHA256(key = "WebAppData", msg = bot_token)
//   hash              = hex(HMAC_SHA256(key = secret_key, msg = data_check_string))
// Работает на Web Crypto — одинаково в Workers и в Node.

export interface TelegramUser {
  id: number
  first_name: string
  last_name?: string
  username?: string
  language_code?: string
  is_premium?: boolean
  photo_url?: string
  allows_write_to_pm?: boolean
}

export type InitDataResult =
  | { ok: true; user: TelegramUser; authDate: number }
  | { ok: false; reason: 'malformed' | 'bad_hash' | 'expired' | 'no_user' }

export interface ValidateOptions {
  /** Сколько секунд initData считается свежей. */
  maxAgeSeconds: number
  /** Текущее время, unix-секунды. */
  now: number
}

/** Допустимое расхождение часов: auth_date «из будущего» не больше чем на столько секунд. */
const CLOCK_SKEW_SECONDS = 60

const enc = new TextEncoder()

async function hmac(key: Uint8Array, data: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(data)))
}

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')

/** Сравнение без раннего выхода — чтобы по времени ответа нельзя было подбирать hash. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export function dataCheckString(params: URLSearchParams): string {
  return [...params.entries()]
    .filter(([key]) => key !== 'hash')
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n')
}

/** Подпись initData так же, как это делает Telegram (используется в тестах и для проверки). */
export async function signInitData(params: URLSearchParams, botToken: string): Promise<string> {
  const secret = await hmac(enc.encode('WebAppData'), botToken)
  return toHex(await hmac(secret, dataCheckString(params)))
}

function parseUser(raw: string | null): TelegramUser | null {
  if (!raw) return null
  let u: unknown
  try {
    u = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof u !== 'object' || u === null) return null
  const o = u as Record<string, unknown>
  if (typeof o.id !== 'number' || !Number.isSafeInteger(o.id) || typeof o.first_name !== 'string') return null
  const str = (v: unknown) => (typeof v === 'string' && v !== '' ? v : undefined)
  return {
    id: o.id,
    first_name: o.first_name,
    last_name: str(o.last_name),
    username: str(o.username),
    language_code: str(o.language_code),
    is_premium: o.is_premium === true,
    photo_url: str(o.photo_url),
    allows_write_to_pm: o.allows_write_to_pm === true,
  }
}

export async function validateInitData(initData: string, botToken: string, opts: ValidateOptions): Promise<InitDataResult> {
  const params = new URLSearchParams(initData)
  const hash = params.get('hash')
  const authDate = Number(params.get('auth_date'))
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash) || !Number.isInteger(authDate) || authDate <= 0) {
    return { ok: false, reason: 'malformed' }
  }

  const expected = await signInitData(params, botToken)
  if (!safeEqual(expected, hash.toLowerCase())) return { ok: false, reason: 'bad_hash' }

  // Подпись верна — теперь свежесть и содержимое.
  if (opts.now - authDate > opts.maxAgeSeconds || authDate - opts.now > CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: 'expired' }
  }

  const user = parseUser(params.get('user'))
  if (!user) return { ok: false, reason: 'no_user' }
  return { ok: true, user, authDate }
}
