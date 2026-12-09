import { useEffect, useRef, useState } from 'react';
import { haptic } from '../telegram';

/** На сколько пикселей потянуть, чтобы при отпускании обновилось. */
export const PULL_THRESHOLD = 64;
/** Дальше индикатор не едет. */
const PULL_MAX = 96;
/** Сопротивление: палец проходит больше, чем едет индикатор. */
const RESISTANCE = 0.5;
/** Крутилка видна хотя бы столько — иначе мелькает и непонятно, обновилось ли. */
const MIN_SPIN_MS = 500;

export type PullState = 'idle' | 'pulling' | 'ready' | 'refreshing';

/**
 * «Потянуть вниз, чтобы обновить» — только когда страница в самом верху.
 * Сам жест: touchstart → touchmove (насколько потянули) → touchend (дотянули — обновляем).
 */
export function usePullToRefresh(onRefresh: () => Promise<void>): { state: PullState; offset: number } {
  const [state, setState] = useState<PullState>('idle');
  const [offset, setOffsetState] = useState(0);
  const offsetNow = useRef(0);
  const setOffset = (v: number) => {
    offsetNow.current = v;
    setOffsetState(v);
  };
  const start = useRef<number | null>(null);
  const busy = useRef(false);
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;

  useEffect(() => {
    const atTop = () => Math.max(window.scrollY, document.scrollingElement?.scrollTop ?? 0) <= 0;

    const onStart = (e: TouchEvent) => {
      if (busy.current || e.touches.length !== 1 || !atTop()) return;
      start.current = e.touches[0]!.clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (start.current === null || busy.current) return;
      const dy = e.touches[0]!.clientY - start.current;
      if (dy <= 0 || !atTop()) {
        setOffset(0);
        setState('idle');
        return;
      }
      const next = Math.min(PULL_MAX, dy * RESISTANCE);
      setOffset(next);
      setState(next >= PULL_THRESHOLD ? 'ready' : 'pulling');
    };
    const onEnd = () => {
      if (start.current === null) return;
      start.current = null;
      if (offsetNow.current < PULL_THRESHOLD || busy.current) {
        setState('idle');
        setOffset(0);
        return;
      }
      busy.current = true;
      setState('refreshing');
      setOffset(PULL_THRESHOLD);
      haptic.tap();
      const began = Date.now();
      void refresh
        .current()
        .catch(() => undefined)
        .then(() => new Promise((r) => setTimeout(r, Math.max(0, MIN_SPIN_MS - (Date.now() - began)))))
        .then(() => {
          busy.current = false;
          setState('idle');
          setOffset(0);
        });
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: true });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- обработчики живут всё время экрана, свежие данные — через ref.
  }, []);

  return { state, offset };
}
