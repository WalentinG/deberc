import { tr } from '../i18n';
import type { MatchState, ScoresheetRow } from '../domain/scoring';
import type { Match, TeamId } from '../domain/types';
import { roundOf } from './DealStrokes';
import { handPoints } from './Ledger';
import { MarkIcon } from './marks/Mark';

interface RoundsLedgerProps {
  match: Pick<Match, 'teams' | 'hands'>;
  state: MatchState;
  fontFamily?: string;
  newestFirst?: boolean;
  /** Кто сдавал каждую сдачу — имя игрока или пары. */
  dealerNames?: readonly string[];
  onlyLast?: boolean;
  onRowClick?: (row: ScoresheetRow) => void;
  next?: { dealer: TeamId; player?: string; onClick?: () => void };
}

/**
 * «По кругам»: список сдач, разбитый на круги по четыре. В строке — номер, кто сдавал и сколько записала каждая пара
 * (в том же порядке, что карточки счета). Итогов нет — они в счете вверху.
 */
export function RoundsLedger({ match, state, fontFamily, newestFirst, dealerNames, onlyLast, onRowClick, next }: RoundsLedgerProps) {
  const { teams, hands } = match;
  const prev = (index: number) => state.rows[index - 1] ?? ({ totals: state.start } as ScoresheetRow);
  const shown = onlyLast ? state.rows.slice(-1) : state.rows;
  const nextNo = state.rows.length + 1;
  const showNext = next !== undefined && !onlyLast;
  // Круги по порядку; у следующей сдачи может быть свой, еще пустой круг.
  const rounds = [...new Set([...shown.map((r) => roundOf(r.index + 1)), ...(showNext ? [roundOf(nextNo)] : [])])];
  const order = <T,>(items: T[]) => (newestFirst ? [...items].reverse() : items);

  const nextRow = () => {
    const cells = (
      <>
        <span className="rounds__no">{nextNo}</span>
        <span className="rounds__who rounds__who--next">
          <span className="rounds__who-name">{next!.player ?? tr(teams[next!.dealer].name)}</span>
          <MarkIcon kind="dealer" style="line" size={18} />
        </span>
        <span className="rounds__pts">—</span>
        <span className="rounds__pts">—</span>
      </>
    );
    return next!.onClick ? (
      <button key="next" className="rounds__row rounds__row--next ledger__row--next" aria-label={tr(`Сдача ${nextNo} — записать`)} onClick={next!.onClick}>
        {cells}
      </button>
    ) : (
      <div key="next" className="rounds__row rounds__row--next ledger__row--next">
        {cells}
      </div>
    );
  };

  const handRow = (row: ScoresheetRow) => {
    const input = hands[row.index]!.input;
    const cells = (
      <>
        <span className="rounds__no">{row.index + 1}</span>
        <span className="rounds__who">{dealerNames?.[row.index] ?? ''}</span>
        {(['A', 'B'] as const).map((team) => {
          const p = handPoints(row, prev(row.index), team, input);
          return (
            <span key={team} className={`rounds__pts lcol--${team} ${p.tone === 'plain' ? '' : p.tone}`}>
              {p.delta}
            </span>
          );
        })}
      </>
    );
    return onRowClick ? (
      <button key={row.handId} className="rounds__row" aria-label={tr(`Сдача ${row.index + 1}, исправить`)} onClick={() => onRowClick(row)}>
        {cells}
      </button>
    ) : (
      <div key={row.handId} className="rounds__row">
        {cells}
      </div>
    );
  };

  return (
    <div className={`card rounds ledger ledger--rounds${onlyLast ? ' ledger--only-last' : ''}`} style={fontFamily ? { fontFamily } : undefined}>
      {state.rows.length === 0 && !showNext && <div className="list-row muted">{tr('Пока ни одной сдачи')}</div>}
      {order(rounds).map((round) => {
        const rows = shown.filter((r) => roundOf(r.index + 1) === round).map(handRow);
        if (showNext && roundOf(nextNo) === round) rows.push(nextRow());
        return (
          <div key={round} className="rounds__round">
            {!onlyLast && <div className="rounds__title">{tr(`Круг ${round}`)}</div>}
            {order(rows)}
          </div>
        );
      })}
    </div>
  );
}
