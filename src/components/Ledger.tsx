import type { MatchState, ScoresheetRow } from '../domain/scoring';
import { countCombo } from '../domain/combos';
import type { HandInput, Match, TeamId } from '../domain/types';
import { Mark } from './marks/Mark';
import type { MarkKind, MarkStyle } from './marks/icons';

/**
 * Формат записки:
 * - classic — очки за сдачу крупно, итог мелко под ними (= 182);
 * - stacked — прибавка за сдачу мелко (+182), под ней крупно итог;
 * - inline — прибавка и итог в одну строку, пометки ниже (компактно).
 */
export type LedgerFormat = 'classic' | 'stacked' | 'inline';
export const DEFAULT_LEDGER_FORMAT: LedgerFormat = 'stacked';

export const LEDGER_FORMATS: { id: LedgerFormat; title: string; description: string }[] = [
  { id: 'stacked', title: 'Прибавка над итогом', description: 'Сверху мелко «+182», под ней крупно счёт. Сразу видно и сдачу, и сколько стало.' },
  { id: 'inline', title: 'В строку', description: 'Прибавка слева, счёт справа, пометки ниже. Больше сдач на экране.' },
  { id: 'classic', title: 'Классика', description: 'Крупно очки за сдачу, мелко итог «= 182».' },
];

interface LedgerProps {
  match: Pick<Match, 'teams' | 'hands'>;
  state: MatchState;
  markStyle: MarkStyle;
  format?: LedgerFormat;
  /** Нажатие на строку (исправить сдачу). Без него строки не нажимаются. */
  onRowClick?: (row: ScoresheetRow) => void;
  /** Подсветить последнюю сдачу. */
  highlightLast?: boolean;
}

/** Таблица записки: строка на сдачу, очки за сдачу с пометками и нарастающий итог. */
export function Ledger({ match, state, markStyle, format = 'classic', onRowClick, highlightLast = true }: LedgerProps) {
  const { teams, hands } = match;
  return (
    <div className="card list">
      <div className="ledger__row ledger__row--head">
        <span>#</span>
        <span>{teams.A.name}</span>
        <span>{teams.B.name}</span>
      </div>
      {state.rows.length === 0 && (
        <div className="list-row muted" style={{ borderTop: '1px solid var(--dn-separator)' }}>
          Пока ни одной сдачи
        </div>
      )}
      {state.rows.map((row) => {
        const input = hands[row.index]!.input;
        const isLast = highlightLast && row.index === state.rows.length - 1;
        const cls = isLast ? 'ledger__row ledger__row--last' : 'ledger__row';
        const cells = (
          <>
            <span className="muted small">{row.index + 1}</span>
            <Cell row={row} prev={state.rows[row.index - 1]} team="A" input={input} markStyle={markStyle} format={format} />
            <Cell row={row} prev={state.rows[row.index - 1]} team="B" input={input} markStyle={markStyle} format={format} />
          </>
        );
        return onRowClick ? (
          <button
            key={row.handId}
            className={cls}
            aria-label={`Сдача ${row.index + 1}, исправить`}
            onClick={() => onRowClick(row)}
          >
            {cells}
          </button>
        ) : (
          <div key={row.handId} className={cls}>
            {cells}
          </div>
        );
      })}
    </div>
  );
}

interface MarkItem {
  kind: MarkKind;
  count?: number;
  suffix?: string;
  word?: string;
}

