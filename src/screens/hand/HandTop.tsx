import { MarkInk } from '../../components/ComboChip';
import { OutcomeChip, hasOutcomeChip } from '../../components/HandScore';
import type { IconStyle } from '../../components/marks/icons';
import { BaitDots, ProgressBar } from '../../components/ScoreHeader';
import { wordPoints } from '../../domain/combos';
import { shortTeamName } from '../../domain/roundRobin';
import { pointsNeeded } from '../../domain/scoring';
import type { Match } from '../../domain/types';
import { tr } from '../../i18n';
import { TEAMS } from './handForm';
import type { HandFormApi } from './useHandForm';

/**
 * Вверху — счет партии двумя карточками (как на главной): нажатие — кто играл (обводка). Пока сдача не введена —
 * счет сейчас, ввели — каким станет; у имени играющих — синяя плашка «играли», после ввода — плашка итога; рядом — значки лыжи и штрафа у той пары, кому они записаны. Под счетом — «за слово +N» (номером игры — «еще N»).
 */
export function HandTop({ match, f, icons }: { match: Match; f: HandFormApi; icons: IconStyle | null }) {
  const { teams, rules } = match;
  const { playing, mode, penaltyTeam } = f.form;
  // Значки лыжи и штрафа у пары — всегда значком (места на слово нет), даже когда пометки в записке словами.
  const markStyle: IconStyle = icons ?? 'playful';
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
              <BaitDots count={state.baits[t]} penaltyFrom={rules.baitPenaltyFrom} />
            </span>
            {/* Счет и рядом — итог сдачи («играли», «бэйт»…), лыжа и штраф: в строке названия им тесно, длинное название не влезало. */}
            <span className="hand-top__score">
              <b className="hand-top__num">{state.totals[t]}</b>
              {f.row && f.row.playing === t && f.row.result.outcome !== 'penalty' && hasOutcomeChip(f.row.result.outcome) ? (
                <OutcomeChip kind={f.row.result.outcome} />
              ) : (
                // Только штраф (сдача не пишется) — никто не играл, плашки нет.
                playing === t && !f.redealOnly && <span className="outcome-chip outcome-chip--playing">{tr('играли')}</span>
              )}
              {f.activeSki === t && (
                <span className="hand-top__mark hand-top__mark--ski" role="img" aria-label={tr('лыжа')}>
                  <MarkInk kind="ski" style={markStyle} size={15} />
                </span>
              )}
              {mode === 'penalty' && penaltyTeam === t && (
                <span className="hand-top__mark hand-top__mark--penalty" role="img" aria-label={tr('штраф')}>
                  <MarkInk kind="penalty" style={markStyle} size={15} />
                </span>
              )}
            </span>
            <ProgressBar
              value={state.totals[t]}
              target={rules.target}
              lead={lead === null || lead === t}
              from={f.nextScore ? f.baseScore.totals[t] : undefined}
            />
            <span className="hand-top__sub">
              {f.gameInput ? `${tr('еще')} ${needed?.[t] ?? ''}` : points > 0 ? `${tr('за слово')} +${points}` : tr('за слово —')}
            </span>
          </button>
        );
      })}
    </div>
  );
}
