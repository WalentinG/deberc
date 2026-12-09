import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HandInput } from '../domain/types';
import { APP_LINK, AUTHOR_LINK } from '../links';
import { matchShareText } from '../shareText';
import { hands, rulesWith } from '../test/builders';
import { seedMatch } from '../test/store';
import { button, freshApp, matchById, renderApp, screen, within } from '../test/ui';

// Внутри Telegram: «Поделиться» открывает выбор чата (t.me/share/url), ссылки — средствами Telegram.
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

const won: Partial<HandInput>[] = [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })];

/** Что именно ушло в Telegram: адрес и разобранные параметры. */
function sharedLink() {
  expect(tgStub.openTelegramLink).toHaveBeenCalledTimes(1);
  const url = new URL(tgStub.openTelegramLink.mock.calls[0]![0] as string);
  return { base: url.origin + url.pathname, url: url.searchParams.get('url'), text: url.searchParams.get('text') };
}

beforeEach(() => {
  freshApp();
  tgStub.openTelegramLink.mockClear();
  tgStub.openLink.mockClear();
  tgStub.showAlert.mockClear();
  vi.mocked(window.alert).mockClear();
});

describe('в Telegram', () => {
  it('«Поделиться запиской» открывает выбор чата с текстом записки; буфер и системное окно не нужны', async () => {
    const share = vi.fn(async () => {});
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    const matchId = seedMatch({ hands: [hands.made(), hands.bait()] });
    const user = renderApp({ name: 'scoresheet', matchId });
    const copy = vi.spyOn(navigator.clipboard, 'writeText');
    await user.click(button('Ещё: отменить сдачу, завершить или удалить партию'));
    await user.click(within(screen.getByRole('dialog', { name: 'Действия' })).getByRole('button', { name: /Поделиться запиской/ }));

    expect(sharedLink()).toEqual({
      base: 'https://t.me/share/url',
      url: APP_LINK,
      text: matchShareText(matchById(matchId), { hands: true }),
    });
    expect(share).not.toHaveBeenCalled();
    expect(copy).not.toHaveBeenCalled();
    expect(tgStub.showAlert).not.toHaveBeenCalled();
    delete (navigator as { share?: unknown }).share;
  });

  it('«Поделиться в чат» на экране итогов — итог партии', async () => {
    const matchId = seedMatch({ rules: rulesWith({ target: 301 }), hands: won, finished: true });
    const user = renderApp({ name: 'end', matchId });
    await user.click(button('Поделиться в чат'));
    expect(sharedLink().text).toBe('Мы 324 : 0 Вы\nПобеда «Мы» · 2 сдачи · Клабор до 301\nачивки Мы: Всухую');
  });

  it('«Написать автору» открывает ссылку средствами Telegram', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const user = renderApp({ name: 'settings' });
    await user.click(button(/^Написать автору/));
    const viaTelegram = AUTHOR_LINK.startsWith('https://t.me/') ? tgStub.openTelegramLink : tgStub.openLink;
    expect(viaTelegram).toHaveBeenCalledWith(AUTHOR_LINK);
    expect(open).not.toHaveBeenCalled();
  });
});
