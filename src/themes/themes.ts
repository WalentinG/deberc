// Темы оформления через токены (CSS-переменные --dn-*).
// Компоненты используют ТОЛЬКО токены, никаких хардкод-цветов — так новая тема = новый объект здесь.

export type ThemeTokens = {
  bg: string;
  surface: string;
  text: string;
  hint: string;
  accent: string;
  accentText: string;
  separator: string;
  danger: string;
  success: string;
  teamA: string;
  teamB: string;
};

export interface Theme {
  id: string;
  title: string;
  /** null — токены берутся из themeParams Telegram (тема «Как в Telegram»). */
  tokens: ThemeTokens | null;
}

/** Тема по умолчанию: следует за темой Telegram, с фолбэком для браузера. */
export const TELEGRAM_THEME_ID = 'telegram';

export const THEMES: Theme[] = [
  { id: TELEGRAM_THEME_ID, title: 'Как в Telegram', tokens: null },
  {
    id: 'felt',
    title: 'Зелёное сукно',
    tokens: {
      bg: '#0f3d2e',
      surface: '#155040',
      text: '#f3efe2',
      hint: '#b9c7b8',
      accent: '#e2b450',
      accentText: '#1b1a12',
      separator: '#2a6352',
      danger: '#ff8a7a',
      success: '#9be29b',
      teamA: '#e2b450',
      teamB: '#9fd3ff',
    },
  },
];

const FALLBACK_LIGHT: ThemeTokens = {
  bg: '#f1f1f4',
  surface: '#ffffff',
  text: '#000000',
  hint: '#6d6d72',
  accent: '#2481cc',
  accentText: '#ffffff',
  separator: '#d9d9de',
  danger: '#d9342b',
  success: '#2e9e48',
  teamA: '#2481cc',
  teamB: '#e17a24',
};

const FALLBACK_DARK: ThemeTokens = {
  bg: '#0f0f10',
  surface: '#1c1c1e',
  text: '#ffffff',
  hint: '#98989e',
  accent: '#5ea9f0',
  accentText: '#ffffff',
  separator: '#2c2c2e',
  danger: '#ff6b61',
  success: '#5ccf74',
  teamA: '#5ea9f0',
  teamB: '#f0a35e',
};

/** Собирает токены темы Telegram из themeParams. */
export function telegramTokens(
  params: Record<string, string | undefined> | undefined,
  scheme: 'light' | 'dark',
): ThemeTokens {
  const fb = scheme === 'dark' ? FALLBACK_DARK : FALLBACK_LIGHT;
  if (!params) return fb;
  return {
    bg: params.secondary_bg_color ?? fb.bg,
    surface: params.section_bg_color ?? params.bg_color ?? fb.surface,
    text: params.text_color ?? fb.text,
    hint: params.hint_color ?? fb.hint,
    accent: params.button_color ?? fb.accent,
    accentText: params.button_text_color ?? fb.accentText,
    separator: params.section_separator_color ?? fb.separator,
    danger: params.destructive_text_color ?? fb.danger,
    success: fb.success,
    teamA: params.accent_text_color ?? params.button_color ?? fb.teamA,
    teamB: fb.teamB,
  };
}

export function applyTokens(tokens: ThemeTokens): void {
  const root = document.documentElement.style;
  for (const [key, value] of Object.entries(tokens)) {
    root.setProperty(`--dn-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, value);
  }
}
