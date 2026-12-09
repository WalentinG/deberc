import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setSettings } from '../test/store';
import { button, freshApp, isOn, renderApp, store } from '../test/ui';
import { PREVIEW_TOKENS, telegramTokens, THEMES, themeTokens, themeVars } from '../themes/themes';

// Режим «Светлая / Тёмная / Авто» внутри Telegram: свои цвета Telegram, его шапка и событие themeChanged.
// Обёртка telegram.ts читает window.Telegram при загрузке модуля, поэтому «Telegram» подставляем до импортов.

const TG = vi.hoisted(() => ({
  light: { bg_color: '#ffffff', secondary_bg_color: '#efeff4', section_bg_color: '#ffffff', text_color: '#000000', hint_color: '#6d6d72', button_color: '#2481cc', button_text_color: '#ffffff' },
  dark: { bg_color: '#17212b', secondary_bg_color: '#0e1621', section_bg_color: '#17212b', text_color: '#f5f5f5', hint_color: '#a0a8b2', button_color: '#5288c1', button_text_color: '#ffffff' },
}));

const tgStub = vi.hoisted(() => {
  const handlers: Record<string, ((p?: unknown) => void)[]> = {};
  const stub = {
    initData: 'user=1',
    colorScheme: 'light' as 'light' | 'dark',
    themeParams: TG.light as Record<string, string>,
    version: '8.0',
    ready: () => {},
    expand: () => {},
    isVersionAtLeast: (v: string) => {
      const [a, b] = stub.version.split('.').map(Number);
      const [x, y] = v.split('.').map(Number);
      return a! > x! || (a === x && b! >= y!);
    },
    setHeaderColor: vi.fn(),
    setBackgroundColor: vi.fn(),
    setBottomBarColor: vi.fn(),
    onEvent: (e: string, cb: (p?: unknown) => void) => (handlers[e] ??= []).push(cb),
    offEvent: (e: string, cb: (p?: unknown) => void) => {
      handlers[e] = (handlers[e] ?? []).filter((h) => h !== cb);
    },
    emit: (e: string) => handlers[e]?.forEach((h) => h()),
    BackButton: { show: () => {}, hide: () => {}, onClick: () => {}, offClick: () => {} },
    HapticFeedback: { impactOccurred: () => {}, notificationOccurred: () => {}, selectionChanged: () => {} },
  };
  (window as unknown as { Telegram: unknown }).Telegram = { WebApp: stub };
  return stub;
});

const cssVar = (name: string) => document.documentElement.style.getPropertyValue(name);
const lastColor = (fn: { mock: { calls: unknown[][] } }) => fn.mock.calls.at(-1)?.[0];
/** Telegram сменил свою схему. */
const telegramSwitchesTo = (scheme: 'light' | 'dark') =>
  act(() => {
    tgStub.colorScheme = scheme;
    tgStub.themeParams = TG[scheme];
    tgStub.emit('themeChanged');
  });

beforeEach(() => {
  freshApp();
  tgStub.colorScheme = 'light';
  tgStub.themeParams = TG.light;
  tgStub.version = '8.0';
  tgStub.setHeaderColor.mockClear();
  tgStub.setBackgroundColor.mockClear();
  tgStub.setBottomBarColor.mockClear();
});

