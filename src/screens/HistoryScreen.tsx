import { tr } from '../i18n';
import { Screen, TopBar } from '../components/Screen';
import { computeMatch } from '../domain/scoring';
import { matchSeries, type SeriesSummary } from '../domain/series';
import type { MatchState } from '../domain/scoring';
import { useSeriesPrefs } from '../components/SeriesBits';
import { Icon } from '../components/Icon';
import type { Match, TeamId } from '../domain/types';
import { dayMonth, handsCount, matchesCount } from '../format';
import { matchScreen, useStore } from '../store';
import { MatchCard } from '../components/MatchCard';
import { matchRoundRobin, type RoundRobinSummary } from '../domain/roundRobin';

/** 08 · История: все партии — группами серий и круговых, у каждой дата, счёт и итог. */
export function HistoryScreen() {
  const matches = useStore((s) => s.matches);
  const now = Date.now();
  const seriesPrefs = useSeriesPrefs();

  // Записку каждой партии считает домен. Фильтра по победителю и общего счёта нет: пары в разных партиях разные,
  // и «победы Мы» по всем партиям ничего не значат.
  const shown = matches.map((match) => ({ match, state: computeMatch(match) }));

  return (
    <Screen>
      <TopBar title={tr("История")} />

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
          <div key={group.items[0]!.match.id} className="card match-list">
            {group.items.map(({ match, state }) => (
              <HistoryItem key={match.id} match={match} totals={state.totals} winner={state.winner} />
            ))}
          </div>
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
  // Дата — слева колонкой, поэтому под счётом без времени и «сегодня/вчера»: только номер партии и сдачи.
  const hands = match.finishedAt === null ? tr(`сдача ${match.hands.length + 1}`) : handsCount(match.hands.length);
  const sub = seriesNo !== undefined ? `${tr(`партия ${seriesNo}`)} · ${hands}` : hands;
  return (
    <MatchCard
      className="history-item"
      match={match}
      totals={totals}
      winner={winner}
      sub={sub}
      lead={
        <span className="history-item__date">
          <b>{day}</b>
          <span>{month}</span>
        </span>
      }
      onClick={() => go(matchScreen(match))}
    />
  );
}
