import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HandInput } from '../domain/types';
import { endImageModel } from '../share/endImage';
import { matchImageModel } from '../share/imageModel';
import { paintShareImage } from '../share/paintImage';
import { hands, rulesWith } from '../test/builders';
import { seedMatch, setSettings } from '../test/store';
import { button, currentScreen, freshApp, matchById, queryButton, renderApp, screen, store, within } from '../test/ui';

// «Поделиться картинкой». jsdom не рисует canvas, поэтому рисовальщик подменен: отдает готовый «PNG».
// Что именно нарисовано — share/imageModel.test.ts; настоящий canvas — e2e/share-image.spec.ts.

vi.mock('../share/paintImage', () => ({
  paintShareImage: vi.fn(async () => new Blob(['png'], { type: 'image/png' })),
}));

const won: Partial<HandInput>[] = [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })];
const HINT = 'Нажмите и удерживайте, чтобы сохранить или переслать';

function stubShare(options: { can: boolean; share?: (data: ShareData) => Promise<void> }) {
  const share = vi.fn(options.share ?? (async () => {}));
  const canShare = vi.fn((data?: ShareData) => options.can && Boolean(data?.files?.length));
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  Object.defineProperty(navigator, 'canShare', { value: canShare, configurable: true });
  return { share, canShare };
}

const viewer = () => screen.findByRole('dialog', { name: 'Записка картинкой' });
const noViewer = async () => {
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.queryByRole('dialog', { name: 'Записка картинкой' })).toBeNull();
};

beforeEach(() => {
  freshApp();
  vi.mocked(paintShareImage).mockClear();
  vi.mocked(window.alert).mockClear();
});
afterEach(() => {
  delete (navigator as { share?: unknown }).share;
  delete (navigator as { canShare?: unknown }).canShare;
});

const openEnd = () => {
  const matchId = seedMatch({ rules: rulesWith({ target: 301 }), hands: won, finished: true });
  return { matchId, user: renderApp({ name: 'end', matchId }) };
};
const openSheetMenu = async (options: Parameters<typeof seedMatch>[0] = { hands: [hands.made(), hands.bait()] }) => {
  const matchId = seedMatch(options);
  const user = renderApp({ name: 'scoresheet', matchId });
  // «Поделиться» в записке — в «⋯» вверху (значками — «Отменить» и «Настройки»).
  await user.click(within(screen.getByRole('group', { name: 'Действия' })).getByRole('button', { name: 'Еще' }));
  return { matchId, user, item: within(screen.getByRole('dialog', { name: 'Действия' })).getByRole('button', { name: /^Поделиться/ }) };
};

