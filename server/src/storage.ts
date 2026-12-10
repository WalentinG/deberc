// Хранилище за интерфейсами репозиториев. Маршруты знают только про Storage —
// не про SQL и не про то, где лежит база.
import type { Db } from './db.ts'
import type { TelegramUser } from './telegram.ts'
import { findUser, upsertUser, type Profile } from './users.ts'
import { createSync, type SyncResult } from './sync.ts'
import { createSharing, type SharingRepo } from './sharing.ts'

export interface UserRepo {
  /** Создать пользователя или обновить его данные из Telegram; created_at не меняется. */
  upsertFromTelegram(user: TelegramUser, nowIso: string): Promise<Profile>
  findById(id: number): Promise<Profile | null>
}

export interface SyncRepo {
  /** Один обмен POST /v1/sync: принять изменения клиента и отдать изменения после курсора (docs/API.md). */
  sync(userId: number, changes: unknown[], cursor: number, nowMs: number): Promise<SyncResult>
}

export interface Storage {
  users: UserRepo
  sync: SyncRepo
  /** Общий доступ: приглашения, участники, «С кем играл» (src/sharing.ts). */
  sharing: SharingRepo
}

/** Реализация на SQL (SQLite-диалект): node:sqlite-файл на своём сервере или Cloudflare D1. */
export function sqlStorage(db: Db): Storage {
  const sync = createSync(db)
  return {
    users: {
      upsertFromTelegram: (user, nowIso) => upsertUser(db, user, nowIso),
      findById: (id) => findUser(db, id),
    },
    sync: { sync: sync.sync },
    sharing: createSharing(db, sync),
  }
}
