// @vitest-environment happy-dom
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PULL_THRESHOLD, usePullToRefresh } from './usePullToRefresh';

function Probe({ onRefresh }: { onRefresh: () => Promise<void> }) {
  const { state, offset } = usePullToRefresh(onRefresh);
  return <div data-testid="p" data-state={state} data-offset={offset} />;
}

const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y: number) =>
  fireEvent[type](document, { touches: type === 'touchEnd' ? [] : [{ clientY: y }] });

afterEach(() => {
  vi.useRealTimers();
  window.scrollTo = () => undefined;
});

describe('потянуть вниз, чтобы обновить', () => {
  it('дотянули и отпустили в самом верху — обновляет один раз, потом индикатор прячется', async () => {
    vi.useFakeTimers();
    const onRefresh = vi.fn(async () => undefined);
    const { getByTestId } = render(<Probe onRefresh={onRefresh} />);
    touch('touchStart', 100);
    touch('touchMove', 100 + PULL_THRESHOLD * 2 + 10);
    expect(getByTestId('p').dataset.state).toBe('ready');
    touch('touchEnd', 0);
    expect(getByTestId('p').dataset.state).toBe('refreshing');
    expect(onRefresh).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(getByTestId('p').dataset.state).toBe('idle');
    expect(getByTestId('p').dataset.offset).toBe('0');
  });

  it('потянули чуть-чуть — не обновляет, индикатор возвращается', () => {
    const onRefresh = vi.fn(async () => undefined);
    const { getByTestId } = render(<Probe onRefresh={onRefresh} />);
    touch('touchStart', 100);
    touch('touchMove', 130);
    expect(getByTestId('p').dataset.state).toBe('pulling');
    touch('touchEnd', 0);
    expect(onRefresh).not.toHaveBeenCalled();
    expect(getByTestId('p').dataset.offset).toBe('0');
  });

  it('страница прокручена вниз — жест не срабатывает (это обычная прокрутка)', () => {
    const onRefresh = vi.fn(async () => undefined);
    Object.defineProperty(window, 'scrollY', { value: 200, configurable: true });
    try {
      const { getByTestId } = render(<Probe onRefresh={onRefresh} />);
      touch('touchStart', 100);
      touch('touchMove', 400);
      touch('touchEnd', 0);
      expect(onRefresh).not.toHaveBeenCalled();
      expect(getByTestId('p').dataset.state).toBe('idle');
    } finally {
      Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    }
  });

  it('тянут вверх — ничего', () => {
    const onRefresh = vi.fn(async () => undefined);
    render(<Probe onRefresh={onRefresh} />);
    touch('touchStart', 300);
    touch('touchMove', 100);
    touch('touchEnd', 0);
    expect(onRefresh).not.toHaveBeenCalled();
  });
});
