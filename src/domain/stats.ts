import { wordPoints } from './combos';
import { computeMatch, type MatchState } from './scoring';
import type { CombinationKind, Match, TeamId } from './types';

/**
 * Статистика партии: факты по каждой паре, собранные из записки.
 *
 * Очки здесь не считаются заново — всё берётся из `computeMatch` (строки записки) и ввода сдач.
 * Используется ачивками (`achievements.ts`) и статистикой на экране итогов.
 */

/** Факты одной пары за партию. Все счётчики — неотрицательные целые. */
export interface TeamStats {
  /** Итоговый счёт пары (с начальным счётом и всеми штрафами) — то же, что `MatchState.totals`. */
  finalScore: number;
  /**
   * «Игр сыграли»: сдачи, где пара играла (выбирала козырь) и сдача состоялась.
   * Пересдачи из-за штрафа не считаются. Старая сдача с досрочным закрытием (наследие) — только закрывшим, если играли они.
   * Всегда `handsPlayed = handsMade + baits + hangings`.
   */
  handsPlayed: number;
  /** Из них сыграны: набрали больше соперников (или закрыли партию досрочно — в старых сдачах). */
  handsMade: number;
  /** Бэйты пары (включая бэйт кнопкой) — то же, что `MatchState.baits`. */
  baits: number;
  /** Сколько бэйтов попало под штраф (начиная с `rules.baitPenaltyFrom`-го). */
  baitPenalties: number;
  /** Висяки пары: играли и набрали поровну. */
  hangings: number;
  /** Лыжи, ПОЛУЧЕННЫЕ парой: сдачи, где она не взяла ни одной взятки. Сколько лыж пара «дала» — это `skis` соперников. */
  skis: number;
  /** Засчитанные паре терцы. Комбинации при своей лыже и в пересдаче не считаются. */
  terzes: number;
  /** Засчитанные паре полтины. */
  fifties: number;
  /** Засчитанные паре сотни. */
  hundreds: number;
  /** Беллы, записанные паре. */
  bellas: number;
  /** Сумма очков «за слово» за партию: засчитанные комбинации + беллы. */
  wordPoints: number;
  /** Ручные штрафы пары (ренонс и т.п.), штук. */
  manualPenalties: number;
  /** Сумма всех штрафов пары в очках: за лыжи, за бэйты и ручные. Положительное число. */
  penaltyPoints: number;
  /**
   * Лучшая сдача: самая большая прибавка к счёту за одну сдачу (записанные очки минус штрафы этой сдачи).
   * `index` — номер сдачи с нуля в `match.hands`. `null`, если ни одна сдача не дала паре плюс.
   * При равных прибавках — более ранняя сдача.
   */
  bestHand: { index: number; points: number } | null;
  /**
   * Худшая сдача: где соперники обошли пару сильнее всего — на сколько их прибавка за сдачу (записанные очки минус
   * штрафы) больше прибавки пары. Обычно это бэйт пары (её очки ушли соперникам), лыжа или штраф.
   * `points` — положительное число (на экране «−182»). `null`, если соперники ни разу не обошли пару за сдачу.
   * При равенстве — более ранняя сдача.
   */
  worstHand: { index: number; points: number } | null;
  /** Самое большое отставание от соперников по ходу партии (после любой сдачи или на старте). 0 — не отставали. */
  maxDeficit: number;
}

export interface MatchStats {
  /** Состоявшиеся сдачи (без пересдач из-за штрафа). */
  hands: number;
  /** Пересдачи: сдачи «только штраф». */
  redeals: number;
  teams: Record<TeamId, TeamStats>;
}

const TEAMS = ['A', 'B'] as const;

const emptyTeam = (): TeamStats => ({
  finalScore: 0,
  handsPlayed: 0,
  handsMade: 0,
  baits: 0,
  baitPenalties: 0,
  hangings: 0,
  skis: 0,
  terzes: 0,
  fifties: 0,
  hundreds: 0,
  bellas: 0,
  wordPoints: 0,
  manualPenalties: 0,
  penaltyPoints: 0,
  bestHand: null,
  worstHand: null,
  maxDeficit: 0,
});

