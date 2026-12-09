import { tr } from '../i18n';
import type { SeriesSummary } from '../domain/series';
import { seriesTotalText } from '../format';
import { useStore } from '../store';

/** Общий расчёт серии: по строке на валюту — «Вы → Мы: 140 грн» и «по 70 грн с игрока». Суммы считает домен. */
export function SeriesTotals({ series }: { series: SeriesSummary }) {
  if (series.totals.length === 0) return <span className="muted small">{tr('Партий с расчётом пока нет')}</span>;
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

/**
 * Неяркая строка-ссылка на экран серии: «серия: партия 3 · 2 : 0».
 * Счёт — со сторон партии, рядом с которой стоит строка (слева её первая пара).
 */
export function SeriesLine({ series, no, wording = 'line' }: { series: SeriesSummary; no: number; wording?: 'line' | 'home' }) {
  const go = useStore((s) => s.go);
  const score = `${series.wins[0]} : ${series.wins[1]}`;
  return (
    <button className="series-line" data-testid="series-line" onClick={() => go({ name: 'series', seriesId: series.id })}>
      {wording === 'home' ? tr(`партия ${no} серии · ${score}`) : tr(`серия: партия ${no} · ${score}`)}
    </button>
  );
}
