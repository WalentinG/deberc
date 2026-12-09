import { tr } from '../i18n';
import { useState } from 'react';
import { Chip } from '../components/Chip';
import { Screen, TopBar } from '../components/Screen';
import { computeMatch } from '../domain/scoring';
import { matchSeries, type SeriesSummary } from '../domain/series';
import type { MatchState } from '../domain/scoring';
import { historyTotals } from '../domain/stats';
import { useSeriesPrefs } from '../components/SeriesBits';
import { Icon } from '../components/Icon';
import type { Match, TeamId } from '../domain/types';
import { dayMonth, handsCount, matchesCount, presetName, shortDate } from '../format';
import { matchScreen, useStore } from '../store';
import { askDeleteMatch } from '../actions';
import { IconButton } from '../components/Button';
import { WinnerBadge } from './HomeScreen';
import { matchRoundRobin, type RoundRobinSummary } from '../domain/roundRobin';

type Filter = 'all' | TeamId;

/** 08 · История: все партии, фильтр по победителю, итог по партиям. */
export function HistoryScreen() {
  const matches = useStore((s) => s.matches);
  const [filter, setFilter] = useState<Filter>('all');
  const now = Date.now();
  const seriesPrefs = useSeriesPrefs();

  // Записку каждой партии считает домен; экран только фильтрует по победителю.
  const items = matches.map((match) => ({ match, state: computeMatch(match) }));
  // Итоги (счёт по партиям, бэйты) — тоже из домена и по всем партиям, без учёта фильтра.
  const totals = historyTotals(
    matches,
    items.map((item) => item.state),
  );
  const shown = items.filter(
    ({ match, state }) => filter === 'all' || (match.finishedAt !== null && state.winner === filter),
  );
  // Команды в разных партиях могут называться по-разному — берём имена из последней.
  const names = matches[0]?.teams ?? { A: { name: tr('Мы') }, B: { name: tr('Вы') } };

  return (
    <Screen>
      <TopBar title={tr("История")} />

      <div className="row-flex">
        <Chip on={filter === 'all'} onClick={() => setFilter('all')}>
          {tr("Все")}
        </Chip>
        <Chip on={filter === 'A'} onClick={() => setFilter('A')}>
          {tr("Победы ")}{names.A.name}
        </Chip>
        <Chip on={filter === 'B'} onClick={() => setFilter('B')}>
          {tr("Победы ")}{names.B.name}
        </Chip>
      </div>

      <div className="card card--pad row-flex">
        <span className="stat">
          <b className="stat__value">
            {totals.wins.A} : {totals.wins.B}
          </b>
          <span className="muted small">
            {names.A.name} : {names.B.name} {tr("по партиям")}
          </span>
        </span>
        <span className="stat">
          <b className="stat__value">{matches.length}</b>
          <span className="muted small">{tr("партий")}</span>
        </span>
        <span className="stat">
          <b className="stat__value">{totals.baits}</b>
          <span className="muted small">{tr("бэйтов всего")}</span>
        </span>
      </div>

      {shown.length === 0 && <div className="muted center">{tr("Партий пока нет")}</div>}
      {groupBySeries(
        shown,
        (m) => (seriesPrefs.enabled ? matchSeries(matches, m, now, seriesPrefs.idleMs) : null),
        (m) => matchRoundRobin(matches, m),
      ).map((group) =>
        group.rr ? (
          <section key={group.rr.id + group.items[0]!.match.id} className="series-group" role="group" aria-label={tr('Круговая')}>
            <RoundRobinHead summary={group.rr} />
            {group.items.map(({ match, state, no }) => (
              <HistoryItem key={match.id} match={match} totals={state.totals} winner={state.winner} seriesNo={no} />
            ))}
          </section>
        ) : group.series ? (
          <section key={group.series.id + group.items[0]!.match.id} className="series-group" role="group" aria-label={tr('Серия')}>
            <SeriesHead series={group.series} />
            {group.items.map(({ match, state, no }) => (
              <HistoryItem key={match.id} match={match} totals={state.totals} winner={state.winner} seriesNo={no} />
            ))}
          </section>
        ) : (
          group.items.map(({ match, state }) => <HistoryItem key={match.id} match={match} totals={state.totals} winner={state.winner} />)
        ),
      )}
    </Screen>
  );
}

interface Grouped {
  /** Серия группы; null — партии сами по себе (каждая отдельно). */
  series: SeriesSummary | null;
  /** Круговая группы (партии круговой собраны под её заголовком). */
  rr?: RoundRobinSummary;
  items: { match: Match; state: MatchState; no?: number }[];
}