/** Какие пометки показать у команды в сдаче. Порядок: бэйт, комбинации, белла, лыжа, партия, штраф. */
export function cellMarks(row: ScoresheetRow, team: TeamId, input: HandInput): MarkItem[] {
  const { result } = row;
  const marks: MarkItem[] = [];
  const isPlaying = row.playing === team;

  if (row.baitNo !== null && isPlaying) marks.push({ kind: 'bait', suffix: String(row.baitNo), word: `Б${row.baitNo}` });
  if (input.ski !== team) {
    for (const kind of ['terz', 'fifty', 'hundred'] as const) {
      const count = countCombo(input.combos[team], kind);
      if (count > 0) marks.push({ kind, count });
    }
  }
  if (input.bella === team) marks.push({ kind: 'bella' });
  if (input.ski === team) marks.push({ kind: 'ski' });
  if (result.outcome === 'closed' && input.closing?.team === team) marks.push({ kind: 'closing' });
  if (result.outcome === 'penalty' && input.penalty?.team === team) {
    marks.push({ kind: 'penalty', word: 'пересдача' });
  }
  return marks;
}

type Tone = 'success' | 'danger' | 'warning' | 'plain';

/** Очки за сдачу и их цвет — общие для всех форматов. */
function handPoints(row: ScoresheetRow, prev: ScoresheetRow | undefined, team: TeamId, input: HandInput) {
  const { result } = row;
  const isPlaying = row.playing === team;
  const delta = row.totals[team] - (prev?.totals[team] ?? 0);
  const signed = delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : '0';

  if (isPlaying && result.outcome === 'bait') {
    return { scored: input.forcedBait ? '0' : `0 (${result.raw[team]})`, delta: signed, tone: 'danger' as Tone };
  }
  if (isPlaying && result.outcome === 'hanging') {
    return { scored: `вис. ${result.hangingOut?.points}`, delta: `вис. ${result.hangingOut?.points}`, tone: 'warning' as Tone };
  }
  const made = (isPlaying && result.outcome === 'made') || (result.outcome === 'closed' && result.scored[team] > 0);
  const tone: Tone = made ? 'success' : delta < 0 ? 'danger' : 'plain';
  return { scored: String(result.scored[team]), delta: signed, tone };
}

const toneClass = (t: Tone) => (t === 'plain' ? '' : t === 'warning' ? 'warning' : t);

/** Ячейка записки. Все числа — из computeMatch; формат меняет только раскладку. */
function Cell(props: {
  row: ScoresheetRow;
  prev: ScoresheetRow | undefined;
  team: TeamId;
  input: HandInput;
  markStyle: MarkStyle;
  format: LedgerFormat;
}) {
  const { row, prev, team, input, markStyle, format } = props;
  const isPlaying = row.playing === team;
  const penalty = row.result.penalties[team];
  const p = handPoints(row, prev, team, input);
  // «Кто играл» видно по цвету: зелёный — сыграли, красный — бэйт, жёлтый — висяк.
  const dot = null;
  const marks = (
    <>
      {cellMarks(row, team, input).map((m, i) => (
        <Mark key={i} style={markStyle} {...m} />
      ))}
      {penalty > 0 && format === 'classic' && <span className="tag tag--danger">−{penalty}</span>}
    </>
  );

  if (format === 'stacked') {
    return (
      <span className="lcell">
        <span className={`lcell__delta ${toneClass(p.tone)}`}>
          {dot}
          {p.tone === 'danger' && isPlaying && row.result.outcome === 'bait' ? p.scored : p.delta}
          {marks}
        </span>
        <span className="lcell__total">{row.totals[team]}</span>
      </span>
    );
  }

  if (format === 'inline') {
    const hasMarks = cellMarks(row, team, input).length > 0;
    return (
      <span className="lcell">
        <span className="lcell__line">
          {dot}
          <span className={`lcell__delta-inline ${toneClass(p.tone)}`}>
            {p.tone === 'danger' && isPlaying && row.result.outcome === 'bait' ? p.scored : p.delta}
          </span>
          <span className="lcell__total-inline">{row.totals[team]}</span>
        </span>
        {hasMarks && <span className="lcell__marks">{marks}</span>}
      </span>
    );
  }

  return (
    <span>
      <span className="ledger__points">
        {dot}
        <b className={toneClass(p.tone)}>{p.scored}</b>
        {marks}
      </span>
      <span className="ledger__total">= {row.totals[team]}</span>
    </span>
  );
}
