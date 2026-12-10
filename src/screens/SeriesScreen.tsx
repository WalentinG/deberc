import { tr } from '../i18n';
import { ActionBar, type BarAction } from '../components/ActionBar';
import { Badge } from '../components/Chip';
import { seriesStats } from '../components/endSummary';
import { resolveLedgerView } from '../components/ledgerView';
import { TeamStatsCard } from '../components/TeamStatsCard';
import { Icon } from '../components/Icon';
import { Screen, TopBar } from '../components/Screen';
import { SeriesTotals, useSeriesPrefs } from '../components/SeriesBits';
import { resolveSeriesOptions, seriesRows, seriesSummary, type SeriesMatchRow, type SeriesSummary } from '../domain/series';
import { duration, matchesCount, seriesAutoCloseTitle, seriesWhen } from '../format';
import { matchScreen, useStore } from '../store';
import { askCloseSeries, askDeleteGroup, askReopenSeries } from '../actions';
import { shareSeriesImage } from '../share/shareImage';
import { canWrite, hasBackend, useGroupRole } from '../api';
import { shareAction } from '../components/ShareBits';

/**
 * 09 · Серия: шапка (пары, когда играли, сколько партий, идёт/закончена), крупный счёт по партиям,
 * общий расчёт отдельной карточкой, статистика пар за серию (как в итогах партии) и партии серии компактными строками. Всё считает домен (seriesSummary) из партий.
 */
export function SeriesScreen({ seriesId }: { seriesId: string }) {
  const matches = useStore((s) => s.matches);
  const prefs = useSeriesPrefs();
  // Значки пометок — по настройке записки, как в итогах партии.
  const markStyle = useStore((s) => resolveLedgerView(s.settings).markStyle);
  const series = seriesSummary(matches, seriesId, Date.now(), undefined, prefs.idleMs);
  const go = useStore((s) => s.go);
  // Зритель серии только смотрит: без «Закончить» / «Возобновить».
  const role = useGroupRole(seriesId, series?.matches ?? []);
  const writable = canWrite(role);

  if (!series) {
    return (
      <Screen>
        <TopBar title={tr('Серия')} />
        <div className="muted center">{tr('Серия не найдена')}</div>
      </Screen>
    );
  }

  // Автозакрытие — из Настроек (у старых серий может быть своё). Общий расчёт — если в партиях серии есть расчёт.
  const options = resolveSeriesOptions(series.options, prefs);
  const closed = series.closedAt !== null;
  // Вверху — капсула значков: «Поделиться» картинкой и «Закончить серию» у идущей / «Возобновить серию» у закончившейся
  // (оба — с подтверждением).
  const actions: BarAction[] = [
    { icon: 'share', label: tr('Поделиться'), hint: tr('итог серии картинкой'), onClick: () => void shareSeriesImage(series) },
    ...(hasBackend() ? [shareAction('series', series.id, go)] : []),
    ...(!writable ? [] : [(closed
      ? { icon: 'reopen', label: tr('Возобновить серию'), hint: tr('следующая партия продолжит её'), onClick: () => askReopenSeries(series.id) }
      : { icon: 'flag', label: tr('Закончить серию'), hint: tr('следующая партия начнёт новую'), onClick: () => askCloseSeries(series.id) }) as BarAction]),
    // Удалить серию целиком (все её партии) — только владелец.
    ...(role !== 'owner' ? [] : [{
      icon: 'trash', label: tr('Удалить серию'), hint: tr('все партии серии'), danger: true,
      onClick: () => askDeleteGroup('series', series.id, `${series.names[0]} — ${series.names[1]}`, series.matches),
    } as BarAction]),
  ];
  const rows = seriesRows(series);

  return (
    <Screen>
      <TopBar
        small
        title={tr('Серия')}
        subtitle={`${matchesCount(series.matches.length)} · ${closed ? tr('закончена') : tr('идёт')}`}
        right={<ActionBar actions={actions} title={`${series.names[0]} — ${series.names[1]}`} />}
      />

      <SeriesHero series={series} closed={closed} autoClose={options.autoClose} />

      {series.totals.length > 0 && (
        <section className="card card--pad series-card" role="group" aria-label={tr('Общий расчёт')}>
          <span className="label">{tr('Общий расчёт')}</span>
          <SeriesTotals series={series} />
        </section>
      )}

      {/* Статистика пар — как в итогах партии, но суммой за всю серию (seriesStats). */}
      <div className="label">{tr('Статистика серии')}</div>
      <div className="team-stats">
        {seriesStats(series).map((team) => (
          <TeamStatsCard key={team.pair} team={team} markStyle={markStyle} />
        ))}
      </div>

      <span className="label">{tr(`Партии · ${series.matches.length}`)}</span>
      <div className="card list series-matches">
        {rows.map((row) => (
          <SeriesMatchLine key={row.match.id} row={row} names={series.names} />
        ))}
      </div>
    </Screen>
  );
}

