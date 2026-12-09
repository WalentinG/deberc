// Форматирование для экранов: даты, склонения, короткие описания правил. Очки здесь не считаем.

import { findPreset } from './domain/rules';
import type { Rules } from './domain/types';
import { getLang, t } from './i18n';

/** Имя пресета правил: «Клабор», «Харьков» или «Свои». */
export function presetName(rules: Rules): string {
  return t(findPreset(rules)?.shortTitle ?? 'Свои');
}

/** Короткая выжимка правил чипами — для экрана «Новая партия». */
export function ruleChips(rules: Rules): string[] {
  const chips = [
    `лыжа −${rules.skiPenalty}`,
    `${rules.baitPenaltyFrom}-й бэйт −${rules.baitPenalty}`,
    'висяк — победителю',
    'белла — взявшим',
  ];
  return chips.map(t);
}

/** 1 сдача, 2 сдачи, 5 сдач. */
export function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const dd = n % 100;
  const word = d === 1 && dd !== 11 ? one : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many;
  return `${n} ${word}`;
}

export const handsCount = (n: number) =>
  getLang() === 'uk' ? plural(n, 'роздача', 'роздачі', 'роздач') : plural(n, 'сдача', 'сдачи', 'сдач');

// Счётчики для строки статистики в «Поделиться»: «2 бэйта, 5 терцев, 1 белла».
export const baitsCount = (n: number) =>
  getLang() === 'uk' ? plural(n, 'бейт', 'бейти', 'бейтів') : plural(n, 'бэйт', 'бэйта', 'бэйтов');
export const terzesCount = (n: number) =>
  getLang() === 'uk' ? plural(n, 'терц', 'терци', 'терців') : plural(n, 'терц', 'терца', 'терцев');
export const bellasCount = (n: number) =>
  getLang() === 'uk' ? plural(n, 'бела', 'бели', 'бел') : plural(n, 'белла', 'беллы', 'белл');

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MONTHS_UK = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];

export function dayMonth(ts: number): { day: number; month: string } {
  const d = new Date(ts);
  return { day: d.getDate(), month: (getLang() === 'uk' ? MONTHS_UK : MONTHS)[d.getMonth()]! };
}

/** «Сегодня», «Вчера» или «5 дек». */
export function shortDate(ts: number, now = Date.now()): string {
  const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((startOfDay(now) - startOfDay(ts)) / 86_400_000);
  if (days === 0) return t('Сегодня');
  if (days === 1) return t('Вчера');
  const { day, month } = dayMonth(ts);
  return `${day} ${month}`;
}

/** «1 ч 12 мин» / «45 мин». */
export function duration(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  const h = Math.floor(min / 60);
  return h > 0 ? t(`${h} ч ${min % 60} мин`) : t(`${min} мин`);
}

/** Спокойная строка о том, где лежат данные (главная и настройки). */
export function storageNote(cloud: 'off' | 'ok' | 'error'): string {
  if (cloud === 'ok') return t('Партии и настройки сохраняются в облаке Telegram');
  if (cloud === 'error') return t('Партии и настройки сохраняются на этом устройстве — облако Telegram пока недоступно');
  return t('Партии и настройки сохраняются на этом устройстве');
}
