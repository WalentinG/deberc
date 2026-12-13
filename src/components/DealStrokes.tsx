import type { ScoresheetRow } from '../domain/scoring';
import type { TeamId } from '../domain/types';

/** Сколько сдач в круге: в паре на пару каждый из четверых сдаёт по разу. */
export const ROUND = 4;
/** Сколько последних кругов показываем штрихами (вместе с текущим) — чтобы строка не разъезжалась. */
const SHOWN_ROUNDS = 3;
const MIN_H = 10;
const MAX_H = 20;
const NEXT_H = 24;
/** Обычная сдача без «за слово» — 162 очка; сотня сверху — уже самый высокий штрих. */
const BASE_POINTS = 162;
const TOP_POINTS = 262;

export interface DealStroke {
  /** Номер сдачи (с 1). */
  no: number;
  /** Кто играл; у следующей сдачи — 'next'. */
  tone: TeamId | 'next';
  /** Высота штриха, px: чем крупнее сдача, тем выше. */
  height: number;
}

/** Номер круга для сдачи с этим номером (с 1). */
export const roundOf = (handNo: number): number => Math.floor((handNo - 1) / ROUND) + 1;

/** Сдача с этим индексом (с 0) открывает новый круг (и она не первая в партии). */
export const startsRound = (index: number): boolean => index > 0 && index % ROUND === 0;

function strokeHeight(row: ScoresheetRow): number {
  const points = row.result.raw.A + row.result.raw.B;
  const share = (points - BASE_POINTS) / (TOP_POINTS - BASE_POINTS);
  return Math.round(MIN_H + Math.min(1, Math.max(0, share)) * (MAX_H - MIN_H));
}

/**
 * Штрихи сдач по кругам: последние круги (не больше SHOWN_ROUNDS), в каждом до четырёх штрихов.
 * withNext — в конец добавляется штрих следующей сдачи (партия идёт).
 */
export function dealStrokes(rows: readonly ScoresheetRow[], withNext: boolean): DealStroke[][] {
  const all: DealStroke[] = rows.map((row) => ({ no: row.index + 1, tone: row.playing, height: strokeHeight(row) }));
  if (withNext) all.push({ no: rows.length + 1, tone: 'next', height: NEXT_H });
  if (all.length === 0) return [];
  const lastRound = roundOf(all[all.length - 1]!.no);
  const firstRound = Math.max(1, lastRound - SHOWN_ROUNDS + 1);
  const groups: DealStroke[][] = [];
  for (let round = firstRound; round <= lastRound; round++) {
    groups.push(all.filter((s) => roundOf(s.no) === round));
  }
  return groups;
}

/** Штрихи сдач: по четыре — круг; выше — крупнее сдача; цвет — кто играл; следующая сдача — золотом. Только для глаз. */
export function DealStrokes({ rows, withNext }: { rows: readonly ScoresheetRow[]; withNext: boolean }) {
  return (
    <span className="deal-strokes" aria-hidden="true" data-testid="deal-strokes">
      {dealStrokes(rows, withNext).map((group) => (
        <span key={group[0]!.no} className="deal-strokes__round">
          {group.map((s) => (
            <span key={s.no} className={`deal-stroke deal-stroke--${s.tone}`} style={{ height: s.height }} />
          ))}
        </span>
      ))}
    </span>
  );
}
