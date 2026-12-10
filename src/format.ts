// Форматирование для экранов: даты, склонения, короткие описания правил. Очки здесь не считаем.

import { findPreset } from './domain/rules';
import type { SeriesSummary, SeriesTotal } from './domain/series';
import { matchPrice, stakeMode, type Settlement } from './domain/stake';
import type { Rules, Stake, Team, TeamId } from './domain/types';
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

/** «17 дек» — до какого дня действует приглашение. */
export function formatDate(ts: number): string {
  const { day, month } = dayMonth(ts);
  return `${day} ${month}`;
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

/** Когда была синхронизация: «только что», «Сегодня, 14:05», «Вчера, 09:12», «5 дек, 14:05». */
export function syncedAt(ts: number, now = Date.now()): string {
  if (now - ts < 60_000) return t('только что');
  const d = new Date(ts);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${shortDate(ts, now)}, ${time}`;
}

/** «1 ч 12 мин» / «45 мин». */
export function duration(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  const h = Math.floor(min / 60);
  return h > 0 ? t(`${h} ч ${min % 60} мин`) : t(`${min} мин`);
}

/** Спокойная строка о том, где лежат данные (главная и настройки). server — вошли на сервер: партии синхронизирует он. */
export function storageNote(cloud: 'off' | 'ok' | 'error', server = false): string {
  if (server) return t('Партии сохраняются на этом устройстве и синхронизируются через сервер');
  if (cloud === 'ok') return t('Партии и настройки сохраняются в облаке Telegram');
  if (cloud === 'error') return t('Партии и настройки сохраняются на этом устройстве — облако Telegram пока недоступно');
  return t('Партии и настройки сохраняются на этом устройстве');
}

// ---- Расчёт (игра на интерес). Суммы считает domain/stake.ts, здесь — только слова. ----

export const pointsCount = (n: number) =>
  getLang() === 'uk' ? plural(n, 'очко', 'очки', 'очок') : plural(n, 'очко', 'очка', 'очков');

/** Сумма с валютой: «60 грн», «15,5 грн». */
export function money(sum: number, stake: Pick<Stake, 'currency'>): string {
  // До копеек: хвосты плавающей точки не показываем («63,9», а не «63,900000001»).
  return `${String(Math.round(sum * 100) / 100).replace('.', ',')} ${stake.currency}`.trim();
}

/** «1 грн за 10 очков», «2 грн за очко»; за партию — «100 грн за партию». */
export function stakeRate(stake: Stake): string {
  if (stakeMode(stake) === 'match') return `${money(matchPrice(stake), stake)} ${t('за партию')}`;
  return `${money(stake.amount, stake)} ${stake.perPoints === 1 ? t('за очко') : `${t('за')} ${pointsCount(stake.perPoints)}`}`;
}

/** «марс ×2», «марс +150 грн», «без марса». */
export function stakeMars(stake: Stake): string {
  if (stake.mars === 'double') return `${t('марс')} ×2`;
  if (stake.mars === 'bonus') return `${t('марс')} +${money(stake.marsBonus, stake)}`;
  return t('без марса');
}

/** Расчёт одной строкой: «1 грн за 10 очков · марс ×2», «100 грн за партию · марс ×2». */
export const stakeSummary = (stake: Stake): string => `${stakeRate(stake)} · ${stakeMars(stake)}`;

/** Итог расчёта словами — для экрана итогов и «Поделиться». */
export function settlementText(s: Settlement, stake: Stake, teams: Record<TeamId, Team>) {
  return {
    /** «Вы → Мы: 60 грн» */
    main: `${teams[s.from].name} → ${teams[s.to].name}: ${money(s.total, stake)}`,
    /** «разница 601 · 1 грн за 10 очков = 60 грн · марс ×2»; за партию — «за партию 100 грн · марс ×2 = 200 грн» */
    breakdown:
      s.mode === 'match'
        ? `${t('за партию')} ${money(s.base, stake)}${s.marsExtra > 0 ? ` · ${stakeMars(stake)} = ${money(s.total, stake)}` : ''}`
        : [`${t('разница')} ${s.points}`, `${stakeRate(stake)} = ${money(s.base, stake)}`, ...(s.marsExtra > 0 ? [stakeMars(stake)] : [])].join(' · '),
    /** «по 30 грн с игрока» */
    perPlayer: `${t('по')} ${money(s.perPlayer, stake)} ${t('с игрока')}`,
  };
}

// ---- Серия партий. Счёт и суммы считает domain/series.ts, здесь — только слова. ----

export const matchesCount = (n: number) =>
  getLang() === 'uk' ? plural(n, 'партія', 'партії', 'партій') : plural(n, 'партия', 'партии', 'партий');

/** Счёт серии по партиям: «Мы 3 : 2 Вы». */
export const seriesScore = (s: Pick<SeriesSummary, 'names' | 'wins'>): string =>
  `${s.names[0]} ${s.wins[0]} : ${s.wins[1]} ${s.names[1]}`;

const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_GEN_UK = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];

/** Когда играли серию — «вечер 9 декабря», «утро 10 декабря». Ночь (0–4 ч) — «ночь на 10 декабря». */
export function seriesWhen(ts: number): string {
  const d = new Date(ts);
  const h = d.getHours();
  const uk = getLang() === 'uk';
  const date = `${d.getDate()} ${(uk ? MONTHS_GEN_UK : MONTHS_GEN)[d.getMonth()]}`;
  if (h < 5) return `${uk ? 'ніч на' : 'ночь на'} ${date}`;
  const part = h < 12 ? (uk ? 'ранок' : 'утро') : h < 17 ? (uk ? 'день' : 'день') : uk ? 'вечір' : 'вечер';
  return `${part} ${date}`;
}

/** Через сколько серия заканчивается сама — подпись настройки: «12 ч», «никогда». */
export const seriesAutoCloseTitle = (hours: number | 'never'): string => (hours === 'never' ? t('никогда') : t(`${hours} ч`));

/** Строка общего расчёта серии в одной валюте. */
export function seriesTotalText(total: SeriesTotal, names: readonly [string, string]) {
  if (total.from === null || total.to === null) {
    // Выиграли поровну — платить некому.
    return { main: `${names[0]} — ${names[1]}: ${t('в расчёте')}${total.currency ? ` (${total.currency})` : ''}`, perPlayer: '' };
  }
  return {
    /** «Вы → Мы: 140 грн» */
    main: `${names[total.from]} → ${names[total.to]}: ${money(total.amount, total)}`,
    /** «по 70 грн с игрока» */
    perPlayer: `${t('по')} ${money(total.perPlayer, total)} ${t('с игрока')}`,
  };
}

// ---- Круговая. Таблицу и суммы считает domain/roundRobin.ts, здесь — только слова. ----

/** Сумма со знаком: «+50 грн», «−16,5 грн», «0 грн». */
export function signedMoney(amount: number, currency: string): string {
  const sign = amount > 0 ? '+' : amount < 0 ? '−' : '';
  return `${sign}${money(Math.abs(amount), { currency })}`;
}

/** Разница очков со знаком: «+324», «−162», «0». */
export const signedPoints = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** Перевод между игроками: «Дима → Вася: 50 грн». */
export const debtText = (d: { from: number; to: number; amount: number; currency: string }, players: readonly string[]): string =>
  `${players[d.from]} → ${players[d.to]}: ${money(d.amount, d)}`;

/** Подпись круговой: «Круговая · партия 3 · лидер Вася» (лидера нет — без него). */
export function roundRobinLine(no: number, leader: string | null): string {
  return leader ? t(`Круговая · партия ${no} · лидер ${leader}`) : t(`Круговая · партия ${no}`);
}
