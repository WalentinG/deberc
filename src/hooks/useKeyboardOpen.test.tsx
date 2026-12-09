import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useKeyboardOpen } from './useKeyboardOpen';

function Form() {
  useKeyboardOpen();
  return (
    <div>
      <input aria-label="очки" inputMode="numeric" />
      <input aria-label="своя клавиатура" inputMode="none" />
      <button>кнопка</button>
    </div>
  );
}

const open = () => document.documentElement.classList.contains('keyboard-open');

afterEach(() => vi.useRealTimers());

describe('клавиатура телефона (useKeyboardOpen)', () => {
  it('фокус в поле — нижние кнопки не прилипают, поле прокручивается в середину; ушли из поля — как было', () => {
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
    expect(open()).toBe(false);
  });

  it('своя цифровая клавиатура (inputMode="none") — телефонная не открывается, ничего не меняем', () => {
    const { getByLabelText } = render(<Form />);
    getByLabelText('своя клавиатура').focus();
    expect(open()).toBe(false);
  });
});
