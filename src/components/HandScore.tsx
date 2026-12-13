import { BaitDots, ProgressBar } from './ScoreHeader';
import { shortTeamName } from '../domain/roundRobin';
import { pointsNeeded, type MatchState } from '../domain/scoring';
import type { HandOutcome, Match, TeamId } from '../domain/types';
import { tr } from '../i18n';

/**
 * Счет над «Записать» — как карточка партии на главной: у каждой пары имя и бэйты, крупный счет, полоса до цели, «еще N».
 * Пока сдача не введена — счет сейчас, ввели — каким станет. Цифры у обеих пар одинаково черные.
 */
export function HandScore({
  match,
  state,
  next,
  outcome,
}: {
  match: Match;
  state: MatchState;
  next: boolean;
  outcome: { team: TeamId; kind: HandOutcome } | null;
}) {
  const { totals } = state;
  const leader: TeamId | null = state.winner ?? (totals.A === totals.B ? null : totals.A > totals.B ? 'A' : 'B');
  const needed = pointsNeeded(state, match.rules.target);
  const players = [...(match.teams.A.players ?? []), ...(match.teams.B.players ?? [])];
  return (
    <div className={next ? 'card hand-score hand-score--next' : 'card hand-score'} role="status" aria-label={tr('Счет партии')} data-testid="hand-next-score">
      {(['A', 'B'] as const).map((t) => (
        <div key={t} className={leader !== null && leader !== t ? 'hand-score__team hand-score__team--trail' : 'hand-score__team'}>
          <div className="row-flex between">
            <span className="hand-score__head">
              <span className="hand-score__name">{shortTeamName(match.teams[t], players)}</span>
              {outcome?.team === t && <OutcomeChip kind={outcome.kind} />}
            </span>
            <BaitDots count={state.baits[t]} penaltyFrom={match.rules.baitPenaltyFrom} />
          </div>
          <b className="hand-score__num">{totals[t]}</b>
          <ProgressBar value={totals[t]} target={match.rules.target} lead={leader === null || leader === t} />
          <span className="muted small">{state.winner === t ? tr('победа') : needed ? `${tr('еще')} ${needed[t]}` : '\u00a0'}</span>
        </div>
      ))}
    </div>
  );
}

/** Маленькая мягкая плашка у имени играющих: «сыграли» зеленым, «бэйт» красным, «висяк» желтым. */
const OUTCOME_CHIPS: Partial<Record<HandOutcome, [tone: string, label: string]>> = {
  made: ['made', 'сыграли'],
  bait: ['bait', 'бэйт'],
  hanging: ['hanging', 'висяк'],
  penalty: ['bait', 'штраф'],
};
export const hasOutcomeChip = (kind: HandOutcome) => kind in OUTCOME_CHIPS;
export function OutcomeChip({ kind }: { kind: HandOutcome }) {
  const chip = OUTCOME_CHIPS[kind];
  if (!chip) return null;
  return <span className={`outcome-chip outcome-chip--${chip[0]}`}>{tr(chip[1])}</span>;
}
