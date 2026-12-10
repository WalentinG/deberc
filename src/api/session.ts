// Сессия на этом телефоне: токен сервера и профиль (для показа без сети).
// Лежит в localStorage отдельными ключами — не в сторе партий (persist) и не в CloudStorage Telegram:
// токен привязан к устройству, синхронизировать его не нужно (docs/API.md → «Как фронтенду хранить токен»).

import { isProfile, type Profile } from './client';

export const SESSION_KEY = 'dn-auth';
export const PROFILE_KEY = 'dn-profile';
/** «Вышли на этом телефоне» — тихо не входить при запуске, пока не нажмут «Войти». */
export const SIGNED_OUT_KEY = 'dn-auth-off';

/** Перевходить заранее, если до конца срока токена осталось меньше 7 дней. */
export const RENEW_BEFORE_MS = 7 * 24 * 60 * 60 * 1000;

export interface Session {
  token: string;
  /** ISO 8601 — из ответа сервера. */
  expiresAt: string;
  /** Telegram user id владельца токена. */
  userId: number;
}

/** Часть Storage, которая нужна сессии (localStorage или заглушка в тестах). */
export type KeyValue = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * Что делать с сохранённой сессией:
 * none — нет; expired — срок вышел; other-user — токен другого аккаунта Telegram на этом телефоне;
 * renew — годна, но скоро истечёт (войти заново, а пока пользоваться); valid — годна.
 */
export type SessionCheck = 'none' | 'expired' | 'other-user' | 'renew' | 'valid';

export function checkSession(session: Session | null, now: number, telegramUserId?: number): SessionCheck {
  if (!session) return 'none';
  if (telegramUserId !== undefined && telegramUserId !== session.userId) return 'other-user';
  const expires = Date.parse(session.expiresAt);
  if (!Number.isFinite(expires) || expires <= now) return 'expired';
  return expires - now < RENEW_BEFORE_MS ? 'renew' : 'valid';
}

function readJson(storage: KeyValue, key: string): unknown {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function isSession(v: unknown): v is Session {
  const s = v as Partial<Session> | null;
  return Boolean(s && typeof s.token === 'string' && s.token && typeof s.expiresAt === 'string' && typeof s.userId === 'number');
}

export interface SessionStore {
  load(): Session | null;
  save(session: Session): void;
  clear(): void;
  loadProfile(): Profile | null;
  saveProfile(profile: Profile): void;
  clearProfile(): void;
  signedOut(): boolean;
  setSignedOut(on: boolean): void;
}

export function sessionStore(storage: KeyValue): SessionStore {
  // localStorage может быть недоступен (приватный режим, переполнение) — тогда просто живём без сессии.
  const safe = (fn: () => void) => {
    try {
      fn();
    } catch {
      /* нет места или запрещено — не страшно */
    }
  };
  return {
    load: () => {
      const v = readJson(storage, SESSION_KEY);
      return isSession(v) ? { token: v.token, expiresAt: v.expiresAt, userId: v.userId } : null;
    },
    save: (s) => safe(() => storage.setItem(SESSION_KEY, JSON.stringify({ token: s.token, expiresAt: s.expiresAt, userId: s.userId }))),
    clear: () => safe(() => storage.removeItem(SESSION_KEY)),
    loadProfile: () => {
      const v = readJson(storage, PROFILE_KEY);
      return isProfile(v) ? v : null;
    },
    saveProfile: (p) => safe(() => storage.setItem(PROFILE_KEY, JSON.stringify(p))),
    clearProfile: () => safe(() => storage.removeItem(PROFILE_KEY)),
    signedOut: () => {
      try {
        return storage.getItem(SIGNED_OUT_KEY) === '1';
      } catch {
        return false;
      }
    },
    setSignedOut: (on) => safe(() => (on ? storage.setItem(SIGNED_OUT_KEY, '1') : storage.removeItem(SIGNED_OUT_KEY))),
  };
}