const COMBO_FIELD: Record<CombinationKind, 'terzes' | 'fifties' | 'hundreds'> = {
  terz: 'terzes',
  fifty: 'fifties',
  hundred: 'hundreds',
};

/**
 * Статистика партии по списку сдач. Чистая функция; работает и для идущей партии.
 * `state` можно передать, если записка уже посчитана (`computeMatch(match)`), — чтобы не считать дважды.
 */
export function matchStats(
  match: Pick<Match, 'hands' | 'rules' | 'start'>,
  state: MatchState = computeMatch(match),
): MatchStats {
  const teams = { A: emptyTeam(), B: emptyTeam() };
  let hands = 0;
  let redeals = 0;

  const trackDeficit = (totals: Record<TeamId, number>) => {
    for (const t of TEAMS) {
      const behind = totals[t === 'A' ? 'B' : 'A'] - totals[t];
      if (behind > teams[t].maxDeficit) teams[t].maxDeficit = behind;
    }
  };
  trackDeficit(state.start);

  state.rows.forEach((row, index) => {
    const input = match.hands[index]!.input;
    const { outcome, scored, penalties } = row.result;
    const p = row.playing;

    const gains = { A: scored.A - penalties.A, B: scored.B - penalties.B };
    for (const t of TEAMS) {
      teams[t].penaltyPoints += penalties[t];
      const gain = gains[t];
      if (gain > 0 && gain > (teams[t].bestHand?.points ?? 0)) teams[t].bestHand = { index, points: gain };
      const loss = gains[t === 'A' ? 'B' : 'A'] - gain;
      if (loss > 0 && loss > (teams[t].worstHand?.points ?? 0)) teams[t].worstHand = { index, points: loss };
    }
    if (input.penalty) teams[input.penalty.team].manualPenalties += 1;
    trackDeficit(row.totals);

    if (outcome === 'penalty') {
      redeals += 1;
      return;
    }
    hands += 1;

    if (outcome === 'bait') {
      teams[p].handsPlayed += 1;
      teams[p].baits += 1;
      if ((row.baitNo ?? 0) >= match.rules.baitPenaltyFrom) teams[p].baitPenalties += 1;
    } else if (outcome === 'hanging') {
      teams[p].handsPlayed += 1;
      teams[p].hangings += 1;
    } else if (outcome === 'made' || input.closing?.team === p) {
      teams[p].handsPlayed += 1;
      teams[p].handsMade += 1;
    }

    if (input.ski) teams[input.ski].skis += 1;
    for (const t of TEAMS) {
      // Наследие: при досрочном закрытии соперникам за сдачу ничего не пишется — их слово тоже не считаем.
      if (input.closing && input.closing.team !== t) continue;
      if (input.ski !== t) for (const kind of input.combos[t]) teams[t][COMBO_FIELD[kind]] += 1;
      if (input.bella === t) teams[t].bellas += 1;
      teams[t].wordPoints += wordPoints(input, t);
    }
  });

  for (const t of TEAMS) teams[t].finalScore = state.totals[t];
  return { hands, redeals, teams };
}

/** Итоги истории: счёт по законченным партиям и все бэйты. */
export interface HistoryTotals {
  /** Победы пары: только законченные партии с победителем (досрочно завершённые без победителя не считаются). */
  wins: Record<TeamId, number>;
  /** Бэйты обеих пар во всех партиях, включая идущие. */
  baits: number;
}

/**
 * Итоги по списку партий. Чистая функция; пары сопоставляются по стороне (A/B), а не по названию.
 * `states` можно передать, если записки уже посчитаны (в том же порядке, что и `matches`).
 */
export function historyTotals(
  matches: Pick<Match, 'hands' | 'rules' | 'start' | 'finishedAt'>[],
  states: MatchState[] = matches.map((m) => computeMatch(m)),
): HistoryTotals {
  const totals: HistoryTotals = { wins: { A: 0, B: 0 }, baits: 0 };
  matches.forEach((match, i) => {
    const state = states[i]!;
    if (match.finishedAt !== null && state.winner) totals.wins[state.winner] += 1;
    totals.baits += state.baits.A + state.baits.B;
  });
  return totals;
}
