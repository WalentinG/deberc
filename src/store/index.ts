// Стор приложения: один zustand-стор с persist (localStorage), собранный из срезов.
//   navigation — стек экранов и окна;  matches — партии, сдачи, черновики;  settings — настройки, тема, правила по умолчанию;
//   cloud — статусы синхронизаций;  persist — что и как сохраняется.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createCloud } from './cloud';
import { createMatches } from './matches';
import { createNavigation } from './navigation';
import { persistOptions } from './persist';
import { createSettings } from './settings';
import type { State } from './state';

export const useStore = create<State>()(
  persist(
    (...a) => ({ ...createNavigation(...a), ...createMatches(...a), ...createSettings(...a), ...createCloud(...a) }),
    persistOptions,
  ),
);

export type { CloudStatus } from './cloud';
export { canRedo, joinPlayers, type MatchDraft, type UndoneHands } from './matches';
export { matchScreen, type ConfirmRequest, type ImageRequest, type Screen } from './navigation';
export { migratePersisted } from './persist';
export { freshPrefs, NEXT_DEALER_RESET, SETTINGS_RESET, setting, UNSET_SETTINGS, withNextDealerOn, withSettingsReset, type AppSettings, type SimpleSetting, type ToggleSetting } from './appSettings';
