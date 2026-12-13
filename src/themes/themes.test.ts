// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { activeTheme, applyTheme, contrast, deriveTokens, knownSchemeMode, knownThemeId, mix, PREVIEW_TOKENS, resolveScheme, resolveTheme, SCHEME_MODES, TELEGRAM_THEME_ID, telegramTokens, themeClasses, themeTokens, themeVars, THEMES, tokensStyle, type ThemeTokens } from './themes';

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
      if (theme.id === TELEGRAM_THEME_ID || theme.overTelegram) {
        expect(theme.tokens, theme.id).toBeNull();
        for (const scheme of ['light', 'dark'] as const) expectFullTokens(themeTokens(theme, undefined, scheme), `${theme.id}.${scheme}`);
      } else if (theme.comingSoon) {
        expect(theme.tokens, theme.id).toBeNull();
        expect(theme.preview, theme.id).not.toBeNull();
      } else {
        expectFullTokens(theme.tokens!, theme.id);
      }
    }
  });

  it('светлая и темная схемы «Как в Telegram» — полные и разные', () => {
    expectFullTokens(PREVIEW_TOKENS.light, 'light');
    expectFullTokens(PREVIEW_TOKENS.dark, 'dark');
    expect(PREVIEW_TOKENS.light.bg).not.toBe(PREVIEW_TOKENS.dark.bg);
  });
});

