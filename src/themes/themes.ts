// Темы оформления через токены (CSS-переменные --dn-*).
// Компоненты используют ТОЛЬКО токены, никаких хардкод-цветов — так новая тема = новый объект здесь.

/** Полный набор токенов. Имя `accentSoft` превращается в переменную `--dn-accent-soft`. */
export type ThemeTokens = {
  /** Фон экрана. */
  bg: string;
  /** Фон карточек, кнопок, клавиш. */
  surface: string;
  /** Фон полей ввода и подсвеченной строки внутри карточки. */
  surfaceAlt: string;
  text: string;
  /** Второстепенный текст и подписи. */
  hint: string;
  /** Неактивные элементы: пустые точки бэйтов, выключенный тумблер, шевроны. */
  muted: string;
  accent: string;
  accentText: string;
  /** Мягкая подложка акцента: бэйджи, теги комбинаций, клавиши C и ⌫. */
  accentSoft: string;
  /** Рамка карточек и кнопок. */
  border: string;
  /** Разделитель строк внутри карточки. */
  separator: string;
  /** Подложка сегмент-контрола и полосы прогресса, нейтральный бэйдж. */
  track: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  teamA: string;
  teamB: string;
};

/** Минимум, который задает тема; остальное достраивает deriveTokens. */
export type BaseTokens = Pick<ThemeTokens, 'bg' | 'surface' | 'text' | 'hint' | 'accent' | 'accentText'> &
  Partial<ThemeTokens>;

/**
 * Декор темы — класс `theme-<decor>` на <html>. По нему CSS показывает декоративные элементы (шапочки, гирлянду),
 * а `ThemeDecor` в App рисует снег. Компоненты про конкретные темы не знают. Новый декор — новое значение здесь
 * и src/styles/themes.css.
 */
export type ThemeDecor = 'newyear';

/** Шрифты темы: цифры счета и записки, заголовки. Подгружаются только когда тема выбрана. */
export interface ThemeFonts {
  /** CSS font-family цифр (`--dn-font-num`): крупный счет; записка и картинка — если в «Шрифте» оставлен «Системный». */
  num?: string;
  /** CSS font-family заголовков (`--dn-font-head`): названия пар, заголовок экрана. */
  head?: string;
  /** Ссылки на CSS Google Fonts (css2). */
  links?: string[];
}

export interface Theme {
  id: string;
  title: string;
  /**
   * null — токены берутся из themeParams Telegram (тема «Как в Telegram»;
   * с `overTelegram` — поверх них, как «Новогодняя»).
   */
  tokens: ThemeTokens | null;
  /** Тема поверх цветов Telegram: подправляет токены светлой/темной схемы (акценты и т. п.). */
  overTelegram?: (base: ThemeTokens, scheme: 'light' | 'dark') => ThemeTokens;
  /** Превью на экране «Оформление»; чего нет — рисуется текущими токенами. null — целиком текущими. */
  preview: { bg?: string; text?: string; accent?: string } | null;
  /** Тема показана в списке, но еще не готова. */
  comingSoon?: boolean;
  /** Схема темы со своими цветами (для статус-бара и проверки контраста). У тем поверх Telegram — как в Telegram. */
  scheme?: 'light' | 'dark';
  fonts?: ThemeFonts;
  decor?: ThemeDecor;
  /** Свои CSS-переменные декора (`--dn-decor-*`), например цвета елочки и снеговика. Можно свой набор для светлой/темной схемы. */
  vars?: Record<string, string> | ((scheme: 'light' | 'dark') => Record<string, string>);
}

/** Смешивает два hex-цвета: t = 0 → a, t = 1 → b. Если цвет не hex — возвращает a как есть. */
export function mix(a: string, b: string, t: number): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) return a;
  const ch = pa.map((v, i) => Math.round(v + (pb[i]! - v) * t));
  return '#' + ch.map((v) => v.toString(16).padStart(2, '0')).join('');
}

