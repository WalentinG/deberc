// «Поделиться картинкой» — модели и canvas грузятся отдельным файлом при первом нажатии (или в фоне после запуска).
// Экраны зовут эти обёртки, а не share/shareImage напрямую, — так код картинок не входит в первый файл сборки.
import type { RoundRobinSummary } from '../domain/roundRobin';
import type { SeriesSummary } from '../domain/series';
import type { Match } from '../domain/types';

const load = () => import('./shareImage');
/** Загрузить заранее (main.tsx — в фоне после первого экрана). */
export const preloadShareImage = (): Promise<unknown> => load().catch(() => undefined);

export const shareMatchImage = (match: Match): Promise<void> => load().then((s) => s.shareMatchImage(match));
export const shareEndImage = (match: Match, matches: readonly Match[]): Promise<void> => load().then((s) => s.shareEndImage(match, matches));
export const shareSeriesImage = (series: SeriesSummary): Promise<void> => load().then((s) => s.shareSeriesImage(series));
export const shareRoundRobinImage = (summary: RoundRobinSummary): Promise<void> => load().then((s) => s.shareRoundRobinImage(summary));
