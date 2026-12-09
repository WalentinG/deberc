import { useEffect } from 'react';

// Экран не гаснет, пока active = true (Screen Wake Lock API). Браузер сам снимает блокировку,
// когда приложение сворачивают, поэтому при возвращении (visibilitychange) просим снова.
// Нет API или запрос отклонён — молча ничего не делаем.

interface WakeLockSentinelLike {
  release(): Promise<void>;
}
interface WakeLockLike {
  request(type: 'screen'): Promise<WakeLockSentinelLike>;
}

const wakeLockApi = (): WakeLockLike | undefined =>
  (navigator as unknown as { wakeLock?: WakeLockLike }).wakeLock;

/** Устройство умеет не гасить экран. */
export const supportsWakeLock = (): boolean => Boolean(wakeLockApi());

export function useWakeLock(active: boolean): void {
  useEffect(() => {
    const api = wakeLockApi();
    if (!active || !api) return;
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    const acquire = () => {
      if (document.visibilityState !== 'visible') return;
      api
        .request('screen')
        .then((s) => {
          if (cancelled) void s.release().catch(() => {});
          else sentinel = s;
        })
        .catch(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') acquire();
    };

    acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void sentinel?.release().catch(() => {});
      sentinel = null;
    };
  }, [active]);
}
