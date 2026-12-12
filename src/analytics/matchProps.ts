// Свойства событий партии — из самой партии и черновика (без имён команд и игроков).

import { computeMatch } from '../domain/scoring';
import { stakeMode } from '../domain/stake';
import type { SeriesStart } from '../domain/series';
import type { Match } from '../domain/types';
import type { MatchDraft } from '../store';
import type { EventProps } from './events';
import { rulesProps } from './settings';

const stakeKind = (m: Pick<Match, 'stake'>): 'none' | 'points' | 'match' => (m.stake ? stakeMode(m.stake) : 'none');

/** Сколько игроков выбрано по аватарке («С кем играл»). */
const picked = (ids: readonly (number | null)[] | undefined) => (ids ?? []).filter((x) => typeof x === 'number').length;

export function matchCreatedProps(match: Match, draft: MatchDraft | null, series: SeriesStart | null | undefined): EventProps['match_created'] {
  const rules = rulesProps(match.rules);
  return {
    kind: draft?.rematchOf ? 'rematch' : 'new',
    preset: String(rules.preset),
    target: match.rules.target,
    start_score: Boolean(match.start),
    first_dealer: match.firstDealer,
    series: series?.kind ?? 'none',
    stake: stakeKind(match),
    players_picked: picked(draft?.players?.userIds),
    hundred: match.rules.hundred ?? false,
    players_mode: Boolean(match.seating),
  };
}

export function roundRobinProps(match: Match): EventProps['round_robin_created'] {
  return {
    target: match.rules.target,
    preset: String(rulesProps(match.rules).preset),
    stake: stakeKind(match),
    seating: Array.isArray(match.roundRobin?.table),
    players_picked: picked(match.roundRobin?.userIds),
  };
}

/** Разница очков корзиной: 0–99, 100–299, 300–599, 600+. */
export function diffBucket(diff: number): string {
  const d = Math.abs(diff);
  if (d < 100) return '0-99';
  if (d < 300) return '100-299';
  if (d < 600) return '300-599';
  return '600+';
}

export function matchFinishedProps(match: Match, now: number): EventProps['match_finished'] {
  const state = computeMatch(match);
  return {
    hands: match.hands.length,
    duration_min: Math.max(0, Math.round((now - match.createdAt) / 60_000)),
    early: state.winner === null,
    diff_bucket: diffBucket(state.totals.A - state.totals.B),
    round_robin: Boolean(match.roundRobin),
    series: Boolean(match.seriesId),
    stake: Boolean(match.stake),
  };
}
