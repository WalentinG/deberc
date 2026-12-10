// Идентификаторы аналитики. Ни Telegram id, ни имён: только случайный id устройства и, если вошли на сервер, —
// хэш SHA-256 от id с солью-константой (склеить устройства одного человека, не раскрывая id).

export const ANON_ID_KEY = 'dn-anon-id';
/** Соль хэша. Меняется только вместе с версией в префиксе — иначе склейка пользователей сломается. */
export const USER_HASH_SALT = 'klabor-analytics-v1:';

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(out);
  else for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}

const asUuid = (h: string) => `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;

/** UUID v4 — id устройства. */
export function uuid4(): string {
  const b = randomBytes(16);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  return asUuid(hex(b));
}

/** UUID v7 (время + случайность) — id сессии: так их ждёт PostHog. */
export function uuid7(now = Date.now()): string {
  const b = randomBytes(16);
  let t = now;
  for (let i = 5; i >= 0; i--) {
    b[i] = t % 256;
    t = Math.floor(t / 256);
  }
  b[6] = (b[6]! & 0x0f) | 0x70;
  b[8] = (b[8]! & 0x3f) | 0x80;
  return asUuid(hex(b));
}

/** Анонимный id устройства: создаётся один раз и живёт в localStorage. Нет доступа к хранилищу — id на запуск. */
export function anonId(storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = safeStorage()): string {
  try {
    const have = storage?.getItem(ANON_ID_KEY);
    if (have && /^[0-9a-f-]{36}$/.test(have)) return have;
    const id = uuid4();
    storage?.setItem(ANON_ID_KEY, id);
    return id;
  } catch {
    return uuid4();
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

/** `u_` + первые 32 hex SHA-256(соль + id). null — нет WebCrypto. */
export async function hashUserId(id: number | string): Promise<string | null> {
  try {
    const data = new TextEncoder().encode(USER_HASH_SALT + String(id));
    const digest = await crypto.subtle.digest('SHA-256', data);
    return 'u_' + hex(new Uint8Array(digest)).slice(0, 32);
  } catch {
    return null;
  }
}
