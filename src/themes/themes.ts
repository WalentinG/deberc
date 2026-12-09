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

/** Минимум, который задаёт тема; остальное достраивает deriveTokens. */
export type BaseTokens = Pick<ThemeTokens, 'bg' | 'surface' | 'text' | 'hint' | 'accent' | 'accentText'> &
  Partial<ThemeTokens>;

export interface Theme {
  id: string;
  title: string;
  /** null — токены берутся из themeParams Telegram (тема «Как в Telegram»). */
  tokens: ThemeTokens | null;
  /** Цвета превью на экране «Оформление». null — превью рисуется текущими токенами. */
  preview: { bg: string; text: string; accent: string } | null;
  /** Тема показана в списке, но ещё не готова. */
  comingSoon?: boolean;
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

/** Тема по умолчанию: следует за темой Telegram, с фолбэком для браузера. */
export const TELEGRAM_THEME_ID = 'telegram';

/** Заготовка темы из макета: пока только превью. TODO: подобрать полные токены и убрать comingSoon. */
const soon = (id: string, title: string, bg: string, text: string, accent: string): Theme => ({
  id,
  title,
  tokens: null,
  preview: { bg, text, accent },
  comingSoon: true,
});

export const THEMES: Theme[] = [
  { id: TELEGRAM_THEME_ID, title: 'Как в Telegram', tokens: null, preview: null },
  {
    id: 'felt',
    title: 'Зелёное сукно',
    preview: { bg: '#0f3d2e', text: '#f4eedc', accent: '#d9b44a' },
    tokens: deriveTokens({
      bg: '#0f3d2e',
      surface: '#155040',
      text: '#f4eedc',
      hint: '#b9c7b8',
      accent: '#d9b44a',
      accentText: '#1b1a12',
      danger: '#ff8a7a',
      success: '#9be29b',
      warning: '#f2c66d',
      teamB: '#9fd3ff',
    }),
  },
  soon('sea', 'Одесское море', '#0b2545', '#f3ebdd', '#f2a541'),
  soon('grid', 'Записка в клетку', '#fbf8ef', '#1f2a5a', '#1f3a93'),
  soon('neon', 'Ночной неон', '#0a0a12', '#f5f5ff', '#ff2e88'),
  soon('bordeaux', 'Бордо и золото', '#3a0b17', '#f7e9d7', '#e0b35a'),
  soon('retro', 'Ретро 8-бит', '#1a1c2c', '#f4f4f4', '#ffcd75'),
  soon('graphite', 'Графит', '#121212', '#f2f2f2', '#ff7a1a'),
  soon('yard', 'Дворовый стол', '#ede3d0', '#2b2118', '#2f5d50'),
  soon('deck', 'Колода', '#f4f1ea', '#151515', '#151515'),
];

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

export function applyTokens(tokens: ThemeTokens): void {
  const root = document.documentElement.style;
  for (const [key, value] of Object.entries(tokens)) {
    root.setProperty(`--dn-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, value);
  }
}

/**
 * Токены, которые сейчас на экране (их выставил applyTokens), — для рисования вне CSS, например «записки картинкой».
 * Чего нет (тема ещё не применена) — из светлой темы.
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

/** Токены светлой и тёмной темы — для превью (например, на экране «Значки в записке»). */
export const PREVIEW_TOKENS: Record<'light' | 'dark', ThemeTokens> = { light: FALLBACK_LIGHT, dark: FALLBACK_DARK };

/** Токены как inline-стиль: CSS-переменные --dn-* действуют только внутри элемента. */
export function tokensStyle(tokens: ThemeTokens): Record<string, string> {
  const style: Record<string, string> = {};
  for (const [key, value] of Object.entries(tokens)) {
    style[`--dn-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`] = value;
  }
  return style;
}
