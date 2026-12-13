import { beforeEach, describe, expect, it } from 'vitest';
import { hands } from '../test/builders';
import { seedMatch, setSettings } from '../test/store';
import { button, currentScreen, freshApp, renderApp, screen, store } from '../test/ui';

beforeEach(freshApp);

const five = () => [hands.made(), hands.made(), hands.made(), hands.made(), hands.made()];
const strokes = () => document.querySelectorAll('[data-testid="deal-strokes"] .deal-stroke').length;

describe('записка: строка сдач', () => {
  it('строка сдач со штрихами: сдающий, круг, штрих на каждую сдачу и следующую', async () => {
    setSettings({ ledgerCollapsed: true });
    const matchId = seedMatch({ hands: five() });
    const user = renderApp({ name: 'scoresheet', matchId });
    expect(screen.getByTestId('next-deal').textContent).toBe('Сдача 6 · сдают Вы');
    expect(screen.queryByText(/круг/i)).toBeNull();
    expect(strokes()).toBe(6);
    expect(document.querySelectorAll('.deal-strokes__round')).toHaveLength(2);
    await user.click(button('Все сдачи · 5'));
    // Развернуто: штрихи остаются, а сдающего не дублируем — он в строке следующей сдачи записки.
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

});