function parseHex(color: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return null;
  const hex = m[1]!.length === 3 ? m[1]!.replace(/./g, (c) => c + c) : m[1]!;
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

/** Достраивает производные токены (мягкие подложки, рамки) из базовых цветов темы. */
export function deriveTokens(base: BaseTokens): ThemeTokens {
  const { bg, surface, text, hint, accent, accentText } = base;
  const danger = base.danger ?? '#d0342c';
  const success = base.success ?? '#1e7f37';
  const warning = base.warning ?? '#8a5a00';
  return {
    bg,
    surface,
    text,
    hint,
    accent,
    accentText,
    surfaceAlt: base.surfaceAlt ?? mix(surface, bg, 0.5),
    muted: base.muted ?? mix(hint, surface, 0.5),
    accentSoft: base.accentSoft ?? mix(surface, accent, 0.14),
    border: base.border ?? mix(surface, text, 0.14),
    separator: base.separator ?? mix(surface, text, 0.08),
    track: base.track ?? mix(bg, text, 0.08),
    danger,
    dangerSoft: base.dangerSoft ?? mix(surface, danger, 0.14),
    success,
    successSoft: base.successSoft ?? mix(surface, success, 0.14),
    warning,
    warningSoft: base.warningSoft ?? mix(surface, warning, 0.16),
    teamA: base.teamA ?? accent,
    teamB: base.teamB ?? mix(hint, surface, 0.25),
  };
}

/** «Как в Telegram»: следует за темой Telegram, с фолбэком для браузера. */
export const TELEGRAM_THEME_ID = 'telegram';
/** Тема по умолчанию (новая установка и «Сбросить настройки»): «Как в Telegram». */
export const DEFAULT_THEME_ID = TELEGRAM_THEME_ID;
/**
 * Номер разового сброса темы на тему по умолчанию. Сохранения и облако с меньшим номером (`settings.themeReset`)
 * получают тему по умолчанию один раз; дальше выбор игрока сохраняется. Поднять — сбросить тему всем еще раз.
 */
export const THEME_RESET = 1;

/** Заготовка темы из макета: пока только превью. TODO: подобрать полные токены и убрать comingSoon. */
/** «Новогодняя»: цвета Telegram, акценты — мягкие красный, зеленый, золотой. */
const newYearTokens = (base: ThemeTokens, scheme: 'light' | 'dark'): ThemeTokens => {
  const dark = scheme === 'dark';
  const accent = dark ? '#e8776c' : '#b23a30';
  const success = dark ? '#74d08a' : '#2b7a3d';
  return {
    ...base,
    accent,
    accentText: dark ? '#1c1012' : '#ffffff',
    accentSoft: mix(base.surface, accent, dark ? 0.14 : 0.12),
    success,
    successSoft: mix(base.surface, success, dark ? 0.2 : 0.12),
    warning: dark ? '#e9c463' : '#8a6200',
    warningSoft: mix(base.surface, dark ? '#e9c463' : '#c9a227', dark ? 0.2 : 0.16),
    // Красный «опасного» чуть глубже, чем у Telegram: мягкая подложка рядом с красным акцентом остается читаемой.
    ...(dark ? {} : { danger: '#b0261f', dangerSoft: mix(base.surface, '#b0261f', 0.12) }),
    teamA: accent,
    teamB: dark ? '#5fae74' : '#3d8a52',
  };
};

export const THEMES: Theme[] = [
  { id: TELEGRAM_THEME_ID, title: 'Как в Telegram', tokens: null, preview: null },
  {
    id: 'newyear',
    title: 'Новогодняя',
    tokens: null,
    overTelegram: newYearTokens,
    preview: { accent: '#b23a30' },
    decor: 'newyear',
    vars: (scheme) =>
      scheme === 'dark'
        ? {
            '--dn-decor-red': '#d9534a',
            '--dn-decor-fur': '#f4f1ea',
            '--dn-decor-fur-edge': '#c9c2b6',
            '--dn-decor-green': '#3f8f55',
            '--dn-decor-gold': '#e2b84d',
            '--dn-decor-snow': '#ffffff',
          }
        : {
            '--dn-decor-red': '#c8463d',
            '--dn-decor-fur': '#ffffff',
            '--dn-decor-fur-edge': '#d6cfc4',
            '--dn-decor-green': '#2f7d45',
            '--dn-decor-gold': '#d4a72c',
            '--dn-decor-snow': '#8fb3dd',
          },
  },
];

/** Тема, которую можно показать: готовая и известная. Иначе (старая «felt», «скоро», мусор) — «Как в Telegram». */
export function activeTheme(themeId: string | undefined | null): Theme {
  return THEMES.find((t) => t.id === themeId && !t.comingSoon) ?? THEMES[0]!;
}

/** Разовый сброс темы: сохранение без отметки `themeReset` (или со старой) — тема по умолчанию и отметка. */
export function withThemeReset<P extends { themeId: string; settings: { themeReset?: number } }>(prefs: P): P {
  if ((prefs.settings.themeReset ?? 0) >= THEME_RESET) return prefs;
  return { ...prefs, themeId: DEFAULT_THEME_ID, settings: { ...prefs.settings, themeReset: THEME_RESET } };
}

/** id для сохранения: удаленные и неготовые темы (например, «Зеленое сукно» — 'felt') читаются как тема по умолчанию. */
export function knownThemeId(themeId: unknown): string {
  return activeTheme(typeof themeId === 'string' ? themeId : null).id;
}


/** Светлая тема из дизайн-макета — фолбэк для браузера и основа для Telegram. */
const FALLBACK_LIGHT: ThemeTokens = {
  bg: '#f1f2f6',
  surface: '#ffffff',
  surfaceAlt: '#f7f8fa',
  text: '#111418',
  hint: '#5b6470',
  muted: '#c9ced6',
  accent: '#2481cc',
  accentText: '#ffffff',
  accentSoft: '#e6eff8',
  border: '#dde1e7',
  separator: '#edeff3',
  track: '#e4e7ec',
  danger: '#d0342c',
  dangerSoft: '#fbebeb',
  success: '#1e7f37',
  successSoft: '#e8f5ec',
  warning: '#8a5a00',
  warningSoft: '#fff4e0',
  teamA: '#2481cc',
  teamB: '#8a94a3',
};

const FALLBACK_DARK: ThemeTokens = deriveTokens({
  bg: '#0f0f10',
  surface: '#1c1c1e',
  text: '#ffffff',
  hint: '#98989e',
  accent: '#5ea9f0',
  accentText: '#ffffff',
  danger: '#ff6b61',
  success: '#5ccf74',
  warning: '#f2c66d',
});

/** Собирает токены темы Telegram из themeParams; чего нет в themeParams — достраивается. */
export function telegramTokens(
  params: Record<string, string | undefined> | undefined,
  scheme: 'light' | 'dark',
): ThemeTokens {
  const fb = scheme === 'dark' ? FALLBACK_DARK : FALLBACK_LIGHT;
  if (!params || Object.keys(params).length === 0) return fb;
  return deriveTokens({
    bg: params.secondary_bg_color ?? fb.bg,
    surface: params.section_bg_color ?? params.bg_color ?? fb.surface,
    text: params.text_color ?? fb.text,
    hint: params.hint_color ?? fb.hint,
    accent: params.button_color ?? fb.accent,
    accentText: params.button_text_color ?? fb.accentText,
    danger: params.destructive_text_color ?? fb.danger,
    success: fb.success,
    warning: fb.warning,
  });
}

/** Токены темы для схемы Telegram (светлой/темной) и ее themeParams. */
export function themeTokens(
  theme: Theme,
  params: Record<string, string | undefined> | undefined,
  scheme: 'light' | 'dark',
): ThemeTokens {
  if (theme.tokens) return theme.tokens;
  const base = telegramTokens(params, scheme);
  return theme.overTelegram ? theme.overTelegram(base, scheme) : base;
}

/** Режим светлой/темной схемы (Настройки → Оформление): «Авто» — как в Telegram (в браузере — как в системе). */
export type SchemeMode = 'auto' | 'light' | 'dark';
export type Scheme = 'light' | 'dark';

/** Порядок в переключателе: Светлая · Темная · Авто (как на телефоне). */
export const SCHEME_MODES: { id: SchemeMode; title: string }[] = [
  { id: 'light', title: 'Светлая' },
  { id: 'dark', title: 'Темная' },
  { id: 'auto', title: 'Авто' },
];

/** Сохраненное значение режима; неизвестное и незаданное — «Авто». */
export function knownSchemeMode(mode: unknown): SchemeMode {
  return mode === 'light' || mode === 'dark' ? mode : 'auto';
}

/** Схема, в которой рисуем: «Авто» — схема Telegram (системы), иначе выбранная. */
export function resolveScheme(mode: SchemeMode | undefined, systemScheme: Scheme): Scheme {
  const m = knownSchemeMode(mode);
  return m === 'auto' ? systemScheme : m;
}

/**
 * Схема и токены темы с учетом режима. themeParams Telegram берем, только если выбранная схема совпадает со схемой
 * Telegram: иначе (Telegram светлый, а выбрана «Темная») — встроенный набор этой схемы, поверх него — акценты темы.
 */
export function resolveTheme(
  theme: Theme,
  mode: SchemeMode | undefined,
  telegram: { params: Record<string, string | undefined> | undefined; scheme: Scheme },
): { scheme: Scheme; tokens: ThemeTokens } {
  const scheme = resolveScheme(mode, telegram.scheme);
  const params = scheme === telegram.scheme ? telegram.params : undefined;
  return { scheme: theme.scheme ?? scheme, tokens: themeTokens(theme, params, scheme) };
}

/** CSS-переменные декора темы для схемы. */
export function themeVars(theme: Theme, scheme: 'light' | 'dark'): Record<string, string> {
  if (!theme.vars) return {};
  return typeof theme.vars === 'function' ? theme.vars(scheme) : theme.vars;
}

/** Классы «характера» темы на <html>: theme-<decor>. */
export function themeClasses(theme: Theme): string[] {
  return theme.decor ? [`theme-${theme.decor}`] : [];
}

const THEME_CLASS = /^theme-/;

/**
 * Применяет тему целиком: токены, переменные декора и шрифтов, классы на <html>, ссылки на шрифты.
 * Все от прошлой темы (ее классы и переменные --dn-decor-* / --dn-font-*) снимается.
 */
export function applyTheme(theme: Theme, tokens: ThemeTokens, scheme: 'light' | 'dark'): void {
  applyTokens(tokens);
  const root = document.documentElement;
  for (let i = root.style.length - 1; i >= 0; i--) {
    const prop = root.style.item(i);
    if (prop.startsWith('--dn-decor-') || prop.startsWith('--dn-font-')) root.style.removeProperty(prop);
  }
  for (const [key, value] of Object.entries(themeVars(theme, scheme))) root.style.setProperty(key, value);
  if (theme.fonts?.num) root.style.setProperty('--dn-font-num', theme.fonts.num);
  if (theme.fonts?.head) root.style.setProperty('--dn-font-head', theme.fonts.head);
  for (const cls of [...root.classList]) if (THEME_CLASS.test(cls)) root.classList.remove(cls);
  root.classList.add(...themeClasses(theme));
  for (const href of theme.fonts?.links ?? []) loadStylesheet(href);
  // Системные элементы (полосы прокрутки, поля ввода) — в той же схеме, что и приложение.
  root.style.colorScheme = scheme;
}

/** Подключает CSS шрифта один раз (по адресу). */
function loadStylesheet(href: string): void {
  const id = `font-theme-${href.replace(/[^a-z0-9]+/gi, '-').slice(-60)}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}

/** Контраст двух hex-цветов по WCAG (1…21). Не-hex — 1. */
export function contrast(a: string, b: string): number {
  const lum = (c: string) => {
    const rgb = parseHex(c);
    if (!rgb) return null;
    const [r, g, bl] = rgb.map((v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const la = lum(a);
  const lb = lum(b);
  if (la === null || lb === null) return 1;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function applyTokens(tokens: ThemeTokens): void {
  const root = document.documentElement.style;
  for (const [key, value] of Object.entries(tokens)) {
    root.setProperty(`--dn-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, value);
  }
}

/**
 * Токены, которые сейчас на экране (их выставил applyTokens), — для рисования вне CSS, например «записки картинкой».
 * Чего нет (тема еще не применена) — из светлой темы.
 */
export function currentTokens(): ThemeTokens {
  const root = document.documentElement.style;
  const tokens = { ...FALLBACK_LIGHT };
  for (const key of Object.keys(tokens) as (keyof ThemeTokens)[]) {
    const value = root.getPropertyValue(`--dn-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`).trim();
    if (value) tokens[key] = value;
  }
  return tokens;
}

/** Токены светлой и темной темы — для превью (например, на экране «Значки в записке»). */
export const PREVIEW_TOKENS: Record<'light' | 'dark', ThemeTokens> = { light: FALLBACK_LIGHT, dark: FALLBACK_DARK };

/** Токены как inline-стиль: CSS-переменные --dn-* действуют только внутри элемента. */
export function tokensStyle(tokens: ThemeTokens): Record<string, string> {
  const style: Record<string, string> = {};
  for (const [key, value] of Object.entries(tokens)) {
    style[`--dn-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`] = value;
  }
  return style;
}
