import { beforeEach, describe, expect, it } from 'vitest';
import { hands } from '../test/builders';
import { seedMatch, setSettings } from '../test/store';
import { button, currentScreen, freshApp, queryButton, renderApp, screen, store } from '../test/ui';

beforeEach(freshApp);

const five = () => [hands.made(), hands.made(), hands.made(), hands.made(), hands.made()];
const strokes = () => document.querySelectorAll('[data-testid="deal-strokes"] .deal-stroke').length;

describe('записка: строка сдач', () => {
  it('по умолчанию — со штрихами: сдающий, круг, штрих на каждую сдачу и следующую', async () => {
    setSettings({ ledgerCollapsed: true });
    const matchId = seedMatch({ hands: five() });
    const user = renderApp({ name: 'scoresheet', matchId });
    expect(screen.getByTestId('next-deal').textContent).toBe('Сдача 6 · сдают Вы');
    expect(screen.getByText('круг 2')).toBeTruthy();
    expect(strokes()).toBe(6);
    expect(document.querySelectorAll('.deal-strokes__round')).toHaveLength(2);
    await user.click(button('Все сдачи · 5'));
    // Развёрнуто: штрихи остаются, а сдающего не дублируем — он в строке следующей сдачи записки.
    expect(store().settings.ledgerCollapsed).toBe(false);
    expect(strokes()).toBe(6);
    expect(screen.getByTestId('next-deal').classList.contains('sr-only')).toBe(true);
    expect(button('Свернуть')).toBeTruthy();
  });

  it('нажатие на сдающего открывает ввод сдачи', async () => {
    setSettings({ ledgerCollapsed: true });
    const matchId = seedMatch({ hands: five() });
    const user = renderApp({ name: 'scoresheet', matchId });
    await user.click(screen.getByTestId('next-deal'));
    expect(currentScreen()).toEqual({ name: 'hand', matchId });
  });

  it('«Спокойная» — как раньше: плашка и «Все сдачи · N» текстом, без штрихов', () => {
    setSettings({ dealBar: 'calm', ledgerCollapsed: true });
    renderApp({ name: 'scoresheet', matchId: seedMatch({ hands: five() }) });
    expect(strokes()).toBe(0);
    expect(button('Все сдачи · 5').textContent).toContain('Все сдачи · 5');
    expect(screen.getByTestId('next-deal').textContent).toBe('Сдача 6 · сдают Вы');
  });

  it('настройка «Строка сдач»: первая в «Виде записки», экран с превью, выбор сохраняется', async () => {
    const user = renderApp({ name: 'settings' });
    const section = [...document.querySelectorAll('.card.list')].find((g) => g.textContent!.includes('Формат счёта'))!;
    expect(section.querySelector('button')!.textContent).toContain('Строка сдач');
    expect(section.querySelector('button')!.textContent).toContain('Со штрихами');
    await user.click(section.querySelector('button')!);
    expect(currentScreen()).toEqual({ name: 'dealBar' });
    expect(screen.getByTestId('deal-bar-preview').querySelectorAll('.deal-stroke').length).toBeGreaterThan(0);
    await user.click(button(/^Спокойная/));
    expect(store().settings.dealBar).toBe('calm');
    expect(screen.getByTestId('deal-bar-preview').querySelectorAll('.deal-stroke')).toHaveLength(0);
    expect(queryButton(/^Со штрихами/)).toBeTruthy();
  });
});
