import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app.ts'
import type { Storage } from '../src/storage.ts'
import type { Profile } from '../src/users.ts'
import { BOT_TOKEN, JWT_SECRET, T0, makeInitData } from './helpers.ts'

describe('хранилище подменяется через интерфейс', () => {
  it('маршруты работают с любой реализацией Storage, а не с SQL напрямую', async () => {
    const saved = new Map<number, Profile>()
    const memory: Storage = {
      users: {
        upsertFromTelegram: async (u, nowIso) => {
          const p: Profile = {
            id: u.id, firstName: u.first_name, lastName: u.last_name ?? null, username: u.username ?? null,
            languageCode: u.language_code ?? null, isPremium: !!u.is_premium, photoUrl: u.photo_url ?? null,
            allowsWriteToPm: !!u.allows_write_to_pm, createdAt: saved.get(u.id)?.createdAt ?? nowIso, lastSeenAt: nowIso,
          }
          saved.set(u.id, p)
          return p
        },
        findById: async (id) => saved.get(id) ?? null,
      },
      sync: { sync: async () => ({ changes: [], cursor: '0', hasMore: false, rejected: [] }) },
      sharing: {} as Storage['sharing'],
    }
    const app = createApp({ now: () => T0, storage: () => memory })
    const env = { DB: undefined as never, BOT_TOKEN, JWT_SECRET }
    const res = await app.request('/v1/auth/telegram', {
      method: 'POST',
      body: JSON.stringify({ initData: await makeInitData() }),
    }, env)
    expect(res.status).toBe(200)
    expect(saved.size).toBe(1)
  })
})