describe('Оформление в Telegram: Светлая / Тёмная / Авто', () => {
  it('«Авто» (по умолчанию): цвета Telegram; шапка, фон и нижняя полоса Telegram — цветом фона приложения', () => {
    renderApp({ name: 'appearance' });
    expect(isOn(button('Авто'))).toBe(true);
    const tokens = telegramTokens(TG.light, 'light');
    expect(cssVar('--dn-bg')).toBe(tokens.bg);
    expect(lastColor(tgStub.setHeaderColor)).toBe(tokens.bg);
    expect(lastColor(tgStub.setBackgroundColor)).toBe(tokens.bg);
    expect(lastColor(tgStub.setBottomBarColor)).toBe(tokens.bg);
  });

  it('Telegram светлый, выбрали «Тёмная» — встроенные тёмные цвета, шапка Telegram тоже тёмная; «Светлая» — снова цвета Telegram', async () => {
    const user = renderApp({ name: 'appearance' });
    await user.click(button('Тёмная'));
    expect(store().settings.colorScheme).toBe('dark');
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.dark.bg);
    expect(cssVar('--dn-text')).toBe(PREVIEW_TOKENS.dark.text);
    expect(lastColor(tgStub.setHeaderColor)).toBe(PREVIEW_TOKENS.dark.bg);
    expect(lastColor(tgStub.setBottomBarColor)).toBe(PREVIEW_TOKENS.dark.bg);
    // Превью тем — тоже тёмные.
    const preview = document.querySelector('[data-testid="theme-preview-telegram"]') as HTMLElement;
    expect(preview.style.getPropertyValue('--dn-bg')).toBe(PREVIEW_TOKENS.dark.bg);

    await user.click(button('Светлая'));
    expect(cssVar('--dn-bg')).toBe(telegramTokens(TG.light, 'light').bg);
  });

  it('Telegram тёмный, выбрана «Тёмная» — берутся тёмные цвета самого Telegram', () => {
    tgStub.colorScheme = 'dark';
    tgStub.themeParams = TG.dark;
    setSettings({ colorScheme: 'dark' });
    renderApp();
    expect(cssVar('--dn-bg')).toBe(TG.dark.secondary_bg_color);
    expect(cssVar('--dn-text')).toBe(TG.dark.text_color);
  });

  it('«Авто»: Telegram сменил схему — приложение перекрашивается сразу', () => {
    renderApp();
    telegramSwitchesTo('dark');
    expect(cssVar('--dn-bg')).toBe(TG.dark.secondary_bg_color);
    expect(lastColor(tgStub.setHeaderColor)).toBe(TG.dark.secondary_bg_color);
    telegramSwitchesTo('light');
    expect(cssVar('--dn-bg')).toBe(TG.light.secondary_bg_color);
  });

  it('«Светлая»: Telegram стал тёмным — приложение остаётся светлым, шапка Telegram — светлой', () => {
    setSettings({ colorScheme: 'light' });
    renderApp();
    telegramSwitchesTo('dark');
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.light.bg);
    expect(cssVar('--dn-text')).toBe(PREVIEW_TOKENS.light.text);
    expect(lastColor(tgStub.setHeaderColor)).toBe(PREVIEW_TOKENS.light.bg);
  });

  it('«Новогодняя» + «Тёмная» в светлом Telegram — тёмные цвета и тёмные праздничные акценты и декор', () => {
    setSettings({ colorScheme: 'dark' });
    store().setTheme('newyear');
    renderApp();
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.dark.bg);
    const newYear = THEMES.find((t) => t.id === 'newyear')!;
    expect(cssVar('--dn-accent')).toBe(themeTokens(newYear, undefined, 'dark').accent);
    expect(cssVar('--dn-decor-snow')).toBe(themeVars(newYear, 'dark')['--dn-decor-snow']);
  });

  it('старый Telegram: красим только то, что клиент умеет (фон — 6.1, шапка — 6.9, нижняя полоса — 7.10)', () => {
    tgStub.version = '7.0';
    renderApp();
    expect(tgStub.setBackgroundColor).toHaveBeenCalled();
    expect(tgStub.setHeaderColor).toHaveBeenCalled();
    expect(tgStub.setBottomBarColor).not.toHaveBeenCalled();
  });

  it('совсем старый Telegram (6.0) — цвета Telegram не трогаем, приложение всё равно в выбранной схеме', () => {
    tgStub.version = '6.0';
    setSettings({ colorScheme: 'dark' });
    renderApp();
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.dark.bg);
    expect(tgStub.setBackgroundColor).not.toHaveBeenCalled();
    expect(tgStub.setHeaderColor).not.toHaveBeenCalled();
  });
});
