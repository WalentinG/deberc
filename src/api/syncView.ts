// Что интерфейс знает о синхронизации партий с сервером (кладётся в стор приложения, не сохраняется).

/** idle — ничего не делаем; syncing — идёт обмен; error — последняя попытка не удалась (повторим сами). */
export type SyncPhase = 'idle' | 'syncing' | 'error';

export interface SyncView {
  /** Синхронизация включена: сервер настроен и на этом телефоне вошли. */
  enabled: boolean;
  phase: SyncPhase;
  /** Когда последний раз обменялись с сервером (мс); null — ещё ни разу. */
  lastSyncAt: number | null;
  /** Сколько записей (партий, сдач, удалений) ждут отправки. */
  pending: number;
}

export const SYNC_OFF_VIEW: SyncView = { enabled: false, phase: 'idle', lastSyncAt: null, pending: 0 };
