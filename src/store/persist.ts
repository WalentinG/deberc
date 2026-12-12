// Сохранение стора в localStorage (persist): что сохраняется, миграции и разовые сбросы при чтении.
// ФОРМАТ НЕ МЕНЯТЬ без миграции: старые сохранения и облако должны читаться (тесты — store.test.ts, «сохранение»).
import type { PersistOptions } from 'zustand/middleware';
import type { Match } from '../domain/types';
import { knownThemeId, withThemeReset } from '../themes/themes';
import { withNextDealerOn, withSettingsReset } from './appSettings';
import type { State } from './state';

type Saved = Pick<State, 'matches' | 'deleted' | 'shared' | 'people' | 'settingsAt' | 'themeId' | 'settings' | 'defaultRules'>;

export const persistOptions: PersistOptions<State, Saved> = {
  name: 'deberts-notes',
  version: 2,
  // 1 → 2: у сдач появился updatedAt (синхронизация сдач по отдельности) — старым ставим время записи.
  migrate: (persisted, version) => migratePersisted(persisted, version) as never,
  // Удалённая или неизвестная тема из старого сохранения (например, «Зелёное сукно») — тема по умолчанию.
  // Разовый сброс темы (THEME_RESET): старое сохранение получает тему по умолчанию; время настроек — сейчас,
  // чтобы старые настройки из облака её не перебили.
  merge: (persisted, current) => {
    const saved = (persisted ?? {}) as Partial<State>;
    const loaded = { ...current, ...saved, themeId: knownThemeId(saved.themeId ?? current.themeId) };
    const themed = withThemeReset({ themeId: loaded.themeId, settings: loaded.settings });
    // Разовое включение «Кто сдаёт следующим» всем (NEXT_DEALER_RESET); дальше выбор игрока сохраняется.
    const dealer = { ...themed, settings: withNextDealerOn(themed.settings) };
    // Разовый сброс всех настроек к значениям нового пользователя (SETTINGS_RESET) — только у сохранений: новая
    // установка и так с ними. Язык, расчёт и выбор про статистику остаются.
    const reset = persisted ? withSettingsReset({ ...dealer, defaultRules: loaded.defaultRules }) : dealer;
    return reset.settings === loaded.settings ? loaded : { ...loaded, ...reset, settingsAt: Date.now() };
  },
  // Навигацию не сохраняем — после перезапуска открываемся на главной.
  partialize: (s) => ({
    matches: s.matches,
    deleted: s.deleted,
    shared: s.shared,
    people: s.people,
    settingsAt: s.settingsAt,
    themeId: s.themeId,
    settings: s.settings,
    defaultRules: s.defaultRules,
  }),
};

/** Миграции сохранённого стора (persist). Чистая функция — проверяется в store.test.ts. */
export function migratePersisted(persisted: unknown, version: number): unknown {
  const saved = (persisted ?? {}) as { matches?: Match[] };
  if (version < 2 && Array.isArray(saved.matches)) {
    return {
      ...saved,
      matches: saved.matches.map((m) =>
        Array.isArray(m?.hands) ? { ...m, hands: m.hands.map((h) => (h.updatedAt === undefined ? { ...h, updatedAt: h.createdAt } : h)) } : m,
      ),
    };
  }
  return saved;
}
