// Отложенная загрузка редких экранов: их код не входит в первый файл сборки и подгружается в фоне сразу после запуска.
//
// Главная, новая партия, записка, ввод сдачи и итоги — в основном файле (App.tsx импортирует их напрямую).
// Остальные экраны объявлены здесь через lazyScreen: отдельный файл на экран (общие части Vite выносит сам).
// Новый редкий экран — строка здесь; экран из «пути игрока за столом» — обычный импорт в App.tsx.

import { lazy, Suspense, useState, type ComponentType } from 'react';

const loaders: (() => Promise<unknown>)[] = [];

/**
 * Экран, который грузится при первом открытии (или заранее — preloadScreens). Уже загруженный рисуется сразу,
 * без Suspense: после фоновой загрузки переход на экран такой же мгновенный, как раньше.
 */
function lazyScreen<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  let Loaded: ComponentType<P> | null = null;
  let pending: Promise<{ default: ComponentType<P> }> | null = null;
  const fetch = () =>
    (pending ??= load().then(
      (component) => {
        Loaded = component;
        return { default: component };
      },
      (error: unknown) => {
        // Сеть пропала — следующая попытка (фоновая или открытие экрана) загрузит заново.
        pending = null;
        throw error;
      },
    ));
  loaders.push(fetch);
  const Lazy = lazy(fetch) as unknown as ComponentType<P>;
  return function LazyScreen(props: P) {
    // Способ показа выбирается один раз на открытие экрана — иначе экран перемонтировался бы после загрузки.
    const [Direct] = useState(() => Loaded);
    if (Direct) return <Direct {...props} />;
    return (
      <Suspense fallback={null}>
        <Lazy {...props} />
      </Suspense>
    );
  };
}

/** Загрузить все отложенные экраны (в фоне после запуска; в тестах — до рендера). Ошибки сети не мешают. */
export const preloadScreens = (): Promise<unknown> => Promise.allSettled(loaders.map((load) => load()));

export const SeriesScreen = lazyScreen(() => import('./SeriesScreen').then((m) => m.SeriesScreen));
export const NewRoundRobinScreen = lazyScreen(() => import('./NewRoundRobinScreen').then((m) => m.NewRoundRobinScreen));
export const RoundRobinScreen = lazyScreen(() => import('./RoundRobinScreen').then((m) => m.RoundRobinScreen));
export const RoundRobinSeatingScreen = lazyScreen(() => import('./RoundRobinSeatingScreen').then((m) => m.RoundRobinSeatingScreen));
export const HistoryScreen = lazyScreen(() => import('./HistoryScreen').then((m) => m.HistoryScreen));
export const SettingsScreen = lazyScreen(() => import('./SettingsScreen').then((m) => m.SettingsScreen));
export const SeriesSettingsScreen = lazyScreen(() => import('./SeriesSettingsScreen').then((m) => m.SeriesSettingsScreen));
export const AppearanceScreen = lazyScreen(() => import('./AppearanceScreen').then((m) => m.AppearanceScreen));
export const LedgerFormatScreen = lazyScreen(() => import('./MarksScreen').then((m) => m.LedgerFormatScreen));
export const MarkStyleScreen = lazyScreen(() => import('./MarksScreen').then((m) => m.MarkStyleScreen));
export const LedgerFontScreen = lazyScreen(() => import('./MarksScreen').then((m) => m.LedgerFontScreen));
export const DealerStyleScreen = lazyScreen(() => import('./MarksScreen').then((m) => m.DealerStyleScreen));
export const ScoreHeaderScreen = lazyScreen(() => import('./MarksScreen').then((m) => m.ScoreHeaderScreen));
export const HandOrderScreen = lazyScreen(() => import('./MarksScreen').then((m) => m.HandOrderScreen));
export const DealBarScreen = lazyScreen(() => import('./MarksScreen').then((m) => m.DealBarScreen));
export const ChangelogScreen = lazyScreen(() => import('./ChangelogScreen').then((m) => m.ChangelogScreen));
export const HowToScreen = lazyScreen(() => import('./HelpScreens').then((m) => m.HowToScreen));
export const RulesHelpScreen = lazyScreen(() => import('./HelpScreens').then((m) => m.RulesHelpScreen));
export const DisputesScreen = lazyScreen(() => import('./HelpScreens').then((m) => m.DisputesScreen));
export const AchievementsHelpScreen = lazyScreen(() => import('./AchievementsHelpScreen').then((m) => m.AchievementsHelpScreen));
export const HomeScreenGuide = lazyScreen(() => import('./HomeScreenGuide').then((m) => m.HomeScreenGuide));
export const AppQrScreen = lazyScreen(() => import('./AppQrScreen').then((m) => m.AppQrScreen));
export const WordInputScreen = lazyScreen(() => import('./WordInputScreen').then((m) => m.WordInputScreen));
export const ProfileScreen = lazyScreen(() => import('./ProfileScreen').then((m) => m.ProfileScreen));
export const InviteScreen = lazyScreen(() => import('./InviteScreen').then((m) => m.InviteScreen));
export const ShareScreen = lazyScreen(() => import('./ShareScreen').then((m) => m.ShareScreen));