describe('готовые темы: порядок, контраст, декор', () => {
  const ready = THEMES.filter((t) => !t.comingSoon);
  const schemes = ['light', 'dark'] as const;

  it('темы: только «Как в Telegram» и «Новогодняя» — без «скоро» и без «Зеленого сукна»', () => {
    expect(THEMES.map((t) => t.id)).toEqual([TELEGRAM_THEME_ID, 'newyear']);
    expect(THEMES.some((t) => t.comingSoon)).toBe(false);
  });

  it('контраст текста ≥ 4.5:1 в светлой и темной схеме', () => {
    for (const theme of ready) {
      for (const scheme of schemes) {
        const k = themeTokens(theme, undefined, scheme);
        const name = `${theme.id}.${scheme}`;
        expect(contrast(k.text, k.bg), `${name} text/bg`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(k.text, k.surface), `${name} text/surface`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(k.hint, k.surface), `${name} hint/surface`).toBeGreaterThanOrEqual(4.5);
        // Акценты «Как в Telegram» — цвета самого Telegram (белый на #2481cc ≈ 4.1); свои акценты тем проверяем строго.
        if (theme.id === TELEGRAM_THEME_ID) continue;
        expect(contrast(k.accentText, k.accent), `${name} accentText/accent`).toBeGreaterThanOrEqual(4.5);
        // Мягкие кнопки и пометки: текст акцентом/цветом на мягкой подложке.
        expect(contrast(k.accent, k.accentSoft), `${name} accent/accentSoft`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(k.danger, k.dangerSoft), `${name} danger/dangerSoft`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(k.success, k.successSoft), `${name} success/successSoft`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(k.warning, k.warningSoft), `${name} warning/warningSoft`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('«Новогодняя»: поверх цветов Telegram — фон и текст те же, акценты свои; декор и его цвета в обеих схемах', () => {
    const ny = THEMES.find((t) => t.id === 'newyear')!;
    expect(ny.decor).toBe('newyear');
    expect(themeClasses(ny)).toEqual(['theme-newyear']);
    expect(themeClasses(THEMES[0]!)).toEqual([]);
    for (const scheme of schemes) {
      const base = PREVIEW_TOKENS[scheme];
      const k = themeTokens(ny, undefined, scheme);
      expect(k.bg).toBe(base.bg);
      expect(k.text).toBe(base.text);
      expect(k.accent).not.toBe(base.accent);
      const vars = themeVars(ny, scheme);
      for (const v of ['--dn-decor-red', '--dn-decor-fur', '--dn-decor-fur-edge', '--dn-decor-green', '--dn-decor-gold', '--dn-decor-snow']) {
        expect(vars[v], `${scheme} ${v}`).toMatch(HEX);
      }
    }
    // Свои цвета Telegram пользователя — сохраняются, кроме акцентов.
    const custom = themeTokens(ny, { bg_color: '#202020', text_color: '#fafafa', button_color: '#0000ff' }, 'dark');
    expect(custom.text).toBe('#fafafa');
    expect(custom.accent).not.toBe('#0000ff');
  });

  it('удаленная (felt), неготовая, неизвестная тема → «Как в Telegram»', () => {
    for (const id of ['felt', 'neon', 'grid', 'x', '', undefined, null, 42]) {
      expect(knownThemeId(id)).toBe(TELEGRAM_THEME_ID);
    }
    expect(knownThemeId('newyear')).toBe('newyear');
    expect(activeTheme('felt').id).toBe(TELEGRAM_THEME_ID);
  });

  it('applyTheme: класс и переменные декора ставятся и снимаются при смене темы', () => {
    const ny = THEMES.find((t) => t.id === 'newyear')!;
    const root = document.documentElement;
    applyTheme(ny, themeTokens(ny, undefined, 'light'), 'light');
    expect(root.classList.contains('theme-newyear')).toBe(true);
    expect(root.style.getPropertyValue('--dn-decor-red')).toBe(themeVars(ny, 'light')['--dn-decor-red']);
    applyTheme(THEMES[0]!, PREVIEW_TOKENS.light, 'light');
    expect(root.classList.contains('theme-newyear')).toBe(false);
    expect(root.style.getPropertyValue('--dn-decor-red')).toBe('');
  });

  it('contrast: черный/белый — 21, одинаковые — 1', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrast('#777777', '#777777')).toBe(1);
  });
});

describe('режим «Светлая / Темная / Авто»', () => {
  const ready = THEMES.filter((t) => !t.comingSoon);
  const modes = SCHEME_MODES.map((m) => m.id);
  const tgSchemes = ['light', 'dark'] as const;
  /** Свои цвета Telegram пользователя (светлые и темные): по ним видно, взяли ли themeParams. */
  const TG_PARAMS = {
    light: { bg_color: '#fdfdfd', secondary_bg_color: '#eaeef2', text_color: '#0a0a0a', hint_color: '#5e6670', button_color: '#3a7bd5', button_text_color: '#ffffff' },
    dark: { bg_color: '#17212b', secondary_bg_color: '#0e1621', text_color: '#f5f5f5', hint_color: '#a0a8b2', button_color: '#5288c1', button_text_color: '#ffffff' },
  };

  it('переключатель: Светлая · Темная · Авто; неизвестное и незаданное — «Авто»', () => {
    expect(modes).toEqual(['light', 'dark', 'auto']);
    for (const v of [undefined, null, '', 'sepia', 1]) expect(knownSchemeMode(v)).toBe('auto');
    expect(knownSchemeMode('dark')).toBe('dark');
    expect(resolveScheme(undefined, 'dark')).toBe('dark');
    expect(resolveScheme('auto', 'light')).toBe('light');
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
  });

  for (const theme of ready) {
    for (const mode of modes) {
      for (const tgScheme of tgSchemes) {
        for (const withParams of [false, true]) {
          const name = `${theme.id} · ${mode} · Telegram ${tgScheme}${withParams ? ' (свои цвета)' : ' (браузер)'}`;
          it(name, () => {
            const params = withParams ? TG_PARAMS[tgScheme] : undefined;
            const { scheme, tokens } = resolveTheme(theme, mode, { params, scheme: tgScheme });
            const expectedScheme = mode === 'auto' ? tgScheme : mode;
            expect(scheme).toBe(expectedScheme);
            expectFullTokens(tokens, name);
            // Схема совпала со схемой Telegram — его цвета; не совпала — встроенный набор выбранной схемы.
            const same = expectedScheme === tgScheme;
            expect(tokens).toEqual(themeTokens(theme, same ? params : undefined, expectedScheme));
            if (withParams && same) expect(tokens.text).toBe(TG_PARAMS[tgScheme].text_color);
            if (!same) {
              expect(tokens.bg).toBe(PREVIEW_TOKENS[expectedScheme].bg);
              expect(tokens.text).toBe(PREVIEW_TOKENS[expectedScheme].text);
            }
            // Светлая схема — светлый фон, темная — темный, при любой схеме Telegram.
            expect(contrast(tokens.bg, '#000000') > contrast(tokens.bg, '#ffffff')).toBe(expectedScheme === 'light');
            expect(contrast(tokens.text, tokens.bg), 'text/bg').toBeGreaterThanOrEqual(4.5);
            expect(contrast(tokens.text, tokens.surface), 'text/surface').toBeGreaterThanOrEqual(4.5);
            expect(contrast(tokens.hint, tokens.surface), 'hint/surface').toBeGreaterThanOrEqual(4.5);
            if (theme.id !== TELEGRAM_THEME_ID) {
              expect(contrast(tokens.accentText, tokens.accent), 'accentText/accent').toBeGreaterThanOrEqual(4.5);
              expect(contrast(tokens.accent, tokens.accentSoft), 'accent/accentSoft').toBeGreaterThanOrEqual(4.5);
            }
            // Декор (шапочки, снег) — для той же схемы, что и цвета.
            expect(themeVars(theme, scheme)).toEqual(themeVars(theme, expectedScheme));
          });
        }
      }
    }
  }

  it('applyTheme ставит color-scheme на <html> — полосы прокрутки и поля в той же схеме', () => {
    const { scheme, tokens } = resolveTheme(THEMES[0]!, 'dark', { params: undefined, scheme: 'light' });
    applyTheme(THEMES[0]!, tokens, scheme);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    applyTheme(THEMES[0]!, PREVIEW_TOKENS.light, 'light');
    expect(document.documentElement.style.colorScheme).toBe('light');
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
