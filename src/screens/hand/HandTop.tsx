import { OutcomeChip, hasOutcomeChip } from '../../components/HandScore';
import { BaitDots, ProgressBar } from '../../components/ScoreHeader';
import { wordPoints } from '../../domain/combos';
import { shortTeamName } from '../../domain/roundRobin';
import { pointsNeeded } from '../../domain/scoring';
import type { Match } from '../../domain/types';
import { tr } from '../../i18n';
import { TEAMS } from './handForm';
import type { HandFormApi } from './useHandForm';

/**
 * Вверху — счёт партии двумя карточками (как на главной): нажатие — кто играл (обводка). Пока сдача не введена —
 * счёт сейчас, ввели — каким станет; у имени играющих — синяя плашка «играли», после ввода — плашка итога. Под счётом — «за слово +N» (номером игры — «ещё N»).
 */
export function HandTop({ match, f }: { match: Match; f: HandFormApi }) {
  const { teams, rules } = match;
  const { playing } = f.form;
  const state = f.shownScore;
  const lead = state.totals.A === state.totals.B ? null : state.totals.A > state.totals.B ? 'A' : 'B';
  const needed = pointsNeeded(state, rules.target);
  const players = [...(teams.A.players ?? []), ...(teams.B.players ?? [])];
  return (
    <div className="hand-top" role="group" aria-label={tr('Кто играл')}>
      {TEAMS.map((t) => {
        const points = wordPoints(f.word, t);
        return (
          <button
            key={t}
            type="button"
            className={[
              'hand-top__team',
              playing === t && 'hand-top__team--on',
              lead !== null && lead !== t && 'hand-top__team--trail',
              f.nextScore && 'hand-top__team--next',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-pressed={playing === t}
            aria-label={teams[t].name}
            onClick={() => f.choosePlaying(t)}
          >
            <span className="hand-top__head">
              <span className="hand-top__name">{shortTeamName(teams[t], players)}</span>
              {f.row && f.row.playing === t && hasOutcomeChip(f.row.result.outcome) ? (
                <OutcomeChip kind={f.row.result.outcome} />
              ) : (
                playing === t && <span className="outcome-chip outcome-chip--playing">{tr('играли')}</span>
              )}
              <BaitDots count={state.baits[t]} penaltyFrom={rules.baitPenaltyFrom} />
            </span>
            <b className="hand-top__num">{state.totals[t]}</b>
            <ProgressBar
              value={state.totals[t]}
              target={rules.target}
              lead={lead === null || lead === t}
              from={f.nextScore ? f.baseScore.totals[t] : undefined}
            />
            <span className="hand-top__sub">
              {f.gameInput ? `${tr('ещё')} ${needed?.[t] ?? ''}` : points > 0 ? `${tr('за слово')} +${points}` : tr('за слово —')}
            </span>
          </button>
        );
      })}
    </div>
  );
}
