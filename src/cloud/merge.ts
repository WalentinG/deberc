// Слияние локальных данных с облачными. Чистые функции.
// Правило одно: по каждой партии побеждает то, что новее (изменение или удаление); при равенстве — локальное.

import type { Match } from '../domain/types';
import type { CloudSnapshot, Snapshot } from './codec';

/** Сколько помним, что партию удалили. Дольше — отметка стирается, чтобы не копить ключи в облаке. */
export const TOMBSTONE_TTL = 90 * 24 * 60 * 60 * 1000;

/**
 * Когда партию меняли в последний раз. В старых сохранениях `updatedAt` нет — берём самое позднее
 * из того, что есть: создание, завершение, последняя сдача.
 */
export function matchStamp(m: Match): number {
  return Math.max(m.updatedAt ?? 0, m.createdAt ?? 0, m.finishedAt ?? 0, ...m.hands.map((h) => h.createdAt ?? 0));
}

export function merge(local: Snapshot, cloud: CloudSnapshot, now: number): Snapshot {
  // Кандидаты по каждой партии: сначала локальные — при равном времени они остаются.
  type Candidate = { at: number; match: Match | null };
  const best = new Map<string, Candidate>();
  const offer = (id: string, c: Candidate) => {
    const current = best.get(id);
    if (!current || c.at > current.at) best.set(id, c);
  };
  for (const m of local.matches) offer(m.id, { at: matchStamp(m), match: m });
  for (const [id, at] of Object.entries(local.deleted)) offer(id, { at, match: null });
  for (const m of cloud.matches) offer(m.id, { at: matchStamp(m), match: m });
  for (const [id, at] of Object.entries(cloud.deleted)) offer(id, { at, match: null });

  const matches: Match[] = [];
  const deleted: Record<string, number> = {};
  for (const [id, c] of best) {
    if (c.match) matches.push(c.match);
    else if (now - c.at < TOMBSTONE_TTL) deleted[id] = c.at;
  }
  // В сторе новые партии идут первыми — сохраняем этот порядок.
  matches.sort((a, b) => b.createdAt - a.createdAt);

  // Настройки — целиком, одной записью. Поля, которых в облаке нет (писала старая версия), остаются местными.
  // Облако от версии до разового сброса темы (themeReset меньше местного) не перебивает местные настройки.
  // То же для разового включения «Кто сдаёт следующим» (nextDealerReset) и разового сброса всех настроек (settingsReset).
  const behind = (k: 'themeReset' | 'nextDealerReset' | 'settingsReset') => (cloud.prefs?.settings[k] ?? 0) < (local.prefs.settings[k] ?? 0);
  const cloudBehind = behind('themeReset') || behind('nextDealerReset') || behind('settingsReset');
  const cloudWins = cloud.prefs !== undefined && cloud.prefsAt > local.prefsAt && !cloudBehind;
  return {
    matches,
    deleted,
    prefs: cloudWins
      ? {
          themeId: cloud.prefs!.themeId,
          settings: { ...local.prefs.settings, ...cloud.prefs!.settings },
          defaultRules: { ...local.prefs.defaultRules, ...cloud.prefs!.defaultRules },
        }
      : local.prefs,
    prefsAt: cloudWins ? cloud.prefsAt : local.prefsAt,
  };
}