/** Подряд идущие партии одной серии (или круговой) — в одну группу под её заголовком; остальные — как есть. */
function groupBySeries(
  items: { match: Match; state: MatchState }[],
  seriesOf: (m: Match) => { series: SeriesSummary; no: number } | null,
  rrOf: (m: Match) => { summary: RoundRobinSummary; no: number } | null,
): Grouped[] {
  const groups: Grouped[] = [];
  for (const item of items) {
    const inRr = rrOf(item.match);
    const last0 = groups[groups.length - 1];
    if (inRr) {
      if (last0?.rr?.id === inRr.summary.id) last0.items.push({ ...item, no: inRr.no });
      else groups.push({ series: null, rr: inRr.summary, items: [{ ...item, no: inRr.no }] });
      continue;
    }
    const inSeries = seriesOf(item.match);
    const last = groups[groups.length - 1];
    if (inSeries && last?.series?.id === inSeries.series.id) last.items.push({ ...item, no: inSeries.no });
    else if (inSeries) groups.push({ series: inSeries.series, items: [{ ...item, no: inSeries.no }] });
    else if (last && last.series === null && !last.rr) last.items.push(item);
    else groups.push({ series: null, items: [item] });
  }
  return groups;
}

/** Заголовок серии в истории: «Серия · Мы — Вы», когда, сколько партий, счёт по партиям. Нажатие — экран серии. */
function SeriesHead({ series }: { series: SeriesSummary }) {
  const go = useStore((s) => s.go);
  const closed = series.closedAt !== null;
  return (
    <button type="button" className="series-head" data-testid="series-head" onClick={() => go({ name: 'series', seriesId: series.id })}>
      <span className="series-head__text">
        <span className="series-head__title">
          {tr('Серия')} · {series.names[0]} — {series.names[1]}
        </span>
        <span className="muted small">
          {matchesCount(series.matches.length)} · {closed ? tr('закончена') : tr('идёт')}
        </span>
      </span>
      <b className="series-head__score">
        {series.wins[0]} : {series.wins[1]}
      </b>
      <span className="list-row__chevron">
        <Icon name="chevron" size={18} />
      </span>
    </button>
  );
}

/** Заголовок круговой в истории: «Круговая · Вася, Петя, Дима, Коля», сколько партий, лидер. Нажатие — экран круговой. */
function RoundRobinHead({ summary }: { summary: RoundRobinSummary }) {
  const go = useStore((s) => s.go);
  const closed = summary.closedAt !== null;
  const leader = summary.leader !== null ? summary.players[summary.leader] : null;
  return (
    <button type="button" className="series-head" data-testid="rr-head" onClick={() => go({ name: 'roundRobin', id: summary.id })}>
      <span className="series-head__text">
        <span className="series-head__title">
          {tr('Круговая')} · {summary.players.join(', ')}
        </span>
        <span className="muted small">
          {matchesCount(summary.matches.length)} · {closed ? tr('закончена') : tr('идёт')}
          {leader && ` · ${tr(`лидер ${leader}`)}`}
        </span>
      </span>
      <span className="list-row__chevron">
        <Icon name="chevron" size={18} />
      </span>
    </button>
  );
}

interface ItemProps {
  match: Match;
  totals: Record<TeamId, number>;
  winner: TeamId | null;
  /** Номер партии в серии (партия под заголовком серии); нет — партия сама по себе. */
  seriesNo?: number;
}

function HistoryItem({ match, totals, winner, seriesNo }: ItemProps) {
  const go = useStore((s) => s.go);
  const { day, month } = dayMonth(match.createdAt);
  const time = new Date(match.createdAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const details =
    match.finishedAt === null
      ? `${shortDate(match.createdAt)}, ${time} · ${tr('идёт')} · ${tr(`сдача ${match.hands.length + 1}`)}`
      : `${shortDate(match.createdAt)} · ${handsCount(match.hands.length)} · ${presetName(match.rules)} до ${match.rules.target}`;
  const prefix = seriesNo !== undefined ? `${tr(`партия ${seriesNo}`)} · ` : '';

  return (
    <div className="card match-row">
      <button className="match-row__main" onClick={() => go(matchScreen(match))}>
      <span className="history-item__date">
        <b style={{ display: 'block' }}>{day}</b>
        <span className="muted small">{month}</span>
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <b style={{ fontSize: 18 }}>
          {totals.A} : {totals.B}
        </b>
        <span className="muted small" style={{ display: 'block' }}>
          {prefix}
          {details}
        </span>
      </span>
      <WinnerBadge match={match} winner={winner} />
      </button>
      <IconButton icon="trash" muted label={tr("Удалить партию")} onClick={() => askDeleteMatch(match)} />
    </div>
  );
}
