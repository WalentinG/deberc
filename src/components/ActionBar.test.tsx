import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ActionBar, splitActions, type BarAction } from './ActionBar';
import type { IconName } from './Icon';

const ICONS: IconName[] = ['share', 'undo', 'coins', 'flag', 'trash'];
const make = (n: number, extra: Partial<BarAction> = {}): BarAction[] =>
  ICONS.slice(0, n).map((icon, i) => ({ icon, label: `Действие ${i + 1}`, onClick: vi.fn(), ...extra }));

const bar = () => within(screen.getByRole('group', { name: 'Действия' }));
const shown = () => bar().getAllByRole('button').map((b) => b.getAttribute('aria-label'));

describe('ActionBar — капсула действий вверху', () => {
  it('нет действий — ничего не рисует', () => {
    const { container } = render(<ActionBar actions={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('одно действие — один значок, без «⋯»', async () => {
    const actions = make(1);
    render(<ActionBar actions={actions} />);
    expect(shown()).toEqual(['Действие 1']);
    await userEvent.click(bar().getByRole('button', { name: 'Действие 1' }));
    expect(actions[0]!.onClick).toHaveBeenCalledOnce();
  });

  it('два и три действия — все значками', () => {
    const { unmount } = render(<ActionBar actions={make(2)} />);
    expect(shown()).toEqual(['Действие 1', 'Действие 2']);
    unmount();
    render(<ActionBar actions={make(3)} />);
    expect(shown()).toEqual(['Действие 1', 'Действие 2', 'Действие 3']);
  });

  it('пять действий — два значка и «⋯»; «⋯» открывает меню сверху с остальными тремя', async () => {
    const actions = make(5);
    render(<ActionBar actions={actions} title="Партия" />);
    expect(shown()).toEqual(['Действие 1', 'Действие 2', 'Еще']);
    // Подсказка у «⋯» перечисляет, что внутри.
    expect(bar().getByRole('button', { name: 'Еще' }).textContent).toBe('Действие 3, Действие 4, Действие 5');
    await userEvent.click(bar().getByRole('button', { name: 'Еще' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Партия' }));
    expect(sheet.getAllByRole('button').map((b) => b.textContent)).toEqual(['Действие 3', 'Действие 4', 'Действие 5']);
    expect(screen.getByRole('dialog', { name: 'Партия' }).className).toContain('sheet--top');
    await userEvent.click(sheet.getByRole('button', { name: 'Действие 4' }));
    expect(actions[3]!.onClick).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('недоступное действие — disabled и не нажимается', async () => {
    const actions = make(2);
    actions[1] = { ...actions[1]!, disabled: true, hint: 'пока нечего' };
    render(<ActionBar actions={actions} />);
    const btn = bar().getByRole('button', { name: 'Действие 2' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    await userEvent.click(btn);
    expect(actions[1]!.onClick).not.toHaveBeenCalled();
  });

  it('подсказка — описание значка (aria-describedby) и всплывающая подпись', () => {
    render(<ActionBar actions={[{ icon: 'undo', label: 'Отменить последнюю сдачу', hint: 'сдача 3', onClick: () => {} }]} />);
    const btn = bar().getByRole('button', { name: 'Отменить последнюю сдачу' });
    expect(btn.getAttribute('title')).toBe('Отменить последнюю сдачу — сдача 3');
    expect(document.getElementById(btn.getAttribute('aria-describedby')!)!.textContent).toBe('сдача 3');
  });

  it('опасное действие выделено — и значком, и пунктом в «⋯»', async () => {
    render(<ActionBar actions={make(1, { danger: true })} />);
    expect(bar().getByRole('button', { name: 'Действие 1' }).className).toContain('danger');
    const many = make(4);
    many[3] = { ...many[3]!, danger: true };
    render(<ActionBar actions={many} />);
    const bars = screen.getAllByRole('group', { name: 'Действия' });
    await userEvent.click(within(bars[1]!).getByRole('button', { name: 'Еще' }));
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Действие 4' }).className).toContain('danger');
  });

  it('splitActions: до трех — все значками, больше — два значка и остальное в «⋯»', () => {
    expect(splitActions([1, 2, 3])).toEqual({ icons: [1, 2, 3], more: [] });
    expect(splitActions([1, 2, 3, 4])).toEqual({ icons: [1, 2], more: [3, 4] });
  });
});