/** Шапка: пары, когда играли, крупный счёт по партиям; лидер (победитель закрытой серии) — зелёным. */
function SeriesHero({ series, closed, autoClose }: { series: SeriesSummary; closed: boolean; autoClose: number | 'never' }) {
  const lead = series.wins[0] === series.wins[1] ? null : series.wins[0] > series.wins[1] ? 0 : 1;
  const note = closed
    ? lead === null
      ? tr('Серия закончилась вничью')
      : tr(`Серию выиграли «${series.names[lead]}»`)
    : autoClose === 'never'
      ? tr('Закончится, когда нажмёте «Закончить серию»')
      : tr(`Закончится сама через ${seriesAutoCloseTitle(autoClose)} без новых партий`);
  return (
    <section className="card series-hero">
      <div className="series-hero__head">
        <span className="series-hero__when">{seriesWhen(series.createdAt)}</span>
        {closed ? <Badge>{tr('закончена')}</Badge> : <Badge tone="warning">{tr('идёт')}</Badge>}
      </div>
      <div className="series-hero__score" role="group" aria-label={tr('Счёт по партиям')}>
        {([0, 1] as const).map((p) => (
          <span key={p} className={p === 0 ? 'series-hero__pair' : 'series-hero__pair series-hero__pair--right'}>
            <span className="series-hero__name">{series.names[p]}</span>
            <div className={lead === p ? 'series-hero__wins success' : 'series-hero__wins'}>{series.wins[p]}</div>
          </span>
        ))}
        <span className="series-hero__colon" aria-hidden="true">
          :
        </span>
      </div>
      <div className={closed && lead !== null ? 'series-hero__note success' : 'series-hero__note'}>{note}</div>
    </section>
  );
}

/** Партия серии строкой: номер, счёт (в парах серии), победитель точкой, длительность. Нажатие — итоги или записка. */
function SeriesMatchLine({ row, names }: { row: SeriesMatchRow; names: readonly [string, string] }) {
  const go = useStore((s) => s.go);
  const { match, no, totals, winner } = row;
  const going = match.finishedAt === null;
  const result = going ? tr('идёт') : winner === null ? tr('без победителя') : `${tr('победа ')}${names[winner]}`;
  return (
    <button className="list-row series-match" onClick={() => go(matchScreen(match))} aria-label={`${tr(`Партия ${no}`)}: ${totals[0]} : ${totals[1]}, ${result}`}>
      <span className="series-match__no" aria-hidden="true">
        {no}
      </span>
      <b className="series-match__score">
        <span className={winner === 1 ? 'series-match__lost' : undefined}>{totals[0]}</span>
        <span className="series-match__colon"> : </span>
        <span className={winner === 0 ? 'series-match__lost' : undefined}>{totals[1]}</span>
      </b>
      <span className="series-match__result">
        {going ? (
          <Badge tone="warning">{tr('идёт')}</Badge>
        ) : (
          <>
            {winner !== null && <span className="series-match__dot" aria-hidden="true" />}
            {winner === null ? tr('без победителя') : names[winner]}
          </>
        )}
      </span>
      <span className="series-match__time muted small">{going ? '' : duration(match.finishedAt! - match.createdAt)}</span>
      <span className="list-row__chevron">
        <Icon name="chevron" size={18} />
      </span>
    </button>
  );
}
