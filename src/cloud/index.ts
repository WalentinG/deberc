// Подключение синхронизации к приложению: Telegram CloudStorage ↔ zustand-стор.

import { useStore } from '../store';
import { knownThemeId } from '../themes/themes';
import { cloudStorage } from '../telegram';
import type { Snapshot } from './codec';
import { createCloudSync, type CloudScope, type SyncHost } from './sync';
import { syncNow } from '../api';
import { telegramCloud } from './telegramCloud';

const readStore = (): Snapshot => {
  const s = useStore.getState();
  return {
    matches: s.matches,
    deleted: s.deleted,
    prefs: { themeId: s.themeId, settings: s.settings, defaultRules: s.defaultRules },
    prefsAt: s.settingsAt ?? 0,
  };
};

export const storeHost: SyncHost = {
  read: readStore,
  write: (snapshot) =>
    useStore.setState({
      matches: snapshot.matches,
      deleted: snapshot.deleted,
      // Удалённая тема с другого устройства (например, 'felt') — тема по умолчанию.
      themeId: knownThemeId(snapshot.prefs.themeId),
      settings: snapshot.prefs.settings,
      defaultRules: snapshot.prefs.defaultRules,
      settingsAt: snapshot.prefsAt || undefined,
    }),
  // Навигация и окна облаку не интересны — реагируем только на данные.
  subscribe: (cb) =>
    useStore.subscribe((s, prev) => {
      if (
        s.matches !== prev.matches ||
        s.deleted !== prev.deleted ||
        s.settings !== prev.settings ||
        s.themeId !== prev.themeId ||
        s.defaultRules !== prev.defaultRules
      ) {
        cb();
      }
    }),
  onStatus: (cloud) => {
    if (useStore.getState().cloud !== cloud) useStore.setState({ cloud });
  },
};

let active: ReturnType<typeof createCloudSync> | null = null;

/**
 * Облако и сервер вместе: пока на этом телефоне вошли на сервер (есть профиль), партии синхронизирует сервер —
 * он главнее; облако Telegram тогда хранит только настройки (тема, вид записки, правила по умолчанию) и партии
 * не читает и не пишет (старые копии в облаке не стираются). Не вошли или сервера нет — облако, как раньше, всё.
 */
export const cloudScope = (): CloudScope => (useStore.getState().account.profile ? 'prefs' : 'all');

/**
 * «Потянуть, чтобы обновить»: перечитывает сохранённое на телефоне, подтягивает облако Telegram
 * (то, что поменяли на другом устройстве) и сверяется с сервером, если вошли.
 */
export async function refreshData(): Promise<void> {
  await useStore.persist?.rehydrate();
  if (active) await active.pull();
  await syncNow();
}

/** Запускает синхронизацию, если приложение открыто в Telegram с облачным хранилищем. В браузере ничего не делает. */
export function startCloudSync(): void {
  if (!cloudStorage) return;
  const sync = createCloudSync(telegramCloud(cloudStorage), storeHost, { scope: cloudScope });
  active = sync;
  void sync.pull();
  // Свернули — дописываем сразу; вернулись — подтягиваем то, что изменили на другом устройстве.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void sync.flush();
    else void sync.pull();
  });
}
