// Помощники для тестов, которым нужен стор приложения.

import type { SeriesLink, SeriesOptions, SeriesStart } from '../domain/series';
import type { HandInput, Rules, Stake, TeamId } from '../domain/types';
import { useStore, type AppSettings, type Screen } from '../store';
import { input, klabor } from './builders';

/** Возвращает стор к состоянию «только что установили приложение». */
export function resetStore(): void {
  localStorage.clear();
  useStore.setState(useStore.getInitialState(), true);
}

interface SeedOptions {
  rules?: Rules;
  hands?: Partial<HandInput>[];
  names?: Record<TeamId, string>;
  firstDealer?: TeamId;
  finished?: boolean;
  /** Начальный счёт (партию продолжили с бумаги). */
  start?: Record<TeamId, number>;
  /** Расчёт (игра на интерес). */
  stake?: Stake;
  /** Серия: продолжить открытую или начать вместе с прошлой партией (см. seedSeries). */
  series?: SeriesStart;
  /** Свои настройки серии у этой партии. */
  seriesOptions?: SeriesOptions;
}

/** Создаёт в сторе партию со сдачами и возвращает её id. */
export function seedMatch(options: SeedOptions = {}): string {
  const { rules = klabor, hands = [], names = { A: 'Мы', B: 'Вы' }, firstDealer = 'A', finished = false, start, stake, series, seriesOptions } = options;
  const s = useStore.getState();
  const id = s.createMatch(
    { A: { name: names.A, players: ['', ''] }, B: { name: names.B, players: ['', ''] } },
    { ...rules },
    firstDealer,
    start,
    stake,
    series,
    seriesOptions,
  );
  for (const h of hands) s.addHand(id, input(h));
  if (finished) s.finishMatch(id);
  return id;
}

/**
 * Создаёт серию партий (как «Реванш» за «Реваншем») и возвращает id партий по порядку игры и id серии.
 * Каждая партия — набор опций seedMatch; одна партия серию не образует.
 */
export function seedSeries(games: SeedOptions[]): { ids: string[]; seriesId: string } {
  const ids: string[] = [];
  games.forEach((game, i) => {
    const series: SeriesLink | undefined =
      i === 0 ? undefined : i === 1 ? { kind: 'start', withMatch: ids[0]! } : { kind: 'join', seriesId: seriesIdOf(ids[0]!) };
    ids.push(seedMatch({ ...game, series }));
  });
  return { ids, seriesId: seriesIdOf(ids[0]!) };
}
const seriesIdOf = (matchId: string): string => useStore.getState().matches.find((m) => m.id === matchId)?.seriesId ?? '';

/** Открывает экран (как будто пользователь перешёл на него с главной). */
export function openScreen(screen: Screen): void {
  useStore.getState().reset(screen);
}

export function setSettings(patch: Partial<AppSettings>): void {
  useStore.getState().patchSettings(patch);
}
