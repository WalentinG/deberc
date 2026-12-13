import { BaitDots, ProgressBar } from './ScoreHeader';
import { shortTeamName } from '../domain/roundRobin';
import { pointsNeeded, type MatchState } from '../domain/scoring';
import type { HandOutcome, Match, TeamId } from '../domain/types';
import { tr } from '../i18n';

/**
 * Счёт над «Записать» — как карточка партии на главной: у каждой пары имя и бэйты, крупный счёт, полоса до цели, «ещё N».
 * Пока сдача не введена — счёт сейчас, ввели — каким станет. Цифры у обеих пар одинаково чёрные.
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
    <div className={next ? 'card hand-score hand-score--next' : 'card hand-score'} role="status" aria-label={tr('Счёт партии')} data-testid="hand-next-score">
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
          <span className="muted small">{state.winner === t ? tr('победа') : needed ? `${tr('ещё')} ${needed[t]}` : '\u00a0'}</span>
        </div>
      ))}
    </div>
  );
}

/** Маленькая мягкая плашка у имени играющих: «сыграли» зелёным, «бэйт» красным, «висяк» жёлтым. */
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
