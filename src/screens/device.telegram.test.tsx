import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '../store';
import { setSettings } from '../test/store';
import { freshApp, renderApp, screen } from '../test/ui';

// Внутри Telegram 8.0: полноэкранный режим и ярлык на главном экране.
// Обёртка telegram.ts читает window.Telegram при загрузке модуля, поэтому «Telegram» подставляем до импортов.

const tgStub = vi.hoisted(() => {
  const handlers: Record<string, ((p?: unknown) => void)[]> = {};
  const stub = {
    initData: 'user=1',
    colorScheme: 'light' as const,
    themeParams: {},
    ready: () => {},
    expand: () => {},
    isVersionAtLeast: () => true,
    isFullscreen: false,
    safeAreaInset: { top: 47, bottom: 34, left: 0, right: 0 },
    contentSafeAreaInset: { top: 46, bottom: 0, left: 0, right: 0 },
    requestFullscreen: vi.fn(() => {
      stub.isFullscreen = true;
      handlers.fullscreenChanged?.forEach((h) => h());
    }),
    exitFullscreen: vi.fn(() => {
      stub.isFullscreen = false;
      handlers.fullscreenChanged?.forEach((h) => h());
    }),
    homeStatus: 'missed' as string,
    checkHomeScreenStatus: vi.fn((cb: (s: string) => void) => cb(stub.homeStatus)),
    addToHomeScreen: vi.fn(),
    onEvent: (e: string, cb: (p?: unknown) => void) => (handlers[e] ??= []).push(cb),
    offEvent: (e: string, cb: (p?: unknown) => void) => {
      handlers[e] = (handlers[e] ?? []).filter((h) => h !== cb);
    },
    emit: (e: string) => handlers[e]?.forEach((h) => h()),
    BackButton: { show: () => {}, hide: () => {}, onClick: () => {}, offClick: () => {} },
    HapticFeedback: { impactOccurred: () => {}, notificationOccurred: vi.fn(), selectionChanged: () => {} },
    showAlert: vi.fn(),
  };
  (window as unknown as { Telegram: unknown }).Telegram = { WebApp: stub };
  return stub;
});

const toggle = (name: string) => screen.getByRole('button', { name });
const isOn = (el: HTMLElement) => el.getAttribute('aria-pressed') === 'true';
const settings = () => useStore.getState().settings;

beforeEach(() => {
  freshApp();
  tgStub.isFullscreen = false;
  tgStub.homeStatus = 'missed';
  tgStub.requestFullscreen.mockClear();
  tgStub.exitFullscreen.mockClear();
  tgStub.addToHomeScreen.mockClear();
  document.documentElement.classList.remove('is-fullscreen');
});

describe('полноэкранный режим (Telegram 8.0)', () => {
  it('выключили и включили — Telegram сворачивается и разворачивается', async () => {
    setSettings({ fullscreen: false });
    const user = renderApp({ name: 'settings' });
    expect(isOn(toggle('Полноэкранный режим'))).toBe(false);
    expect(tgStub.requestFullscreen).not.toHaveBeenCalled();

    await user.click(toggle('Полноэкранный режим'));
    expect(settings().fullscreen).toBe(true);
    expect(tgStub.requestFullscreen).toHaveBeenCalledTimes(1);
    expect(document.documentElement.classList.contains('is-fullscreen')).toBe(true);

    await user.click(toggle('Полноэкранный режим'));
    expect(settings().fullscreen).toBe(false);
    expect(tgStub.exitFullscreen).toHaveBeenCalledTimes(1);
    expect(document.documentElement.classList.contains('is-fullscreen')).toBe(false);
  });

  it('открыли уже развёрнутым (без события) — отступ сверху от кнопок Telegram и выреза есть сразу', () => {
    tgStub.isFullscreen = true;
    setSettings({ fullscreen: true });
    renderApp({ name: 'home' });
    const root = document.documentElement;
    expect(root.classList.contains('is-fullscreen')).toBe(true);
    expect(root.style.getPropertyValue('--dn-inset-top')).toBe('93px');
    expect(root.style.getPropertyValue('--dn-inset-bottom')).toBe('34px');
    expect(tgStub.requestFullscreen).not.toHaveBeenCalled();
  });

  it('сохранённая настройка применяется при запуске', () => {
    setSettings({ fullscreen: true });
    renderApp({ name: 'home' });
    expect(tgStub.requestFullscreen).toHaveBeenCalledTimes(1);
  });

  it('вышли жестом — настройка выключается', async () => {
    const user = renderApp({ name: 'settings' });
    await user.click(toggle('Полноэкранный режим'));
    tgStub.isFullscreen = false;
    tgStub.emit('fullscreenChanged');
    await vi.waitFor(() => expect(settings().fullscreen).toBe(false));
  });

  it('Telegram не смог развернуть — настройка выключается и мягкая подсказка', async () => {
    setSettings({ fullscreen: false });
    tgStub.requestFullscreen.mockImplementationOnce(() => tgStub.emit('fullscreenFailed'));
    const user = renderApp({ name: 'settings' });
    await user.click(toggle('Полноэкранный режим'));
    await vi.waitFor(() => expect(settings().fullscreen).toBe(false));
    expect(tgStub.showAlert).toHaveBeenCalledWith('Полноэкранный режим сейчас недоступен');
  });
});

describe('значок на экране «Домой» (Telegram 8.0)', () => {
  it('строка в настройках открывает экран: вверху «Добавить» просит Telegram создать значок; после — «уже на экране»', async () => {
    const user = renderApp({ name: 'settings' });
    await user.click(screen.getByText('Значок на экране «Домой»'));
    expect(screen.getByText('Как добавить на iPhone')).toBeTruthy();
    expect(document.querySelectorAll('.home-guide__step')).toHaveLength(5);
    expect(document.querySelectorAll('.home-guide__img')).toHaveLength(4);
    await user.click(screen.getByRole('button', { name: 'Добавить' }));
    expect(tgStub.addToHomeScreen).toHaveBeenCalledTimes(1);
    tgStub.emit('homeScreenAdded');
    expect(await screen.findByText('Значок уже на экране «Домой»')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Добавить' })).toBeNull();
  });

  it('значок уже есть — без кнопки; в настройках — «уже добавлен»', () => {
    tgStub.homeStatus = 'added';
    renderApp({ name: 'settings' });
    expect(screen.getByText('уже добавлен')).toBeTruthy();
  });

  it('статус неизвестен — кнопка есть', () => {
    tgStub.homeStatus = 'unknown';
    renderApp({ name: 'homeScreenGuide' });
    expect(screen.getByRole('button', { name: 'Добавить' })).toBeTruthy();
  });

  it('Telegram не умеет — кнопки нет, но инструкция по шагам есть', () => {
    tgStub.homeStatus = 'unsupported';
    renderApp({ name: 'homeScreenGuide' });
    expect(screen.queryByRole('button', { name: 'Добавить' })).toBeNull();
    expect(document.querySelectorAll('.home-guide__step')).toHaveLength(5);
  });
});
