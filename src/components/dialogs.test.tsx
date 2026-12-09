import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '../store';
import { resetStore } from '../test/store';
import { ActionSheet, type SheetAction } from './ActionSheet';
import { ConfirmDialog } from './ConfirmDialog';
import { Stepper, Toggle } from './Controls';
import { Keypad } from './Keypad';
import { SegmentedControl } from './SegmentedControl';

beforeEach(resetStore);

describe('ConfirmDialog — своё окно подтверждения', () => {
  const ask = (onOk = vi.fn(), over = {}) => {
    render(<ConfirmDialog />);
    // act не нужен: zustand обновляет подписчиков синхронно, а запрос уходит до взаимодействий.
    useStore.getState().ask({ title: 'Удалить партию?', text: 'Это нельзя отменить.', okLabel: 'Удалить', danger: true, onOk, ...over });
    return onOk;
  };

  it('пока никто не спрашивает — ничего не показывает', () => {
    render(<ConfirmDialog />);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('показывает заголовок, текст и мягкую красную кнопку для опасного действия', async () => {
    ask();
    const dialog = await screen.findByRole('alertdialog', { name: 'Удалить партию?' });
    expect(dialog.textContent).toContain('Это нельзя отменить.');
    expect(screen.getByRole('button', { name: 'Удалить' }).className).toBe('btn btn--danger');
  });

  it('обычное действие — обычная кнопка', async () => {
    ask(vi.fn(), { danger: false, okLabel: 'Да' });
    expect((await screen.findByRole('button', { name: 'Да' })).className).toBe('btn');
  });

  it('«ОК» — выполняет действие один раз и закрывает окно', async () => {
    const onOk = ask();
    await userEvent.click(await screen.findByRole('button', { name: 'Удалить' }));
    expect(onOk).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(useStore.getState().confirm).toBeNull();
  });

  it('«Отмена» — закрывает без действия', async () => {
    const onOk = ask();
    await userEvent.click(await screen.findByRole('button', { name: 'Отмена' }));
    expect(onOk).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('нажатие мимо окна — закрывает без действия; нажатие по самому окну — нет', async () => {
    const onOk = ask();
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(dialog);
    expect(screen.queryByRole('alertdialog')).not.toBeNull();
    fireEvent.click(dialog.parentElement!);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onOk).not.toHaveBeenCalled();
  });

  it('своя вторая кнопка: подпись и действие вместо простой «Отмены»', async () => {
    const onCancel = vi.fn();
    const onOk = ask(vi.fn(), { cancelLabel: 'Нет, записать так', onCancel });
    expect(screen.queryByRole('button', { name: 'Отмена' })).toBeNull();
    await userEvent.click(await screen.findByRole('button', { name: 'Нет, записать так' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onOk).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('нажатие мимо окна — не «вторая кнопка»: её действие не выполняется', async () => {
    const onCancel = vi.fn();
    ask(vi.fn(), { cancelLabel: 'Нет', onCancel });
    fireEvent.click((await screen.findByRole('alertdialog')).parentElement!);
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('действие может сразу открыть следующее окно', async () => {
    render(<ConfirmDialog />);
    const second = vi.fn();
    useStore.getState().ask({ title: 'Первое', okLabel: 'Дальше', onOk: () => useStore.getState().ask({ title: 'Второе', okLabel: 'Готово', onOk: second }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Дальше' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Готово' }));
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe('ActionSheet — меню «⋯»', () => {
  const setup = () => {
    const calls: string[] = [];
    const onClose = vi.fn(() => calls.push('close'));
    const actions: SheetAction[] = [
      { label: 'Отменить последнюю сдачу', hint: 'сдача 3', onClick: () => calls.push('undo') },
      { label: 'Поделиться', hint: 'скоро', disabled: true, onClick: () => calls.push('share') },
      { label: 'Удалить партию', danger: true, onClick: () => calls.push('delete') },
    ];
    render(<ActionSheet title="Партия" actions={actions} onClose={onClose} />);
    return { calls, onClose };
  };

  it('показывает действия с подсказками; опасное — мягким красным', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'Партия' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Отменить последнюю сдачу/ }).textContent).toContain('сдача 3');
    expect(screen.getByRole('button', { name: /Удалить партию/ }).className).toContain('danger');
  });

  it('без заголовка называется «Действия»', () => {
    render(<ActionSheet actions={[]} onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'Действия' })).toBeTruthy();
  });

  it('выбор действия: сначала закрывает меню, потом выполняет', async () => {
    const { calls } = setup();
    await userEvent.click(screen.getByRole('button', { name: /Удалить партию/ }));
    expect(calls).toEqual(['close', 'delete']);
  });

  it('выключенное действие не нажимается', async () => {
    const { calls } = setup();
    const share = screen.getByRole('button', { name: /Поделиться/ }) as HTMLButtonElement;
    expect(share.disabled).toBe(true);
    await userEvent.click(share);
    expect(calls).toEqual([]);
  });

  it('«Закрыть» и нажатие мимо — только закрывают', async () => {
    const { calls } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    fireEvent.click(screen.getByRole('dialog').parentElement!);
    fireEvent.click(screen.getByRole('dialog'));
    expect(calls).toEqual(['close', 'close']);
  });
});

describe('мелкие контролы', () => {
  it('Stepper: шаг, формат и границы', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<Stepper label="Штраф" value={100} format={(n) => `−${n}`} step={50} min={50} max={150} onChange={onChange} />);
    expect(screen.getByRole('group', { name: 'Штраф' }).textContent).toContain('−100');
    await userEvent.click(screen.getByRole('button', { name: 'Больше' }));
    await userEvent.click(screen.getByRole('button', { name: 'Меньше' }));
    expect(onChange.mock.calls).toEqual([[150], [50]]);

    rerender(<Stepper label="Штраф" value={150} format={String} step={50} min={50} max={150} onChange={onChange} />);
    expect((screen.getByRole('button', { name: 'Больше' }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<Stepper label="Штраф" value={50} format={String} step={50} min={50} max={150} onChange={onChange} />);
    expect((screen.getByRole('button', { name: 'Меньше' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('Toggle: сообщает новое значение; выключенный молчит', async () => {
    const onChange = vi.fn();
    const { rerender } = render(<Toggle label="Вибрация" on={false} onChange={onChange} />);
    const toggle = screen.getByRole('button', { name: 'Вибрация' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(toggle);
    expect(onChange).toHaveBeenLastCalledWith(true);
    rerender(<Toggle label="Вибрация" on disabled onChange={onChange} />);
    await userEvent.click(toggle);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('SegmentedControl: отмечает выбранное, выключенные варианты не нажимаются', async () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        label="Играем до"
        value={501}
        options={[{ value: 301, label: '301' }, { value: 501, label: '501' }, { value: 1001, label: '1001', disabled: true }]}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('button', { name: '501' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '301' }).getAttribute('aria-pressed')).toBe('false');
    await userEvent.click(screen.getByRole('button', { name: '301' }));
    await userEvent.click(screen.getByRole('button', { name: '1001' }));
    expect(onChange.mock.calls).toEqual([[301]]);
  });

  it('Keypad: 10 цифр, «Очистить» и «Стереть»', async () => {
    const onDigit = vi.fn();
    const onClear = vi.fn();
    const onBackspace = vi.fn();
    render(<Keypad onDigit={onDigit} onClear={onClear} onBackspace={onBackspace} />);
    for (const d of '1234567890') await userEvent.click(screen.getByRole('button', { name: d }));
    expect(onDigit.mock.calls.map((c) => c[0]).join('')).toBe('1234567890');
    await userEvent.click(screen.getByRole('button', { name: 'Очистить' }));
    await userEvent.click(screen.getByRole('button', { name: 'Стереть' }));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onBackspace).toHaveBeenCalledTimes(1);
  });
});
