// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { supportsWakeLock, useWakeLock } from './useWakeLock';

// Подменяем Screen Wake Lock API: каждая просьба возвращает «замок», который можно отпустить.
function stubWakeLock() {
  const released = vi.fn(async () => {});
  const request = vi.fn(async () => ({ release: released }));
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
  return { request, released };
}

let visibility: DocumentVisibilityState = 'visible';
beforeEach(() => {
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { get: () => visibility, configurable: true });
});
afterEach(() => {
  delete (navigator as unknown as { wakeLock?: unknown }).wakeLock;
});

const flush = () => act(async () => {});

describe('экран не гаснет (useWakeLock)', () => {
  it('без API — ничего не делает и не падает', () => {
    expect(supportsWakeLock()).toBe(false);
    expect(() => renderHook(() => useWakeLock(true))).not.toThrow();
  });

  it('active=true просит не гасить экран, false — отпускает', async () => {
    const { request, released } = stubWakeLock();
    expect(supportsWakeLock()).toBe(true);
    const { rerender } = renderHook(({ on }) => useWakeLock(on), { initialProps: { on: true } });
    await flush();
    expect(request).toHaveBeenCalledWith('screen');
    rerender({ on: false });
    await flush();
    expect(released).toHaveBeenCalledTimes(1);
  });

  it('active=false — не просит', async () => {
    const { request } = stubWakeLock();
    renderHook(() => useWakeLock(false));
    await flush();
    expect(request).not.toHaveBeenCalled();
  });

  it('после возвращения в приложение (visibilitychange) просит снова', async () => {
    const { request } = stubWakeLock();
    renderHook(() => useWakeLock(true));
    await flush();
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('отказ браузера — молча', async () => {
    const request = vi.fn(async () => {
      throw new Error('NotAllowedError');
    });
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    renderHook(() => useWakeLock(true));
    await flush();
    expect(request).toHaveBeenCalled();
  });

  it('размонтировали, пока ждали ответа — замок сразу отпускается', async () => {
    const { request, released } = stubWakeLock();
    const { unmount } = renderHook(() => useWakeLock(true));
    unmount();
    await flush();
    expect(request).toHaveBeenCalled();
    expect(released).toHaveBeenCalledTimes(1);
  });
});
