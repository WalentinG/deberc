// Настройки приложения: тип, значения нового пользователя и «не задано». Без стора и аналитики — лист зависимостей,
// его читают и срез стора (settings.ts), и аналитика (analytics/settings.ts).
//
// Новая настройка:
//   простая (тумблер / выбор без своей логики) — поле в AppSettings + строка в UNSET_SETTINGS + строка на экране
//     настроек (ToggleRow в SettingsScreen); в аналитику попадает сама;
//   со своей логикой чтения (вид записки, серии) — поле в AppSettings + resolve* рядом с логикой + строка в
//     analytics/settings.ts: SETTING_VALUES (TypeScript не соберёт без неё).
import type { Lang } from '../i18n';
import { DEFAULT_LEDGER_FORMAT, type DealBarStyle, type DealerStyle, type LedgerAlign, type LedgerFontId, type LedgerFormat, type ScoreHeaderMode } from '../components/ledgerView';
import { type HideableMark, type MarkStyle } from '../components/marks/icons';
import type { SeriesAutoClose } from '../domain/series';
import { DEFAULT_PRESET } from '../domain/rules';
import type { Rules, Stake } from '../domain/types';
import { DEFAULT_THEME_ID, THEME_RESET, type SchemeMode } from '../themes/themes';

/** Номер разового включения «Кто сдаёт следующим» всем. Поднять — включить всем ещё раз. */
export const NEXT_DEALER_RESET = 1;
/** Сохранение без отметки (или со старой) — «Кто сдаёт следующим» включается и ставится отметка. */
export function withNextDealerOn<S extends { showNextDealer?: boolean; nextDealerReset?: number }>(settings: S): S {
  if ((settings.nextDealerReset ?? 0) >= NEXT_DEALER_RESET) return settings;
  return { ...settings, showNextDealer: true, nextDealerReset: NEXT_DEALER_RESET };
}

/**
 * Номер разового сброса ВСЕХ настроек к значениям нового пользователя (0.84.0: владелец выбрал новый набор и
 * попросил проставить его всем). Сохранения и облако с меньшим номером сбрасываются один раз; дальше выбор игрока
 * сохраняется. Поднять — сбросить всем ещё раз.
 */
export const SETTINGS_RESET = 1;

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
  /** Какой разовый сброс всех настроек уже применён (см. SETTINGS_RESET). */
  settingsReset?: number;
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
  /** Строка над запиской: со штрихами сдач или спокойная. Не задано — со штрихами. */
  dealBar?: DealBarStyle;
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

/** Настройки нового пользователя — к ним же возвращают «Сбросить настройки» и разовый сброс SETTINGS_RESET.
 *  Набор выбран владельцем (0.84.0): ввод сдачи номером игры, своя клавиатура, игривые значки, шрифт Neucha,
 *  цифры по центру, сдававшие — номером сбоку, полный экран, экран не гаснет, серии выключены.
 *  Тема — DEFAULT_THEME_ID («Как в Telegram»). У старых сохранений незаданное поле читается как раньше. */
export const defaultSettings = (): AppSettings => ({
  haptics: true,
  confirmUndo: false,
  showKeypad: true,
  wordInput: 'game',
  markStyle: 'playful',
  ledgerFormat: DEFAULT_LEDGER_FORMAT,
  ledgerFont: 'neucha',
  ledgerAlign: 'center',
  dealerStyle: 'number',
  fullscreen: true,
  keepAwake: true,
  seriesEnabled: false,
  colorScheme: 'auto',
  themeReset: THEME_RESET,
  showNextDealer: true,
  nextDealerReset: NEXT_DEALER_RESET,
  settingsReset: SETTINGS_RESET,
});

interface Prefs {
  themeId: string;
  settings: AppSettings;
  defaultRules: Rules;
}

/**
 * Всё к значениям нового пользователя: вид записки, оформление, правила по умолчанию. Язык, «Что нового», последний
 * расчёт и выбор про статистику — не настройки вида: их не трогаем.
 */
export function freshPrefs(settings: AppSettings): Prefs {
  return {
    settings: {
      ...defaultSettings(),
      ...(settings.language !== undefined ? { language: settings.language } : {}),
      ...(settings.seenVersion !== undefined ? { seenVersion: settings.seenVersion } : {}),
      ...(settings.lastStake !== undefined ? { lastStake: settings.lastStake } : {}),
      ...(settings.analytics !== undefined ? { analytics: settings.analytics } : {}),
    },
    themeId: DEFAULT_THEME_ID,
    defaultRules: { ...DEFAULT_PRESET.rules },
  };
}

/** Сохранение без отметки SETTINGS_RESET (или со старой) — разово получает настройки нового пользователя. */
export function withSettingsReset<P extends Prefs>(prefs: P): P {
  if ((prefs.settings?.settingsReset ?? 0) >= SETTINGS_RESET) return prefs;
  return { ...prefs, ...freshPrefs(prefs.settings ?? ({} as AppSettings)) };
}

/**
 * Простые настройки: какое значение действует, когда поле не задано (старые сохранения; у нового пользователя —
 * defaultSettings выше). Читать через setting(settings, 'ключ'), а не `?? false` по месту.
 */
export const UNSET_SETTINGS = {
  haptics: true,
  confirmUndo: false,
  showKeypad: false,
  voiceInput: false,
  handScore: false,
  wordInput: 'combos',
  fullscreen: false,
  keepAwake: false,
  ledgerCollapsed: false,
  analytics: true,
} as const satisfies Partial<AppSettings>;

export type SimpleSetting = keyof typeof UNSET_SETTINGS;
/** Простые настройки-тумблеры. */
export type ToggleSetting = { [K in SimpleSetting]: (typeof UNSET_SETTINGS)[K] extends boolean ? K : never }[SimpleSetting];

/** Действующее значение простой настройки (с подстановкой «не задано»). */
export function setting<K extends SimpleSetting>(settings: AppSettings, key: K): NonNullable<AppSettings[K]> {
  return (settings[key] ?? UNSET_SETTINGS[key]) as NonNullable<AppSettings[K]>;
}
