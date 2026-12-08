// Форматирование для экранов: даты, склонения, короткие описания правил. Очки здесь не считаем.

import { findPreset } from './domain/rules';
import type { Rules } from './domain/types';

/** Имя пресета правил: «Клабор», «Харьков» или «Свои». */
export function presetName(rules: Rules): string {
  return findPreset(rules)?.shortTitle ?? 'Свои';
}

/** Короткая выжимка правил чипами — для экрана «Новая партия». */
export function ruleChips(rules: Rules): string[] {
  const chips = [
    `лыжа −${rules.skiPenalty}`,
    `${rules.baitPenaltyFrom}-й бэйт −${rules.baitPenalty}`,
    'висяк — победителю',
    'белла — взявшим',
  ];
  if (rules.burnAt !== null) chips.push(`сгорание на ${rules.burnAt}`);
  return chips;
}

/** 1 сдача, 2 сдачи, 5 сдач. */
export function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const dd = n % 100;
  const word = d === 1 && dd !== 11 ? one : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many;
  return `${n} ${word}`;
}

export const handsCount = (n: number) => plural(n, 'сдача', 'сдачи', 'сдач');

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

export function dayMonth(ts: number): { day: number; month: string } {
  const d = new Date(ts);
  return { day: d.getDate(), month: MONTHS[d.getMonth()]! };
}

/** «Сегодня», «Вчера» или «5 дек». */
export function shortDate(ts: number, now = Date.now()): string {
  const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((startOfDay(now) - startOfDay(ts)) / 86_400_000);
  if (days === 0) return 'Сегодня';
  if (days === 1) return 'Вчера';
  const { day, month } = dayMonth(ts);
  return `${day} ${month}`;
}

/** «1 ч 12 мин» / «45 мин». */
export function duration(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  const h = Math.floor(min / 60);
  return h > 0 ? `${h} ч ${min % 60} мин` : `${min} мин`;
}
