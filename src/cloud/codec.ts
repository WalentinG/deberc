// Как данные приложения лежат в Telegram CloudStorage. Чистые функции, без Telegram и без стора.
//
// Ограничения облака: до 1024 ключей, значение до 4096 символов, имя ключа — 1–128 символов [A-Za-z0-9_-].
// Поэтому всё состояние одним значением хранить нельзя. Храним «записи»:
//
//   s           настройки: { at, themeId, settings, defaultRules }
//   m_<id>      партия: { m: Match }  или отметка об удалении: { d: когда }
//
// Запись — это JSON, разрезанный на куски: ключи <запись>_0, <запись>_1, …
// Каждый кусок начинается с «<сколько всего кусков>|», чтобы при чтении понять, цела ли запись.
// Индекса нет: список ключей отдаёт само облако (getKeys).

import type { Match, Rules } from '../domain/types';
import type { AppSettings } from '../store';

/** С запасом от лимита 4096: место под заголовок куска. */
export const CHUNK_SIZE = 3800;
const SETTINGS = 's';
const MATCH_PREFIX = 'm_';
/** id партии годится в имя ключа (и ключ с номером куска укладывается в 128 символов). */
const SAFE_ID = /^[A-Za-z0-9-]{1,100}$/;
const OUR_KEY = /^(s|m_[A-Za-z0-9-]{1,100})_(\d{1,4})$/;

export interface Prefs {
  themeId: string;
  settings: AppSettings;
  defaultRules: Rules;
}

/** Всё, что синхронизируется с облаком. */
export interface Snapshot {
  matches: Match[];
  /** Удалённые партии: id → когда удалили. */
  deleted: Record<string, number>;
  prefs: Prefs;
  /** Когда меняли настройки; 0 — ни разу (или старое сохранение). */
  prefsAt: number;
}

/** То, что удалось прочитать из облака: настроек может не быть. */
export interface CloudSnapshot {
  matches: Match[];
  deleted: Record<string, number>;
  prefs?: Prefs;
  prefsAt: number;
}

export type KV = Record<string, string>;

/** Ключи облака, которые принадлежат приложению (остальные не трогаем). */
export const isOurKey = (key: string): boolean => OUR_KEY.test(key);

/** Режет запись на куски «<всего>|<часть>» под ключами name_0, name_1, … */
export function toChunks(name: string, text: string, size = CHUNK_SIZE): KV {
  const total = Math.max(1, Math.ceil(text.length / size));
  const out: KV = {};
  for (let i = 0; i < total; i++) out[`${name}_${i}`] = `${total}|${text.slice(i * size, (i + 1) * size)}`;
  return out;
}

/** Собирает запись из кусков. null — записи нет или она неполная (не дописалась, испорчена). */
export function fromChunks(name: string, kv: KV): { text: string; keys: string[] } | null {
  const total = chunkTotal(kv[`${name}_0`]);
  if (total === null) return null;
  const keys: string[] = [];
  let text = '';
  for (let i = 0; i < total; i++) {
    const key = `${name}_${i}`;
    const chunk = kv[key];
    if (chunkTotal(chunk) !== total) return null;
    text += chunk!.slice(chunk!.indexOf('|') + 1);
    keys.push(key);
  }
  return { text, keys };
}

function chunkTotal(chunk: string | undefined): number | null {
  const m = /^(\d{1,4})\|/.exec(chunk ?? '');
  const total = m ? Number(m[1]) : 0;
  return total >= 1 ? total : null;
}

/** Состояние → пары «ключ → значение» для облака. */
export function encode(snapshot: Snapshot): KV {
  const out: KV = {};
  Object.assign(out, toChunks(SETTINGS, JSON.stringify({ at: snapshot.prefsAt, ...snapshot.prefs })));
  for (const m of snapshot.matches) {
    if (SAFE_ID.test(m.id)) Object.assign(out, toChunks(MATCH_PREFIX + m.id, JSON.stringify({ m })));
  }
  for (const [id, at] of Object.entries(snapshot.deleted)) {
    // Партия важнее отметки: если она есть в списке, отметку не пишем (слияние такого не оставляет).
    if (SAFE_ID.test(id) && !(`${MATCH_PREFIX}${id}_0` in out)) Object.assign(out, toChunks(MATCH_PREFIX + id, JSON.stringify({ d: at })));
  }
  return out;
}

/**
 * Пары из облака → состояние. Всё непонятное (чужие ключи, неполные или испорченные записи, записи
 * будущих версий) пропускаем. `understood` — только те пары, что мы разобрали: их sync и считает
 * «известным содержимым облака», а непонятое не удаляет.
 */
export function decode(kv: KV): { snapshot: CloudSnapshot; understood: KV } {
  const snapshot: CloudSnapshot = { matches: [], deleted: {}, prefsAt: 0 };
  const understood: KV = {};
  const names = new Set<string>();
  for (const key of Object.keys(kv)) {
    const m = OUR_KEY.exec(key);
    if (m) names.add(m[1]!);
  }

  for (const name of names) {
    const record = fromChunks(name, kv);
    const data = record && parseObject(record.text);
    if (!record || !data) continue;
    let ok = false;
    if (name === SETTINGS) {
      if (typeof data.themeId === 'string' && isObject(data.settings) && isObject(data.defaultRules)) {
        snapshot.prefs = { themeId: data.themeId, settings: data.settings as unknown as AppSettings, defaultRules: data.defaultRules as unknown as Rules };
        snapshot.prefsAt = num(data.at);
        ok = true;
      }
    } else {
      const id = name.slice(MATCH_PREFIX.length);
      if (isMatch(data.m) && data.m.id === id) {
        snapshot.matches.push(data.m);
        ok = true;
      } else if (typeof data.d === 'number') {
        snapshot.deleted[id] = data.d;
        ok = true;
      }
    }
    if (ok) for (const key of record.keys) understood[key] = kv[key]!;
  }
  return { snapshot, understood };
}

/** Что записать и что удалить, чтобы в облаке стало `next`, если сейчас там `prev`. */
export function diff(prev: KV, next: KV): { set: [string, string][]; remove: string[] } {
  return {
    set: Object.entries(next).filter(([key, value]) => prev[key] !== value),
    remove: Object.keys(prev).filter((key) => !(key in next)),
  };
}

export const sameKV = (a: KV, b: KV): boolean => {
  const d = diff(a, b);
  return d.set.length === 0 && d.remove.length === 0;
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const data: unknown = JSON.parse(text);
    return isObject(data) ? data : null;
  } catch {
    return null;
  }
}

/** Минимальная проверка, что из облака пришла партия, а не мусор: с такой партией экраны не упадут. */
function isMatch(v: unknown): v is Match {
  if (!isObject(v)) return false;
  const teams = v.teams;
  return (
    typeof v.id === 'string' &&
    typeof v.createdAt === 'number' &&
    isObject(v.rules) &&
    (v.firstDealer === 'A' || v.firstDealer === 'B') &&
    (v.finishedAt === null || typeof v.finishedAt === 'number') &&
    isObject(teams) &&
    isTeam(teams.A) &&
    isTeam(teams.B) &&
    Array.isArray(v.hands) &&
    v.hands.every((h) => isObject(h) && typeof h.id === 'string' && isObject(h.input))
  );
}

const isTeam = (v: unknown): boolean => isObject(v) && typeof v.name === 'string' && Array.isArray(v.players);
