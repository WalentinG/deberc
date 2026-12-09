import { tr } from '../i18n';
import { resolveSeriesOptions, resolveSeriesPrefs, type SeriesPrefs, type SeriesSummary } from '../domain/series';
import { seriesTotalText } from '../format';
import { useStore } from '../store';

/** Настройки серий (Настройки → Серии) со значениями по умолчанию. */
export function useSeriesPrefs(): SeriesPrefs {
  const settings = useStore((s) => s.settings);
  return resolveSeriesPrefs(settings);
}

/**
 * Общий расчёт серии: по строке на валюту — «Вы → Мы: 140 грн» и «по 70 грн с игрока». Суммы считает домен.
 * Общий расчёт выключен у этой серии (или, если у неё нет своих настроек, в Настройках) или партий с расчётом нет —
 * ничего не показывает.
 */
export function SeriesTotals({ series }: { series: SeriesSummary }) {
  const { totals } = resolveSeriesOptions(series.options, useSeriesPrefs());
  if (!totals) return null;
  // Играли без расчёта — показывать нечего: блок «Общий расчёт» не рисуется вовсе.
  if (series.totals.length === 0) return null;
  return (
    <>
      {series.totals.map((total) => {
        const text = seriesTotalText(total, series.names);
        return (
          <span key={total.currency} className="series-total">
            <b className="series-total__main">{text.main}</b>
            {text.perPlayer && <span className="muted small">{text.perPlayer}</span>}
          </span>
        );
      })}
    </>
  );
}

/** Подпись чипа серии: «Серия · партия 3 · 2 : 1». Счёт — со сторон партии, рядом с которой стоит чип. */
export const seriesChipText = (series: Pick<SeriesSummary, 'wins'>, no: number): string =>
  tr(`Серия · партия ${no} · ${series.wins[0]} : ${series.wins[1]}`);

/**
 * Небольшой спокойный чип-ссылка на экран серии: «Серия · партия 3 · 2 : 1» — в записке и на главной.
 * Счёт — со сторон партии, рядом с которой стоит чип (слева её первая пара).
 */
export function SeriesChip({ series, no }: { series: SeriesSummary; no: number }) {
  const go = useStore((s) => s.go);
  return (
    <button type="button" className="series-chip" data-testid="series-line" onClick={() => go({ name: 'series', seriesId: series.id })}>
      <span className="series-chip__dot" aria-hidden="true" />
      {seriesChipText(series, no)}
    </button>
  );
}
