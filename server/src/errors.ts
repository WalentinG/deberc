import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

/** Все коды ошибок API (docs/API.md → «Ошибки»). */
export type ErrorCode =
  | 'bad_request'
  | 'invalid_init_data'
  | 'init_data_expired'
  | 'user_missing'
  | 'unauthorized'
  | 'token_expired'
  | 'not_found'
  | 'forbidden'
  | 'invite_not_found'
  | 'invite_expired'
  | 'invite_revoked'
  | 'member_not_found'
  | 'payload_too_large'
  | 'too_many_changes'
  | 'misconfigured'
  | 'rate_limited'
  | 'internal'

export const fail = (c: Context, status: ContentfulStatusCode, code: ErrorCode, message: string) =>
  c.json({ error: { code, message } }, status)
