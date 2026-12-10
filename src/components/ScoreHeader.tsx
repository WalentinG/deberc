import { tr } from '../i18n';
import { pointsNeeded, type MatchState } from '../domain/scoring';
import type { Match, TeamId } from '../domain/types';
import { joinPlayers } from '../store';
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

/** Полоса прогресса до цели партии. lead — пара впереди: полоса цвета акцента, у отстающей — серая. */
export function ProgressBar({ value, target, lead }: { value: number; target: number; lead: boolean }) {
  const pct = Math.max(0, Math.min(100, (value / target) * 100));
  return (
    <div className="progress">
      <div className={lead ? 'progress__bar' : 'progress__bar progress__bar--trail'} style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * Шапка записки: счёт двух пар без рамок — имя и бэйты, крупный счёт, полоса прогресса, «ещё N».
 * Кто впереди — видно по цветной полосе; у отстающей пары счёт приглушён.
 * showNeeded — писать ли под счётом «ещё N» (в оконченной партии не показываем).
 * big — крупный счёт: карточки встают друг под другом. fill — ещё и растянуть их на всю свободную высоту
 * (режим «Авто» при свёрнутой истории); без fill высота постоянная.
 */
export function ScoreHeader({ match, state, showNeeded = true, big = false, fill = false }: { match: Match; state: MatchState; showNeeded?: boolean; big?: boolean; fill?: boolean }) {
  const { totals, winner } = state;
  // Синяя обводка — кто впереди по очкам; когда партия выиграна — у победителей.
  const needed = showNeeded ? pointsNeeded(state, match.rules.target) : null;
  const leader: TeamId | null = winner ?? (totals.A === totals.B ? null : totals.A > totals.B ? 'A' : 'B');

  return (
    <div className={big ? (fill ? 'score-header score-header--big score-header--fill' : 'score-header score-header--big') : 'score-header'}>
      {(['A', 'B'] as const).map((t) => {
        // Игроки — только у круговой (название пары там из имён). У обычной партии игроков больше не вписывают,
        // а оставшиеся в старых сохранениях не показываем.
        const players = match.roundRobin ? joinPlayers(match.teams[t]) : '';
        return (
          <div key={t} className={leader === t ? 'score-card score-card--lead' : leader ? 'score-card score-card--trail' : 'score-card'}>
            <SantaHat className="decor-hat--card" />
            {winner === t && (
              <span className="score-card__trophy" aria-hidden="true">
                <MarkIcon kind="win" style="playful" size={52} />
              </span>
            )}
            <div className="row-flex between">
              <b>{match.teams[t].name}</b>
              {winner !== t && <BaitDots count={state.baits[t]} penaltyFrom={match.rules.baitPenaltyFrom} />}
            </div>
            <div className="score-card__total">{totals[t]}</div>
            <ProgressBar value={totals[t]} target={match.rules.target} lead={leader !== null && leader !== t ? false : true} />
            {(winner !== null || needed || players) && (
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
                      {tr('ещё')} {needed[t]}
                    </>
                  )
                )}
                {players && (winner !== null || needed ? ` · ${players}` : players)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
