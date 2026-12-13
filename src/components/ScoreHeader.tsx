import { isPairName } from '../domain/roundRobin';
import { tr } from '../i18n';
import { computeMatch, pointsNeeded, type MatchState } from '../domain/scoring';
import type { Match, TeamId } from '../domain/types';
import { MarkIcon } from './marks/Mark';
import { SantaHat } from './Decor';

/** Точки бэйтов ●●○: закрашено столько, сколько бэйтов; всего точек — до штрафного бэйта. */
export function BaitDots({ count, penaltyFrom }: { count: number; penaltyFrom: number }) {
  const total = Math.max(penaltyFrom, count);
  return (
    <span className="bait-dots" role="img" aria-label={tr(`Бэйтов: ${count} из ${penaltyFrom}`)}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={i < count ? 'bait-dots__dot bait-dots__dot--on' : 'bait-dots__dot'} />
      ))}
    </span>
  );
}

/**
 * Полоса прогресса до цели партии. lead — пара впереди: полоса цвета акцента, у отстающей — серая.
 * from — счет до сдачи (ввод сдачи): изменение видно отдельным куском — прибавка зеленым, потеря красным.
 */
export function ProgressBar({ value, target, lead, from }: { value: number; target: number; lead: boolean; from?: number }) {
  const pct = (v: number) => Math.max(0, Math.min(100, (v / target) * 100));
  const base = from === undefined ? pct(value) : pct(Math.min(from, value));
  const delta = from === undefined ? 0 : Math.abs(pct(value) - pct(from));
  const up = from !== undefined && value > from;
  return (
    <div className="progress">
      <div className={lead ? 'progress__bar' : 'progress__bar progress__bar--trail'} style={{ width: `${base}%` }} />
      {delta > 0 && (
        <div
          className={up ? 'progress__delta progress__delta--up' : 'progress__delta progress__delta--down'}
          data-delta={up ? 'up' : 'down'}
          style={{ width: `${delta}%` }}
        />
      )}
    </div>
  );
}

/**
 * Шапка записки: счет двух пар карточками — имя и бэйты, крупный счет, полоса прогресса, «еще N».
 * Кто впереди — карточка на мягкой подложке акцента и цветная полоса; у отстающей пары имя приглушено.
 * На полосе видно, что дала последняя сдача: прибавка — зеленым куском, потеря — красным (как на вводе сдачи).
 * showNeeded — писать ли под счетом «еще N» (в оконченной партии не показываем).
 * big — крупный счет: карточки встают друг под другом. fill — еще и растянуть их на всю свободную высоту
 * (режим «Авто» при свернутой истории); без fill высота постоянная.
 */
export function ScoreHeader({ match, state, showNeeded = true, big = false, fill = false }: { match: Match; state: MatchState; showNeeded?: boolean; big?: boolean; fill?: boolean }) {
  const { totals, winner } = state;
  // Синяя обводка — кто впереди по очкам; когда партия выиграна — у победителей.
  const needed = showNeeded ? pointsNeeded(state, match.rules.target) : null;
  const leader: TeamId | null = winner ?? (totals.A === totals.B ? null : totals.A > totals.B ? 'A' : 'B');
  // Счет до последней сдачи — от него на полосе виден ее вклад. Партия окончена — полоса без кусков.
  const before = winner === null && match.hands.length > 0 ? computeMatch({ ...match, hands: match.hands.slice(0, -1) }).totals : null;

  return (
    <div className={big ? (fill ? 'score-header score-header--big score-header--fill' : 'score-header score-header--big') : 'score-header'}>
      {(['A', 'B'] as const).map((t) => {
        return (
          <div key={t} className={leader === t ? 'score-card score-card--lead' : leader ? 'score-card score-card--trail' : 'score-card'}>
            <SantaHat className="decor-hat--card" />
            {winner === t && (
              <span className="score-card__trophy" aria-hidden="true">
                <MarkIcon kind="win" style="playful" size={52} />
              </span>
            )}
            <div className="row-flex between">
              {/* Крупный счет (карточки друг под другом): места хватает — у круговой полными именами «Петрович – Валик». */}
              <b>{big && isPairName(match.teams[t]) ? match.teams[t].players.join(' – ') : match.teams[t].name}</b>
              {winner !== t && <BaitDots count={state.baits[t]} penaltyFrom={match.rules.baitPenaltyFrom} />}
            </div>
            <div className="score-card__total">{totals[t]}</div>
            <ProgressBar value={totals[t]} target={match.rules.target} lead={leader !== null && leader !== t ? false : true} from={before?.[t]} />
            {/* Под счетом — только «еще N» (или победа): имена игроков не повторяем, пара и так названа сверху. */}
            {(winner !== null || needed) && (
              <div className={winner === t ? 'small score-card__won' : winner ? 'muted small score-card__lost' : 'muted small'}>
                {winner === t ? (
                  <>
                    <MarkIcon kind="win" style="playful" size={14} /> {tr('победа')}
                  </>
                ) : winner !== null ? (
                  <>
                    <MarkIcon kind="lose" style="playful" size={14} /> {tr('проиграли')}
                  </>
                ) : (
                  needed && (
                    <>
                      {tr('еще')} {needed[t]}
                    </>
                  )
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
