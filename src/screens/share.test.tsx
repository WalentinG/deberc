import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HandInput } from '../domain/types';
import { matchShareText } from '../shareText';
import { hands, rulesWith } from '../test/builders';
import { seedMatch } from '../test/store';
import { button, freshApp, matchById, renderApp, screen, within } from '../test/ui';

// «Поделиться» в обычном браузере: системное окно «Поделиться», а если его нет — копия в буфер и «Скопировано».
// Отправка через Telegram — в share.telegram.test.tsx.

const won: Partial<HandInput>[] = [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })];
const MENU = 'Ещё: отменить сдачу, завершить или удалить партию';

/** Ждём, пока отработает асинхронная отправка (navigator.share / буфер обмена). */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

function stubNavigatorShare(impl: (data: ShareData) => Promise<void>) {
  const share = vi.fn(impl);
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  return share;
}

beforeEach(() => {
  freshApp();
  vi.mocked(window.alert).mockClear();
});
afterEach(() => {
  delete (navigator as { share?: unknown }).share;
  vi.restoreAllMocks();
});

async function shareSheet(options: Parameters<typeof seedMatch>[0] = { hands: [hands.made(), hands.bait()] }) {
  const matchId = seedMatch(options);
  const user = renderApp({ name: 'scoresheet', matchId });
  const copy = vi.spyOn(navigator.clipboard, 'writeText');
  await user.click(button(MENU));
  await user.click(within(screen.getByRole('dialog', { name: 'Действия' })).getByRole('button', { name: /Поделиться запиской/ }));
  await settled();
  return { matchId, copy, text: matchShareText(matchById(matchId), { hands: true }) };
}

describe('«Поделиться запиской» (меню «⋯»)', () => {
  it('нет системного «Поделиться»: записка со сдачами копируется, мягкое «Скопировано»', async () => {
    const { copy, text } = await shareSheet();
    expect(copy).toHaveBeenCalledWith(text);
    expect(text.split('\n')).toEqual(['Мы 100 : 224 Вы', 'Партия идёт · 2 сдачи · Клабор до 1001', '', '1. 100 : 62', '2. 100 : 224 · Б1 Мы']);
    expect(await navigator.clipboard.readText()).toBe(text);
    expect(window.alert).toHaveBeenCalledWith('Скопировано');
    // Меню закрылось, записка на месте.
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('есть системное «Поделиться»: текст уходит туда, буфер не трогаем', async () => {
    const share = stubNavigatorShare(async () => {});
    const { copy, text } = await shareSheet();
    expect(share).toHaveBeenCalledWith({ text });
    expect(copy).not.toHaveBeenCalled();
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('человек сам закрыл окно «Поделиться» — ничего не копируем и не сообщаем', async () => {
    stubNavigatorShare(() => Promise.reject(new DOMException('cancelled', 'AbortError')));
    const { copy } = await shareSheet();
    expect(copy).not.toHaveBeenCalled();
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('системное «Поделиться» не сработало — копируем', async () => {
    stubNavigatorShare(() => Promise.reject(new DOMException('denied', 'NotAllowedError')));
    const { copy, text } = await shareSheet();
    expect(copy).toHaveBeenCalledWith(text);
    expect(window.alert).toHaveBeenCalledWith('Скопировано');
  });

  it('пустая партия: делимся счётом 0 : 0 без строк сдач', async () => {
    const { copy } = await shareSheet({});
    expect(copy).toHaveBeenCalledWith('Мы 0 : 0 Вы\nПартия идёт · 0 сдач · Клабор до 1001');
  });
});

describe('«Поделиться в чат» (конец партии)', () => {
  const openEnd = () => {
    const matchId = seedMatch({ rules: rulesWith({ target: 301 }), hands: won, finished: true });
    const user = renderApp({ name: 'end', matchId });
    return { user, copy: vi.spyOn(navigator.clipboard, 'writeText') };
  };

  it('итог партии без строк сдач: победитель и счёт', async () => {
    const { user, copy } = openEnd();
    await user.click(button('Поделиться в чат'));
    await settled();
    expect(copy).toHaveBeenCalledWith('Мы 324 : 0 Вы\nПобеда «Мы» · 2 сдачи · Клабор до 301\nачивки Мы: Всухую');
    expect(window.alert).toHaveBeenCalledWith('Скопировано');
  });

  it('через системное «Поделиться», если оно есть', async () => {
    const share = stubNavigatorShare(async () => {});
    const { user, copy } = openEnd();
    await user.click(button('Поделиться в чат'));
    await settled();
    expect(share).toHaveBeenCalledWith({ text: 'Мы 324 : 0 Вы\nПобеда «Мы» · 2 сдачи · Клабор до 301\nачивки Мы: Всухую' });
    expect(copy).not.toHaveBeenCalled();
  });

  it('буфер недоступен — честно говорим, что не получилось', async () => {
    const { user, copy } = openEnd();
    copy.mockRejectedValue(new Error('no clipboard'));
    await user.click(button('Поделиться в чат'));
    await settled();
    expect(window.alert).toHaveBeenCalledWith('Не получилось скопировать');
  });
});
