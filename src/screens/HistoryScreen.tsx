import { tr } from '../i18n';
import { useState } from 'react';
import { Chip } from '../components/Chip';
import { Screen, TopBar } from '../components/Screen';
import { computeMatch } from '../domain/scoring';
import { matchSeries, type SeriesSummary } from '../domain/series';
import { historyTotals } from '../domain/stats';
import { SeriesLine } from '../components/SeriesBits';
import type { Match, TeamId } from '../domain/types';
import { dayMonth, handsCount, presetName, shortDate } from '../format';
import { useStore } from '../store';
import { askDeleteMatch } from '../actions';
import { IconButton } from '../components/Button';
import { WinnerBadge } from './HomeScreen';

type Filter = 'all' | TeamId;

/** 08 · История: все партии, фильтр по победителю, итог по партиям. */
export function HistoryScreen() {
  const matches = useStore((s) => s.matches);
  const [filter, setFilter] = useState<Filter>('all');
  const now = Date.now();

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
      {shown.map(({ match, state }) => (
        <HistoryItem key={match.id} match={match} totals={state.totals} winner={state.winner} inSeries={matchSeries(matches, match, now)} />
      ))}
    </Screen>
  );
}

interface ItemProps {
  match: Match;
  totals: Record<TeamId, number>;
  winner: TeamId | null;
  /** Серия партии и номер партии в ней; null — партия сама по себе. */
  inSeries: { series: SeriesSummary; no: number } | null;
}

function HistoryItem({ match, totals, winner, inSeries }: ItemProps) {
  const go = useStore((s) => s.go);
  const { day, month } = dayMonth(match.createdAt);
  const time = new Date(match.createdAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const details =
    match.finishedAt === null
      ? `${shortDate(match.createdAt)}, ${time} · ${tr('идёт')} · ${tr(`сдача ${match.hands.length + 1}`)}`
      : `${shortDate(match.createdAt)} · ${handsCount(match.hands.length)} · ${presetName(match.rules)} до ${match.rules.target}`;

  return (
    <div className="card match-row">
      <button className="match-row__main" onClick={() => go({ name: 'scoresheet', matchId: match.id })}>
      <span className="history-item__date">
        <b style={{ display: 'block' }}>{day}</b>
        <span className="muted small">{month}</span>
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <b style={{ fontSize: 18 }}>
          {totals.A} : {totals.B}
        </b>
        <span className="muted small" style={{ display: 'block' }}>
          {details}
        </span>
      </span>
      <WinnerBadge match={match} winner={winner} />
      </button>
      <IconButton icon="close" muted label={tr("Удалить партию")} onClick={() => askDeleteMatch(match)} />
      {inSeries && <SeriesLine series={inSeries.series} no={inSeries.no} />}
    </div>
  );
}
