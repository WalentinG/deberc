import { beforeEach, describe, expect, it } from 'vitest';
import { within } from '@testing-library/react';
import { hands } from '../test/builders';
import { seedMatch, setSettings } from '../test/store';
import { button, currentScreen, freshApp, renderApp, screen, store } from '../test/ui';

beforeEach(freshApp);

const group = (dialog: HTMLElement, name: string) => within(within(dialog).getByRole('group', { name }));
const pressed = (dialog: HTMLElement, name: string) => group(dialog, name).getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent);

describe('записка: значок «Вид записки» — шторка быстрых настроек', () => {
  it('открывается снизу, показывает текущие значения, выбор применяется сразу', async () => {
    const user = renderApp({ name: 'scoresheet', matchId: seedMatch({ hands: [hands.made(), hands.made()] }) });
    await user.click(button('Вид записки'));
    const dialog = screen.getByRole('dialog', { name: 'Вид записки' });
    expect(dialog.className).not.toContain('sheet--top');
    expect(pressed(dialog, 'Порядок сдач')).toEqual(['Новые снизу']);
    await user.click(group(dialog, 'Формат счета').getByRole('button', { name: 'По кругам' }));
    expect(store().settings.ledgerFormat).toBe('rounds');
    expect(pressed(dialog, 'Формат счета')).toEqual(['По кругам']);
    // Шторка не закрывается — экран под ней сразу меняется.
    expect(document.querySelector('.ledger--rounds')).toBeTruthy();
    await user.click(group(dialog, 'Порядок сдач').getByRole('button', { name: 'Новые сверху' }));
    expect(store().settings.newestFirst).toBe(true);
    // «Строка сдач» и «Счет вверху» больше не настраиваются.
    expect(within(dialog).queryByRole('group', { name: 'Строка сдач' })).toBeNull();
    expect(within(dialog).queryByRole('group', { name: 'Счет вверху' })).toBeNull();
    // Кнопки «Готово» нет — шторка закрывается нажатием мимо.
    expect(within(dialog).queryByRole('button', { name: 'Готово' })).toBeNull();
    await user.click(document.querySelector('.sheet-backdrop')!);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('шестеренка в заголовке шторки — «Все настройки вида»', async () => {
    const user = renderApp({ name: 'scoresheet', matchId: seedMatch({ hands: [hands.made()] }) });
    await user.click(button('Вид записки'));
    await user.click(button('Все настройки вида'));
    expect(currentScreen().name).toBe('settings');
  });
});

describe('ввод сдачи: значок «Вид ввода» вместо плашки «Игра N»', () => {
  it('номер игры — подзаголовком; шторка меняет «за слово» и клавиатуру', async () => {
    setSettings({ showKeypad: true, wordInput: 'combos' });
    const matchId = seedMatch({ hands: [hands.made()] });
    const user = renderApp({ name: 'hand', matchId });
    expect(document.querySelector('.topbar')!.textContent).toContain('Игра 162');
    await user.click(button('Вид ввода'));
    const dialog = screen.getByRole('dialog', { name: 'Вид ввода' });
    expect(pressed(dialog, '«За слово»')).toEqual(['Комбинациями']);
    expect(pressed(dialog, 'Клавиатура')).toEqual(['Своя']);
    await user.click(group(dialog, '«За слово»').getByRole('button', { name: 'Номером игры' }));
    expect(store().settings.wordInput).toBe('game');
    await user.click(group(dialog, 'Клавиатура').getByRole('button', { name: 'Телефона' }));
    expect(store().settings.showKeypad).toBe(false);
    // Голосовой ввод выключен целиком, «Счет над „Записать“» убран — в шторке их нет.
    expect(within(dialog).queryByRole('group', { name: 'Голосовой ввод' })).toBeNull();
    expect(within(dialog).queryByRole('group', { name: 'Счет над «Записать»' })).toBeNull();
    await user.click(document.querySelector('.sheet-backdrop')!);
    // С клавиатурой телефона «Записать» — справа вверху, рядом со значком «Вид ввода».
    expect(within(document.querySelector('.topbar') as HTMLElement).getByRole('button', { name: 'Вид ввода' })).toBeTruthy();
    expect(within(document.querySelector('.topbar') as HTMLElement).getByRole('button', { name: 'Записать' })).toBeTruthy();
  });
});