describe('«Поделиться картинкой» на экране итогов', () => {
  it('одна кнопка «Поделиться» — значком вверху, сразу картинкой, отдельной «текстом в чат» нет', () => {
    openEnd();
    expect(button('Поделиться').className).toContain('icon-btn');
    expect(document.querySelector('.topbar')!.contains(button('Поделиться'))).toBe(true);
    expect(queryButton(/Поделиться в чат/)).toBeNull();
    expect(queryButton(/Поделиться картинкой/)).toBeNull();
  });

  it('телефон не умеет делиться файлами: картинка на весь экран с подсказкой; «Закрыть» возвращает итоги', async () => {
    const { user, matchId } = openEnd();
    await user.click(button('Поделиться'));
    const dialog = await viewer();
    const img = within(dialog).getByRole('img') as HTMLImageElement;
    expect(img.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
    expect(img.alt).toBe('Мы 324 : 0 Вы. Победа «Мы»');
    expect(within(dialog).getByText(HINT)).toBeTruthy();
    // Рисовальщику ушла картинка ИТОГОВ этой партии (как экран, без сдач) и цвета текущей темы.
    const [model, style] = vi.mocked(paintShareImage).mock.calls[0]!;
    expect(model).toEqual(endImageModel(matchById(matchId), store().matches, Date.now()));
    expect(model).not.toEqual(matchImageModel(matchById(matchId)));
    expect(style.tokens.bg).toBe(document.documentElement.style.getPropertyValue('--dn-bg'));
    expect(style.fonts.body).toBeTruthy();

    await user.click(within(dialog).getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(currentScreen()).toEqual({ name: 'end', matchId });
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('телефон умеет делиться файлами: PNG уходит в системное «Поделиться», окна с картинкой нет', async () => {
    const { share, canShare } = stubShare({ can: true });
    const { user } = openEnd();
    await user.click(button('Поделиться'));
    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    const { files } = share.mock.calls[0]![0] as { files: File[] };
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toBe('deberts-notes.png');
    expect(files[0]!.type).toBe('image/png');
    expect(canShare).toHaveBeenCalledWith({ files });
    await noViewer();
  });

  it('человек сам закрыл системное окно — это не ошибка: ни картинки, ни сообщений', async () => {
    const { share } = stubShare({ can: true, share: () => Promise.reject(new DOMException('cancelled', 'AbortError')) });
    const { user } = openEnd();
    await user.click(button('Поделиться'));
    await vi.waitFor(() => expect(share).toHaveBeenCalled());
    await noViewer();
    expect(window.alert).not.toHaveBeenCalled();
  });

  it('системное «Поделиться» отказало — показываем картинку на экране', async () => {
    stubShare({ can: true, share: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) });
    const { user } = openEnd();
    await user.click(button('Поделиться'));
    expect(within(await viewer()).getByText(HINT)).toBeTruthy();
  });

  it('есть «Поделиться», но без файлов (canShare — нет): картинка на экране, share не зовем', async () => {
    const { share } = stubShare({ can: false });
    const { user } = openEnd();
    await user.click(button('Поделиться'));
    await viewer();
    expect(share).not.toHaveBeenCalled();
  });

  it('картинку нарисовать не удалось — честно говорим об этом', async () => {
    vi.mocked(paintShareImage).mockRejectedValueOnce(new Error('no canvas'));
    const { user } = openEnd();
    await user.click(button('Поделиться'));
    await vi.waitFor(() => expect(window.alert).toHaveBeenCalledWith('Не получилось сделать картинку'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('«Назад» при открытой картинке сначала закрывает ее', async () => {
    const { user, matchId } = openEnd();
    await user.click(button('Поделиться'));
    await viewer();
    store().back();
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(currentScreen()).toEqual({ name: 'end', matchId });
  });
});

describe('«Поделиться картинкой» из «⋯» вверху записки', () => {
  it('вверху значками — «Отменить» и «Вид записки»; в «⋯» — «Настройки партии», за ними «Поделиться»', async () => {
    const { user } = await openSheetMenu({ hands: [hands.made()] });
    expect(within(screen.getByRole('dialog', { name: 'Действия' })).getAllByRole('button').slice(0, 2).map((b) => b.textContent!.slice(0, 10))).toEqual(['Настройки ', 'Поделиться']);
    void user;
  });

  it('незаконченная партия: текущий счет; меню закрывается, картинка открывается', async () => {
    const { user, item, matchId } = await openSheetMenu();
    expect(item.textContent).toContain('текущий счет и сдачи');
    await user.click(item);
    const dialog = await viewer();
    expect((within(dialog).getByRole('img') as HTMLImageElement).alt).toBe('Мы 100 : 224 Вы. Партия идет');
    expect(screen.queryByRole('dialog', { name: 'Действия' })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Закрыть' }));
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
  });

  it('законченная партия: «итог партии и сдачи» — картинка записки со сдачами, а не картинка итогов', async () => {
    const { item, user, matchId } = await openSheetMenu({ rules: rulesWith({ target: 301 }), hands: won, finished: true });
    expect(item.textContent).toContain('итог партии и сдачи');
    await user.click(item);
    await viewer();
    expect(vi.mocked(paintShareImage).mock.calls[0]![0]).toEqual(matchImageModel(matchById(matchId)));
  });

  it('цифры — шрифтом записки из настроек', async () => {
    setSettings({ ledgerFont: 'oswald' });
    const { user, item } = await openSheetMenu();
    await user.click(item);
    await viewer();
    expect(vi.mocked(paintShareImage).mock.calls[0]![1].fonts.num).toContain('Oswald');
  });

  it('по-украински: значки и окно с картинкой переведены', async () => {
    setSettings({ language: 'uk' });
    const matchId = seedMatch({ names: { A: 'Одеса', B: 'Київ' }, hands: [hands.made()] });
    const user = renderApp({ name: 'scoresheet', matchId });
    const bar = within(screen.getByRole('group', { name: 'Дії' }));
    expect(bar.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Скасувати останню роздачу', 'Вигляд записки', 'Ще']);
    await user.click(bar.getByRole('button', { name: 'Ще' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Дії' })).getByRole('button', { name: /^Поділитися/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Записка картинкою' });
    expect(dialog.textContent).toContain('Натисніть і утримуйте, щоб зберегти або переслати');
    expect(dialog.textContent).not.toMatch(/[ыэъёЫЭЪЁ]/);
    expect((within(dialog).getByRole('img') as HTMLImageElement).alt).toBe('Одеса 100 : 62 Київ. Партія триває');
  });
});
