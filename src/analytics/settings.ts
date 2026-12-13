// Настройки → аналитика: снимок ВСЕХ настроек свойствами пользователя и события `setting_changed`.
//
// SETTING_VALUES — по строке на каждую настройку AppSettings со своей логикой чтения (Record по ключам: новая
// настройка без строки здесь не соберётся — TypeScript напомнит); простые берутся из UNSET_SETTINGS сами. Значение — действующее (с учётом «не задано — …»), а не сырое.

import { resolveLedgerView, resolveScoreHeader, resolveDealBar } from '../components/ledgerView';
import { findPreset } from '../domain/rules';
import { resolveSeriesPrefs } from '../domain/series';
import type { Rules } from '../domain/types';
import { setting, UNSET_SETTINGS, type AppSettings, type SimpleSetting } from '../store/appSettings';
import type { PropValue, Props } from './core';

/** Служебные поля настроек: не настройки игрока — не отслеживаем. */
export const INTERNAL_SETTINGS = ['lastStake', 'themeReset', 'nextDealerReset', 'settingsReset', 'seenVersion', 'showScoreHeader', 'showDealer'] as const;
type InternalKey = (typeof INTERNAL_SETTINGS)[number];
export type TrackedSettingKey = Exclude<keyof AppSettings, InternalKey>;

const isInternal = (k: string): k is InternalKey => (INTERNAL_SETTINGS as readonly string[]).includes(k);

/** Простые настройки (UNSET_SETTINGS в store/appSettings.ts) читаются одинаково — новые попадают сюда сами. */
const SIMPLE_VALUES = Object.fromEntries(
  (Object.keys(UNSET_SETTINGS) as SimpleSetting[]).map((key) => [key, (s: AppSettings) => setting(s, key)]),
) as Record<SimpleSetting, (s: AppSettings) => PropValue>;

/** Действующее значение каждой настройки (с подстановкой «не задано»). */
export const SETTING_VALUES: Record<TrackedSettingKey, (s: AppSettings) => PropValue> = {
  ...SIMPLE_VALUES,
  markStyle: (s) => resolveLedgerView(s).markStyle,
  hiddenMarks: (s) => (Array.isArray(s.hiddenMarks) && s.hiddenMarks.length ? [...s.hiddenMarks].sort().join(',') : 'none'),
  ledgerFormat: (s) => resolveLedgerView(s).format,
  ledgerFont: (s) => resolveLedgerView(s).font.id,
  newestFirst: (s) => resolveLedgerView(s).newestFirst,
  dealerStyle: (s) => resolveLedgerView(s).dealerStyle,
  showNextDealer: (s) => resolveLedgerView(s).nextDealer,
  ledgerAlign: (s) => resolveLedgerView(s).align,
  scoreHeader: (s) => resolveScoreHeader(s),
  dealBar: (s) => resolveDealBar(s),
  colorScheme: (s) => s.colorScheme ?? 'auto',
  language: (s) => s.language ?? 'auto',
  seriesEnabled: (s) => resolveSeriesPrefs(s).enabled,
  seriesRematch: (s) => resolveSeriesPrefs(s).rematch,
  seriesAutoClose: (s) => String(resolveSeriesPrefs(s).autoClose),
  seriesLedgerLine: (s) => resolveSeriesPrefs(s).ledgerLine,
};

/** ledgerFormat → ledger_format. */
export const snake = (key: string): string => key.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());

/** Свойства пользователя: каждая настройка отдельным свойством `s_<настройка>`, тема и правила по умолчанию. */
export function settingsSnapshot(settings: AppSettings, themeId: string, defaultRules: Rules): Props {
  const out: Props = {};
  for (const [key, read] of Object.entries(SETTING_VALUES) as [TrackedSettingKey, (s: AppSettings) => PropValue][]) {
    out['s_' + snake(key)] = read(settings);
  }
  out.s_theme = themeId;
  Object.assign(out, rulesProps(defaultRules, 'rules_'));
  return out;
}

/** Правила плоскими свойствами (пресет, цель, штрафы). */
export function rulesProps(rules: Rules, prefix = ''): Props {
  return {
    [prefix + 'preset']: findPreset(rules)?.id.replace(/-\d+$/, '') ?? 'custom',
    [prefix + 'target']: rules.target,
    [prefix + 'bait_penalty_from']: rules.baitPenaltyFrom,
    [prefix + 'bait_penalty']: rules.baitPenalty,
    [prefix + 'ski_penalty']: rules.skiPenalty,
    [prefix + 'hanging']: rules.hanging ?? 'carry',
    [prefix + 'hundred']: rules.hundred ?? false,
    [prefix + 'manual_penalty']: rules.manualPenalty ?? 100,
  };
}

/** Что изменилось в настройках: ключ, новое и прежнее действующее значение. Служебные поля пропускаем. */
export function settingsDiff(prev: AppSettings, next: AppSettings, keys: readonly string[]): { key: TrackedSettingKey; value: PropValue; from: PropValue }[] {
  const out: { key: TrackedSettingKey; value: PropValue; from: PropValue }[] = [];
  for (const k of keys) {
    if (isInternal(k) || !(k in SETTING_VALUES)) continue;
    const key = k as TrackedSettingKey;
    const read = SETTING_VALUES[key];
    const value = read(next);
    const from = read(prev);
    if (value !== from) out.push({ key, value, from });
  }
  return out;
}

/** Что изменилось в правилах по умолчанию. */
export function rulesDiff(prev: Rules, next: Rules): { key: string; value: PropValue; from: PropValue }[] {
  const a = rulesProps(prev);
  const b = rulesProps(next);
  return Object.keys(b)
    .filter((k) => a[k] !== b[k])
    .map((k) => ({ key: k, value: b[k]!, from: a[k]! }));
}
