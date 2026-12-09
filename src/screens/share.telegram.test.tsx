import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTHOR_LINK } from '../links';
import { button, freshApp, renderApp } from '../test/ui';

// Внутри Telegram ссылки открываются средствами Telegram.
// Обёртка telegram.ts читает window.Telegram при загрузке модуля, поэтому «Telegram» подставляем до импортов.

const tgStub = vi.hoisted(() => {
  const stub = {
    initData: 'user=1',
    colorScheme: 'light' as const,
    themeParams: {},
    ready: vi.fn(),
    expand: vi.fn(),
    onEvent: vi.fn(),
    isVersionAtLeast: () => true,
    BackButton: { show: vi.fn(), hide: vi.fn(), onClick: vi.fn(), offClick: vi.fn() },
    HapticFeedback: { impactOccurred: vi.fn(), notificationOccurred: vi.fn(), selectionChanged: vi.fn() },
    showAlert: vi.fn(),
    openTelegramLink: vi.fn(),
    openLink: vi.fn(),
  };
  (window as unknown as { Telegram: unknown }).Telegram = { WebApp: stub };
  return stub;
});

beforeEach(() => {
  freshApp();
  tgStub.openTelegramLink.mockClear();
  tgStub.openLink.mockClear();
  tgStub.showAlert.mockClear();
  vi.mocked(window.alert).mockClear();
});

describe('в Telegram', () => {
  it('«Написать автору» открывает ссылку средствами Telegram', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const user = renderApp({ name: 'settings' });
    await user.click(button(/^Написать автору/));
    const viaTelegram = AUTHOR_LINK.startsWith('https://t.me/') ? tgStub.openTelegramLink : tgStub.openLink;
    expect(viaTelegram).toHaveBeenCalledWith(AUTHOR_LINK);
    expect(open).not.toHaveBeenCalled();
  });
});
