// Настройки приложения, тема и правила по умолчанию. Сохраняются и уходят в облако (settingsAt — для слияния).
import { setEnabled, setUserProps, track } from '../analytics/core';
import { rulesDiff, settingsDiff, snake } from '../analytics/settings';
import { DEFAULT_PRESET } from '../domain/rules';
import type { Rules, Stake } from '../domain/types';
import { DEFAULT_THEME_ID } from '../themes/themes';
import { defaultSettings, type AppSettings } from './appSettings';
import type { Slice } from './state';

/** Последний использованный расчёт — в настройках: вместе с ними сохраняется и уходит в облако. */
export const rememberStake = (s: { settings: AppSettings }, stake: Stake | null | undefined) =>
  stake ? { settings: { ...s.settings, lastStake: { ...stake } }, settingsAt: Date.now() } : {};

export interface SettingsSlice {
  /** Когда меняли тему, настройки или правила по умолчанию — для слияния с облаком. */
  settingsAt?: number;
  themeId: string;
  settings: AppSettings;
  /** Правила, с которыми создаётся новая партия. */
  defaultRules: Rules;
  setDefaultRules(rules: Rules): void;
  patchSettings(patch: Partial<AppSettings>): void;
  setTheme(id: string): void;
  /** Вернуть вид записки, оформление и правила по умолчанию к исходным (партии, язык и расчёт не трогаем). */
  resetSettings(): void;
}

export const createSettings: Slice<SettingsSlice> = (set, get) => ({
  themeId: DEFAULT_THEME_ID,
  settings: defaultSettings(),
  defaultRules: { ...DEFAULT_PRESET.rules },
  setDefaultRules: (defaultRules) => {
    const changes = rulesDiff(get().defaultRules, defaultRules);
    set({ defaultRules, settingsAt: Date.now() });
    for (const c of changes) track('default_rule_changed', c);
    if (changes.length) setUserProps(Object.fromEntries(changes.map((c) => ['rules_' + c.key, c.value])));
  },
  // Любая настройка — событие setting_changed и свойство пользователя (новые настройки считаются сами, см. analytics/settings.ts).
  patchSettings: (patch) => {
    const prev = get().settings;
    const next = { ...prev, ...patch };
    // Выключили статистику — отправка останавливается до записи в стор (последнего события не будет).
    if (next.analytics === false) setEnabled(false);
    set({ settings: next, settingsAt: Date.now() });
    if (next.analytics !== false) setEnabled(true);
    const changes = settingsDiff(prev, next, Object.keys(patch));
    for (const c of changes) track('setting_changed', { key: snake(c.key), value: c.value, from: c.from });
    if (changes.length) setUserProps(Object.fromEntries(changes.map((c) => ['s_' + snake(c.key), c.value])));
  },
  resetSettings: () => {
    track('settings_reset');
    set((s) => ({
      // Язык, «Что нового», последний расчёт и выбор про статистику — не настройки вида: их не трогаем. Партии тоже.
      settings: {
        ...defaultSettings(),
        language: s.settings.language,
        seenVersion: s.settings.seenVersion,
        lastStake: s.settings.lastStake,
        ...(s.settings.analytics !== undefined ? { analytics: s.settings.analytics } : {}),
      },
      themeId: DEFAULT_THEME_ID,
      defaultRules: { ...DEFAULT_PRESET.rules },
      settingsAt: Date.now(),
    }));
  },
  setTheme: (themeId) => {
    const from = get().themeId;
    set({ themeId, settingsAt: Date.now() });
    if (from !== themeId) {
      track('setting_changed', { key: 'theme', value: themeId, from });
      setUserProps({ s_theme: themeId });
    }
  },
});
