// Сессионный токен — JWT HS256: { sub: "<telegram id>", iat, exp, iss: "deberts-notes" }.
import { sign, verify } from 'hono/jwt'

export const TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60
const ISSUER = 'deberts-notes'

export async function issueToken(userId: number, secret: string, now: number): Promise<{ token: string; expiresAt: number }> {
  const exp = now + TOKEN_TTL_SECONDS
  const token = await sign({ sub: String(userId), iat: now, exp, iss: ISSUER }, secret, 'HS256')
  return { token, expiresAt: exp }
}

export type TokenResult = { ok: true; userId: number } | { ok: false; reason: 'invalid' | 'expired' }

export async function verifyToken(token: string, secret: string, now: number): Promise<TokenResult> {
  // exp проверяем сами по переданному «now», чтобы время в тестах было управляемым.
  let payload: Record<string, unknown>
  try {
    payload = await verify(token, secret, { alg: 'HS256', iss: ISSUER, exp: false, nbf: false, iat: false })
  } catch {
    return { ok: false, reason: 'invalid' }
  }
  const userId = Number(payload.sub)
  if (typeof payload.sub !== 'string' || !Number.isSafeInteger(userId)) return { ok: false, reason: 'invalid' }
  if (typeof payload.exp !== 'number') return { ok: false, reason: 'invalid' }
  if (payload.exp <= now) return { ok: false, reason: 'expired' }
  return { ok: true, userId }
}
