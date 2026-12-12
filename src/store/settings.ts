// Настройки приложения, тема и правила по умолчанию. Сохраняются и уходят в облако (settingsAt — для слияния).
import type { Lang } from '../i18n';
import { setEnabled, setUserProps, track } from '../analytics/core';
import { rulesDiff, settingsDiff, snake } from '../analytics/settings';
import { DEFAULT_LEDGER_FORMAT, type DealerStyle, type LedgerAlign, type LedgerFontId, type LedgerFormat, type ScoreHeaderMode } from '../components/ledgerView';
import { type HideableMark, type MarkStyle } from '../components/marks/icons';
import { DEFAULT_PRESET } from '../domain/rules';
import type { SeriesAutoClose } from '../domain/series';
import type { Rules, Stake } from '../domain/types';
import { DEFAULT_THEME_ID, THEME_RESET, type SchemeMode } from '../themes/themes';
import type { Slice } from './state';

/** Номер разового включения «Кто сдаёт следующим» всем. Поднять — включить всем ещё раз. */
export const NEXT_DEALER_RESET = 1;
/** Сохранение без отметки (или со старой) — «Кто сдаёт следующим» включается и ставится отметка. */
export function withNextDealerOn<S extends { showNextDealer?: boolean; nextDealerReset?: number }>(settings: S): S {
  if ((settings.nextDealerReset ?? 0) >= NEXT_DEALER_RESET) return settings;
  return { ...settings, showNextDealer: true, nextDealerReset: NEXT_DEALER_RESET };
}

export interface AppSettings {
  /** Вибрация при записи сдачи. */
  haptics: boolean;
  /** Спрашивать подтверждение перед «Отменить последнюю сдачу». */
  confirmUndo: boolean;
  /** Показывать свою цифровую клавиатуру при вводе сдачи (иначе — системная цифровая). */
  showKeypad?: boolean;
  /** Голосовой ввод сдачи (диктовка с клавиатуры телефона). Не задано — выключен. */
  voiceInput?: boolean;
  /** Ввод сдачи: над «Записать» — счёт партии двумя крупными блоками (сейчас / каким станет). По умолчанию выключено. */
  handScore?: boolean;
  /** «За слово» при вводе сдачи: 'combos' — терцы, полтины, белла по отдельности; 'game' — номер игры (182, 202…). Не задано — комбинациями. */
  wordInput?: 'combos' | 'game';
  /** Полноэкранный режим Telegram (Bot API 8.0+). Не задано — выключен. */
  fullscreen?: boolean;
  /** Не давать экрану гаснуть, пока открыта записка или ввод сдачи незаконченной партии. Не задано — выключено. */
  keepAwake?: boolean;
  /** Пометки в записке: словами или значками (см. components/marks). Не задано — игривые. */
  markStyle?: MarkStyle;
  /** Пометки, которые не показывать в записке (терц, белла…). Не задано — показывать все. */
  hiddenMarks?: HideableMark[];
  /** Формат записки (см. components/Ledger). Не задано — «прибавка над итогом». */
  ledgerFormat?: LedgerFormat;
  /** Шрифт цифр записки (в бумажных форматах не используется). */
  ledgerFont?: LedgerFontId;
  /** Новые сдачи сверху в записке. Не задано — нет (снизу). */
  newestFirst?: boolean;
  /** Помечать в записке, кто сдавал. Не задано — нет. */
  showDealer?: boolean;
  /** Как показывать, кто сдавал. Не задано — не показывать. */
  dealerStyle?: DealerStyle;
  /** Показывать, кто сдаёт следующим: строка следующей сдачи с колодой у сдающих. Не задано — да. */
  showNextDealer?: boolean;
  /** Разовое включение «Кто сдаёт следующим» всем (0.71.0) уже применено. */
  nextDealerReset?: number;
  /** Расположение цифр в записке. Не задано — слева. */
  ledgerAlign?: LedgerAlign;
  /** Последний расчёт, с которым играли, — его предлагаем, когда расчёт включают в новой партии. */
  lastStake?: Stake;
  /** Какой разовый сброс темы уже применён (см. THEME_RESET в themes.ts). */
  themeReset?: number;
  /** Счёт вверху записки: не показывать / обычный / авто / крупный. Не задано — авто. */
  scoreHeader?: ScoreHeaderMode;
  /** Старый тумблер «Счёт вверху» (до 0.30): false читается как «не показывать». */
  showScoreHeader?: boolean;
  /** История сдач свёрнута. Не задано — развёрнута. */
  ledgerCollapsed?: boolean;
  /**
   * Светлая / тёмная схема для любой темы (Оформление). Не задано — «Авто»: как в Telegram (в браузере — как в системе).
   * Сбрасывается в явное 'auto', чтобы сброс дошёл через облако до других устройств.
   */
  colorScheme?: SchemeMode;
  /** Язык интерфейса. Не задано — по языку Telegram. */
  language?: Lang;
  /** Последняя версия, чей «Что нового» пользователь открывал. */
  seenVersion?: string;
  // Серии партий (см. domain/series.ts: resolveSeriesPrefs). Не задано — как до этих настроек.
  /** Серии вообще. Не задано — включены. Выключены — серий нигде нет, но seriesId партий не стираются. */
  seriesEnabled?: boolean;
  /** «Реванш продолжает серию»: есть что продолжать — тумблер «Серия» в новой партии включён сам. Не задано — да. */
  seriesRematch?: boolean;
  /** Серия заканчивается сама через 3 / 6 / 12 / 24 часа без событий или никогда. Не задано — 12. Для новых серий — по умолчанию. */
  seriesAutoClose?: SeriesAutoClose;
  /** Чип серии в записке. Не задано — да. */
  seriesLedgerLine?: boolean;
  /** «Отправлять анонимную статистику» (docs/ANALYTICS.md). Не задано — включено. */
  analytics?: boolean;
}

/** Последний использованный расчёт — в настройках: вместе с ними сохраняется и уходит в облако. */
export const rememberStake = (s: { settings: AppSettings }, stake: Stake | null | undefined) =>
  stake ? { settings: { ...s.settings, lastStake: { ...stake } }, settingsAt: Date.now() } : {};

/** Настройки нового пользователя — к ним же возвращает «Сбросить настройки». */
/** Настройки нового пользователя (выбраны владельцем: прибавка над итогом, цифры по центру, линейные значки,
 *  сдававшие — номером сбоку, полноэкранный режим). У старых сохранений незаданное поле читается как раньше. */
export const defaultSettings = (): AppSettings => ({
  haptics: true,
  confirmUndo: false,
  showKeypad: false,
  markStyle: 'line',
  ledgerFormat: DEFAULT_LEDGER_FORMAT,
  ledgerAlign: 'center',
  dealerStyle: 'number',
  fullscreen: true,
  colorScheme: 'auto',
  themeReset: THEME_RESET,
  showNextDealer: true,
  nextDealerReset: NEXT_DEALER_RESET,
});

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
