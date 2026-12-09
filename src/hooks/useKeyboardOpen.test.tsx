import { fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useKeyboardOpen } from './useKeyboardOpen';

function Form() {
  useKeyboardOpen();
  return (
    <div>
      <input aria-label="очки" inputMode="numeric" defaultValue="56" />
      <p>пустое место</p>
      <input aria-label="своя клавиатура" inputMode="none" />
      <button>кнопка</button>
    </div>
  );
}

const open = () => document.documentElement.classList.contains('keyboard-open');

afterEach(() => vi.useRealTimers());

describe('клавиатура телефона (useKeyboardOpen)', () => {
  it('фокус в поле — нижние кнопки не прилипают, спрятанное поле прокручивается в середину; ушли из поля — как было', () => {
    vi.useFakeTimers();
    const { getByLabelText, getByText } = render(<Form />);
    const input = getByLabelText('очки');
    const scroll = vi.fn();
    input.scrollIntoView = scroll;
    input.focus();
    expect(open()).toBe(true);
    vi.advanceTimersByTime(400);
    expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
    getByText('кнопка').focus();
    // Не сразу: иначе экран перестроится посреди нажатия на кнопку.
    expect(open()).toBe(true);
    vi.advanceTimersByTime(400);
    expect(open()).toBe(false);
  });

  it('своя цифровая клавиатура (inputMode="none") — телефонная не открывается, ничего не меняем', () => {
    const { getByLabelText } = render(<Form />);
    getByLabelText('своя клавиатура').focus();
    expect(open()).toBe(false);
  });

  it('прежнее значение выделяется целиком — новая цифра его заменяет', () => {
    vi.useFakeTimers();
    const { getByLabelText } = render(<Form />);
    const input = getByLabelText('очки') as HTMLInputElement;
    input.focus();
    vi.advanceTimersByTime(1);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 2]);
  });

  it('«Готово» (Enter) на клавиатуре убирает её', () => {
    vi.useFakeTimers();
    const { getByLabelText } = render(<Form />);
    const input = getByLabelText('очки');
    input.focus();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(document.activeElement).not.toBe(input);
    vi.advanceTimersByTime(400);
    expect(open()).toBe(false);
  });

  it('нажатие на пустое место убирает клавиатуру, нажатие на кнопку — нет', () => {
    vi.useFakeTimers();
    const { getByLabelText, getByText } = render(<Form />);
    const input = getByLabelText('очки');
    input.focus();
    fireEvent.pointerDown(getByText('кнопка'));
    expect(document.activeElement).toBe(input);
    fireEvent.pointerDown(getByText('пустое место'));
    expect(document.activeElement).not.toBe(input);
    vi.advanceTimersByTime(400);
    expect(open()).toBe(false);
  });

  it('очки сдачи (data-enter="submit"): «Готово» на клавиатуре — сразу «Записать», если можно', () => {
    const save = vi.fn();
    function Hand({ canSave }: { canSave: boolean }) {
      useKeyboardOpen();
      return (
        <div className="screen">
          <input aria-label="очки сдачи" inputMode="numeric" data-enter="submit" />
          <div className="screen__footer">
            <button className="btn btn--secondary">другое</button>
            <button data-submit="" disabled={!canSave} onClick={save}>Записать</button>
          </div>
        </div>
      );
    }
    const { getByLabelText, rerender } = render(<Hand canSave={false} />);
    const input = getByLabelText('очки сдачи');
    input.focus();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(save).not.toHaveBeenCalled();
    rerender(<Hand canSave />);
    input.focus();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(save).toHaveBeenCalledTimes(1);
    expect(document.activeElement).not.toBe(input);
  });
});

describe('переход между полями при открытой клавиатуре', () => {
  it('фокус переходит без прокрутки, прокрутка страницы удерживается', () => {
    vi.useFakeTimers();
    function Two() {
      useKeyboardOpen();
      return (
        <div>
          <label>
            Мы
            <input aria-label="мы" inputMode="numeric" defaultValue="55" />
          </label>
          <label>
            Вы
            <input aria-label="вы" inputMode="numeric" defaultValue="107" />
          </label>
        </div>
      );
    }
    const { getByLabelText } = render(<Two />);
    const a = getByLabelText('мы') as HTMLInputElement;
    const b = getByLabelText('вы') as HTMLInputElement;
    a.focus();
    const focusSpy = vi.spyOn(b, 'focus');
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    Object.defineProperty(window, 'scrollY', { value: 120, configurable: true });
    fireEvent.pointerDown(b);
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(b);
    // телефон «докрутил» страницу — возвращаем на место
    Object.defineProperty(window, 'scrollY', { value: 200, configurable: true });
    vi.advanceTimersByTime(60);
    expect(scrollTo).toHaveBeenCalledWith(0, 120);
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });
});
