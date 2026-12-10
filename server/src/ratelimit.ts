// Простой rate limit в памяти процесса: фиксированное окно на ключ (IP или пользователь).
// Для одного процесса Node этого достаточно; после перезапуска счётчики обнуляются — это нормально.
// В Workers у каждого изолята своя память, так что там лимит мягче (приблизительный) — для защиты от
// случайного «шторма» запросов этого хватает.

export interface RateRule {
  /** Сколько запросов можно за окно. */
  limit: number
  /** Длина окна, мс. */
  windowMs: number
}

/** Лимиты по умолчанию (docs/API.md → «Ограничение частоты»). */
export const RATE_RULES = {
  /** Вход: по IP. Mini App входит один раз при открытии — 20 в минуту хватит с запасом даже на общий Wi-Fi. */
  auth: { limit: 20, windowMs: 60_000 },
  /** Синхронизация: по пользователю. Живой опрос — раз в 3 с (20/мин) плюс отправки сдач и несколько телефонов. */
  sync: { limit: 120, windowMs: 60_000 },
  /** Приглашения (создать, превью, принять, отозвать): по пользователю. Заодно мешает перебирать коды. */
  invites: { limit: 30, windowMs: 60_000 },
} satisfies Record<string, RateRule>

export type RateBucket = keyof typeof RATE_RULES

export interface RateLimiter {
  /** Учесть запрос. ok: false — лимит исчерпан, retryAfterSec — через сколько секунд окно обновится. */
  hit(bucket: RateBucket, key: string, nowMs: number): { ok: true } | { ok: false; retryAfterSec: number }
}

export function createRateLimiter(rules: Record<RateBucket, RateRule> = RATE_RULES): RateLimiter {
  const windows = new Map<string, { start: number; count: number }>()
  let lastSweep = 0
  const longest = Math.max(...Object.values(rules).map((r) => r.windowMs))

  return {
    hit(bucket, key, nowMs) {
      // Изредка выбрасываем старые окна, чтобы карта не росла бесконечно.
      if (nowMs - lastSweep > longest) {
        for (const [k, w] of windows) if (nowMs - w.start >= longest) windows.delete(k)
        lastSweep = nowMs
      }
      const rule = rules[bucket]
      const id = `${bucket}:${key}`
      let w = windows.get(id)
      if (!w || nowMs - w.start >= rule.windowMs) {
        w = { start: nowMs, count: 0 }
        windows.set(id, w)
      }
      w.count++
      if (w.count <= rule.limit) return { ok: true }
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((w.start + rule.windowMs - nowMs) / 1000)) }
    },
  }
}

/**
 * IP клиента из заголовков прокси. За Caddy — X-Forwarded-For (Caddy ставит его сам и не верит чужому),
 * за Cloudflare — CF-Connecting-IP / X-Forwarded-For. Берём последний адрес X-Forwarded-For: его добавил
 * ближайший к нам прокси, подделать его клиент не может. Нет заголовков — «unknown» (общий ключ).
 */
export function clientIp(header: (name: string) => string | undefined): string {
  const xff = header('X-Forwarded-For')
  const last = xff?.split(',').map((s) => s.trim()).filter(Boolean).pop()
  return last || header('CF-Connecting-IP')?.trim() || header('X-Real-IP')?.trim() || 'unknown'
}
