import { describe, expect, it } from 'vitest';
import { deriveTokens, mix, PREVIEW_TOKENS, TELEGRAM_THEME_ID, telegramTokens, THEMES, tokensStyle, type ThemeTokens } from './themes';

const TOKEN_KEYS: (keyof ThemeTokens)[] = [
  'bg', 'surface', 'surfaceAlt', 'text', 'hint', 'muted', 'accent', 'accentText', 'accentSoft', 'border',
  'separator', 'track', 'danger', 'dangerSoft', 'success', 'successSoft', 'warning', 'warningSoft', 'teamA', 'teamB',
];
const HEX = /^#[0-9a-f]{6}$/i;

const expectFullTokens = (tokens: ThemeTokens, name: string) => {
  expect(Object.keys(tokens).sort(), name).toEqual([...TOKEN_KEYS].sort());
  for (const key of TOKEN_KEYS) expect(tokens[key], `${name}.${key}`).toMatch(HEX);
};

describe('темы', () => {
  it('первая тема — «Как в Telegram», id не повторяются', () => {
    expect(THEMES[0]!.id).toBe(TELEGRAM_THEME_ID);
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
  });

  it('у каждой готовой темы — полный набор токенов; «скоро» — только превью', () => {
    for (const theme of THEMES) {
      if (theme.id === TELEGRAM_THEME_ID) {
        expect(theme.tokens).toBeNull();
      } else if (theme.comingSoon) {
        expect(theme.tokens, theme.id).toBeNull();
        expect(theme.preview, theme.id).not.toBeNull();
      } else {
        expectFullTokens(theme.tokens!, theme.id);
      }
    }
  });

  it('светлая и тёмная схемы «Как в Telegram» — полные и разные', () => {
    expectFullTokens(PREVIEW_TOKENS.light, 'light');
    expectFullTokens(PREVIEW_TOKENS.dark, 'dark');
    expect(PREVIEW_TOKENS.light.bg).not.toBe(PREVIEW_TOKENS.dark.bg);
  });
});

describe('telegramTokens', () => {
  it('без themeParams (браузер) — фолбэк по схеме', () => {
    expect(telegramTokens(undefined, 'light')).toBe(PREVIEW_TOKENS.light);
    expect(telegramTokens({}, 'dark')).toBe(PREVIEW_TOKENS.dark);
  });

  it('цвета Telegram подставляются, недостающее достраивается', () => {
    const tokens = telegramTokens({ bg_color: '#101010', text_color: '#fafafa', button_color: '#ff0000' }, 'dark');
    expectFullTokens(tokens, 'telegram');
    expect(tokens.surface).toBe('#101010');
    expect(tokens.text).toBe('#fafafa');
    expect(tokens.accent).toBe('#ff0000');
    expect(tokens.bg).toBe(PREVIEW_TOKENS.dark.bg);
  });
});

describe('deriveTokens / mix / tokensStyle', () => {
  it('mix: края и середина, короткий hex, не-hex возвращается как есть', () => {
    expect(mix('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mix('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mix('#000', '#fff', 0.5)).toBe('#808080');
    expect(mix('rgb(0,0,0)', '#ffffff', 0.5)).toBe('rgb(0,0,0)');
  });

  it('заданные токены не перезаписываются производными', () => {
    const tokens = deriveTokens({ bg: '#000000', surface: '#111111', text: '#ffffff', hint: '#888888', accent: '#00ff00', accentText: '#000000', border: '#123456' });
    expect(tokens.border).toBe('#123456');
    expect(tokens.teamA).toBe('#00ff00');
    expectFullTokens(tokens, 'derived');
  });

  it('tokensStyle: accentSoft → --dn-accent-soft', () => {
    const style = tokensStyle(PREVIEW_TOKENS.light);
    expect(style['--dn-accent-soft']).toBe(PREVIEW_TOKENS.light.accentSoft);
    expect(style['--dn-bg']).toBe(PREVIEW_TOKENS.light.bg);
    expect(Object.keys(style)).toHaveLength(TOKEN_KEYS.length);
    expect(Object.keys(style).every((k) => /^--dn-[a-z-]+$/.test(k))).toBe(true);
  });
});
