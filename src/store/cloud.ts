// Статусы фоновых синхронизаций (облако Telegram, сервер) и кэши общего доступа. Пишут сюда cloud/ и api/.
import { SIGNED_OUT_VIEW, type AccountView } from '../api/account';
import type { PlayedWith } from '../api/client';
import { EMPTY_SHARED, type SharedState } from '../api/shareModel';
import { SYNC_OFF_VIEW, type SyncView } from '../api/syncView';
import type { Slice } from './state';

/** off — облака нет (браузер, старый Telegram); ok — синхронизируется; error — облако не ответило. */
export type CloudStatus = 'off' | 'ok' | 'error';

export interface CloudSlice {
  /** Где сейчас хранятся данные: только здесь, в облаке Telegram, или облако не отвечает. Не сохраняется. */
  cloud: CloudStatus;
  /** Вход на сервер и режим соединения (см. api/account.ts). Не сохраняется: токен и профиль — в своих ключах localStorage. */
  account: AccountView;
  /** Синхронизация партий с сервером (см. api/sync.ts): когда была, сколько ждёт отправки. Не сохраняется. */
  sync: SyncView;
  /** Общий доступ: мои роли в общих партиях и группах, их участники (api/shareModel.ts). Сохраняется — работает без сети. */
  shared: SharedState;
  /** «С кем играл» (GET /v1/people) — кэш для выбора игроков без сети. userId — чей кэш. */
  people: { userId: number | null; list: PlayedWith[] };
  /** По каким партиям / группам в этом запуске создали приглашение — их записка сверяется часто. Не сохраняется. */
  liveHints: Record<string, true>;
}

export const createCloud: Slice<CloudSlice> = () => ({
  cloud: 'off',
  account: SIGNED_OUT_VIEW,
  sync: SYNC_OFF_VIEW,
  shared: EMPTY_SHARED,
  people: { userId: null, list: [] },
  liveHints: {},
});
