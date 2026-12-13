import { tr } from '../i18n';
import type { CSSProperties } from 'react';
import type { MatchState, ScoresheetRow } from '../domain/scoring';
import { countCombo } from '../domain/combos';
import type { HandInput, Match, TeamId } from '../domain/types';
import { DEFAULT_LEDGER_FORMAT, type DealerStyle, type LedgerAlign, type LedgerFormat } from './ledgerView';
import { Mark, MarkIcon } from './marks/Mark';
import type { MarkKind, MarkStyle } from './marks/icons';
import { SymbolNumber } from './SymbolNumber';
import { SymbolsLedger } from './SymbolsLedger';
import { RoundsLedger } from './RoundsLedger';
import { ROUND, startsRound } from './DealStrokes';

export { DEFAULT_LEDGER_FORMAT, LEDGER_FORMATS, type LedgerFormat } from './ledgerView';

interface LedgerProps {
  match: Pick<Match, 'teams' | 'hands'>;
  state: MatchState;
  markStyle: MarkStyle;
  format?: LedgerFormat;
  /** CSS font-family для цифр записки. */
  fontFamily?: string;
  /** Нажатие на сдачу (исправить). Без него ничего не нажимается. */
  onRowClick?: (row: ScoresheetRow) => void;
  /** Подсветить последнюю сдачу. */
  highlightLast?: boolean;
  /** Новые сдачи сверху. */
  newestFirst?: boolean;
  /** Кто сдавал каждую сдачу (domain/match.ts dealers().perHand) — если показываем. */
  dealers?: readonly TeamId[];
  /** Имена сдававших по сдачам (игрок или пара) — для формата «По кругам». */
  dealerNames?: readonly string[];
  /** Расположение цифр: слева, зеркально, по центру. */
  align?: LedgerAlign;
  /** Как показывать сдающего (если dealers заданы). */
  dealerStyle?: DealerStyle;
  /** Пометки, которые не показывать (терц, белла…). */
  hiddenMarks?: readonly MarkKind[];
  /** Только последняя сдача (история свёрнута, а счёта вверху нет). */
  onlyLast?: boolean;
  /** Последняя сдача — крупно: счёта вверху нет, её итог и есть текущий счёт. */
  bigLast?: boolean;
  /**
   * Следующая сдача (партия идёт): пустая строка «N+1» с колодой на стороне пары, которая сдаёт, — как на бумаге.
   * С onClick строка — кнопка «записать сдачу».
   */
  next?: { dealer: TeamId; player?: string; onClick?: () => void };
}

/** Записка: строка на сдачу (или столбики итогов в формате «Как на бумаге»). Все числа — из computeMatch. */
export function Ledger(props: LedgerProps) {
  const { match, state, markStyle, format = DEFAULT_LEDGER_FORMAT, fontFamily, onRowClick, highlightLast = true } = props;
  const rows = props.onlyLast ? state.rows.slice(-1) : props.newestFirst ? [...state.rows].reverse() : state.rows;
  // «Номером сбоку»: номер сдачи — в колонке со стороны сдававших (слева от «Мы» или справа от «Вы»).
  const numSide = (props.dealerStyle === 'number' || props.dealerStyle === 'deck') && props.dealers !== undefined;
  const deckSide = props.dealerStyle === 'deck' && props.dealers !== undefined;
  const { teams, hands } = match;
  const style: CSSProperties | undefined = fontFamily ? { fontFamily } : undefined;

  if (state.rows.length > 0 && format === 'paper') {
    return <PaperLedger {...props} />;
  }
  if (format === 'rounds') {
    return <RoundsLedger match={match} state={state} fontFamily={fontFamily} newestFirst={props.newestFirst} dealerNames={props.dealerNames} onlyLast={props.onlyLast} onRowClick={onRowClick} next={props.next} />;
  }
  // «Символами» — как на бумаге: у пары одна растущая строка знаков, а не строки сдач.
  if (format === 'symbols') {
    return <SymbolsLedger match={match} state={state} onRowClick={onRowClick} fontFamily={fontFamily} />;
  }

  return (
    <div
      className={`card list ledger ledger--${format} ledger--align-${props.align ?? 'left'}${numSide ? ' ledger--num-side' : ''}${props.onlyLast ? ' ledger--only-last' : ''}`}
      style={style}
    >
      <div className="ledger__row ledger__row--head">
        <span>{numSide ? '' : '#'}</span>
        <span className="lcol lcol--A">{teams.A.name}</span>
        <span className="lcol lcol--B">{teams.B.name}</span>
        {numSide && <span />}
      </div>
      {state.rows.length === 0 && !hasStart(state) && !props.next && (
        <div className="list-row muted" style={{ borderTop: '1px solid var(--dn-separator)' }}>
          {tr("Пока ни одной сдачи")}
        </div>
      )}
      {!props.newestFirst && !(props.onlyLast && state.rows.length > 0) && <StartRow state={state} numSide={numSide} />}
      {props.newestFirst && props.next && <NextRow next={props.next} number={state.rows.length + 1} markStyle={markStyle} numSide={numSide} deckSide={deckSide} />}
      {rows.map((row) => {
        const input = hands[row.index]!.input;
        const isLast = row.index === state.rows.length - 1;
        // Линия после каждого круга (4 сдачи): у строки, над которой круг сменился.
        const round = !props.onlyLast && (props.newestFirst ? roundEndsAbove(row.index, state.rows.length, !!props.next) : startsRound(row.index));
        const cls = `${highlightLast && isLast ? 'ledger__row ledger__row--last' : 'ledger__row'}${props.bigLast && isLast ? ' ledger__row--big' : ''}${round ? ' ledger__row--round' : ''}`;
        const dealer = props.dealers?.[row.index];
        const style = props.dealerStyle ?? 'icon';
        // Значок/буква — только в стиле «значком»; фон и стрелка рисуются здесь, не в ячейке.
        const cellProps = { row, prev: prevRow(state, row.index), input, markStyle, hiddenMarks: props.hiddenMarks, format, isLast, dealer: style === 'icon' ? dealer : undefined, winner: isLast ? state.winner : null };
        const tint = (team: TeamId) =>
          dealer !== team ? '' : style === 'tint' ? ' lcol--dealer' : style === 'outline' ? ' lcol--outline' : '';
        const cells = (
          <>
            <span className="muted small ledger__num">
              {style === 'arrow' && dealer === 'A' && <span className="dealer-arrow" aria-label={tr('сдавали')}>‹</span>}
              {deckSide ? row.index + 1 : !numSide || dealer === 'A' ? row.index + 1 : ''}
              {deckSide && dealer === 'A' && <DeckMark markStyle={markStyle} />}
              {style === 'arrow' && dealer === 'B' && <span className="dealer-arrow" aria-label={tr('сдавали')}>›</span>}
            </span>
            <span className={`lcol lcol--A${tint('A')}`}>
              <Cell {...cellProps} team="A" />
            </span>
            <span className={`lcol lcol--B${tint('B')}`}>
              <Cell {...cellProps} team="B" />
            </span>
            {numSide && (
              <span className="muted small ledger__num ledger__num--right">
                {deckSide ? dealer === 'B' && <DeckMark markStyle={markStyle} /> : dealer === 'B' ? row.index + 1 : ''}
              </span>
            )}
          </>
        );
        return onRowClick ? (
          <button
            key={row.handId}
            className={cls}
            aria-label={tr(`Сдача ${row.index + 1}, исправить`)}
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
      {!props.newestFirst && props.next && <NextRow next={props.next} number={state.rows.length + 1} markStyle={markStyle} numSide={numSide} deckSide={deckSide} round={!props.onlyLast && startsRound(state.rows.length)} />}
      {props.newestFirst && !(props.onlyLast && state.rows.length > 0) && <StartRow state={state} numSide={numSide} />}
    </div>
  );
}

/** «Картами у номера»: маленький значок карт у номера сдачи (тот же, что в строке следующей сдачи). */
function DeckMark({ markStyle }: { markStyle: MarkStyle }) {
  const icon = markStyle === 'line' || markStyle === 'fill' || markStyle === 'playful' ? markStyle : 'line';
  return (
    <span className="ledger__deck ledger__deck--num" role="img" aria-label={tr('сдавали')}>
      <MarkIcon kind="dealer" style={icon} size={16} />
    </span>
  );
}

/** Строка следующей сдачи: номер и колода на стороне пары, которая сдаёт (без имени). Нажатие — записать сдачу. */
function NextRow({ next, number, markStyle, numSide, deckSide, round = false }: { next: NonNullable<LedgerProps['next']>; number: number; markStyle: MarkStyle; numSide: boolean; deckSide: boolean; round?: boolean }) {
  const cls = `ledger__row ledger__row--next${round ? ' ledger__row--round' : ''}`;
  const icon = markStyle === 'line' || markStyle === 'fill' || markStyle === 'playful' ? markStyle : 'line';
  const deck = (team: TeamId) =>
    next.dealer === team ? (
      <span className="ledger__deck">
        <MarkIcon kind="dealer" style={icon} size={22} />
        {/* Круговая с «Порядком за столом» — рядом с колодой имя того, кто сдаёт. */}
        {next.player && <span className="ledger__deck-name">{next.player}</span>}
      </span>
    ) : null;
  const cells = (
    <>
      <span className="muted small ledger__num">{deckSide || !numSide || next.dealer === 'A' ? number : ''}</span>
      <span className="lcol lcol--A">{deck('A')}</span>
      <span className="lcol lcol--B">{deck('B')}</span>
      {numSide && <span className="muted small ledger__num ledger__num--right">{!deckSide && next.dealer === 'B' ? number : ''}</span>}
    </>
  );
  return next.onClick ? (
    <button className={cls} data-dealer={next.dealer} aria-label={tr(`Сдача ${number} — записать`)} onClick={next.onClick}>
      {cells}
    </button>
  ) : (
    <div className={cls} data-dealer={next.dealer}>
      {cells}
    </div>
  );
}

/** Новые сверху: над этой сдачей (она последняя в своём круге) идёт следующий круг — линия у её верхнего края. */
function roundEndsAbove(index: number, count: number, hasNext: boolean): boolean {
  return (index + 1) % ROUND === 0 && (index < count - 1 || hasNext);
}

const hasStart = (state: MatchState) => state.start.A !== 0 || state.start.B !== 0;

/** Предыдущая строка; для первой сдачи — начальный счёт. */
function prevRow(state: MatchState, index: number): ScoresheetRow | undefined {
  return state.rows[index - 1] ?? (hasStart(state) ? ({ totals: state.start } as ScoresheetRow) : undefined);
}

/** Строка «Начало» — партию продолжили с бумаги. */
function StartRow({ state, numSide }: { state: MatchState; numSide: boolean }) {
  if (!hasStart(state)) return null;
  return (
    <div className="ledger__row ledger__row--start">
      <span className="muted small ledger__num">{numSide ? '' : '0'}</span>
      {(['A', 'B'] as const).map((t) => (
        <span key={t} className={`lcol lcol--${t}`}>
          <span className="lcell">
            <span className="muted small">{tr('начало')}</span>
            <span className="lcell__total">{state.start[t]}</span>
          </span>
        </span>
      ))}
      {numSide && <span />}
    </div>
  );
}

interface MarkItem {
  kind: MarkKind;
  count?: number;
  suffix?: string;
  word?: string;
}

/** Какие пометки показать у команды в сдаче. Порядок: бэйт, комбинации, белла, лыжа, штраф. */
export function cellMarks(row: ScoresheetRow, team: TeamId, input: HandInput, dealer?: TeamId, win?: boolean | 'lose'): MarkItem[] {
  const { result } = row;
  const marks: MarkItem[] = [];
  const isPlaying = row.playing === team;

  if (row.baitNo !== null && isPlaying) marks.push({ kind: 'bait', suffix: String(row.baitNo), word: `Б${row.baitNo}` });
  // «За слово» номером игры — комбинации подобраны приложением, какие были на самом деле, неизвестно: не рисуем.
  if (input.ski !== team && !input.wordGame) {
    for (const kind of ['terz', 'fifty', 'hundred'] as const) {
      const count = countCombo(input.combos[team], kind);
      if (count > 0) marks.push({ kind, count });
    }
  }
  if (input.bella === team && !input.wordGame) marks.push({ kind: 'bella' });
  // При штрафе-пересдаче сдача не записана — лыжи в ней нет (старые записи могли её сохранить).
  if (input.ski === team && result.outcome !== 'penalty') marks.push({ kind: 'ski' });
  if (result.outcome === 'penalty' && input.penalty?.team === team) {
    marks.push({ kind: 'penalty', word: 'пересдача' });
  }
  if (dealer === team) marks.push({ kind: 'dealer' });
  if (win === true) marks.push({ kind: 'win' });
  if (win === 'lose') marks.push({ kind: 'lose' });
  return marks;
}

type Tone = 'success' | 'danger' | 'warning' | 'plain';

/** Очки за сдачу и их цвет — общие для всех форматов. «Кто играл» видно по цвету, без отдельной метки. */
export function handPoints(row: ScoresheetRow, prev: ScoresheetRow | undefined, team: TeamId, input: HandInput) {
  const { result } = row;
  const isPlaying = row.playing === team;
  const delta = row.totals[team] - (prev?.totals[team] ?? 0);
  const signed = delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : '0';

  if (isPlaying && result.outcome === 'bait') {
    const zero = input.forcedBait ? '0' : `0 (${result.raw[team]})`;
    // При штрафе за 3-й бэйт прибавка отрицательная — показываем её.
    return { scored: zero, delta: delta < 0 ? signed : zero, tone: 'danger' as Tone };
  }
  if (isPlaying && result.outcome === 'hanging') {
    const hang = tr(`вис. ${result.hangingOut?.points}`);
    return { scored: hang, delta: hang, tone: 'warning' as Tone };
  }
  // Наследие: старая сдача с досрочным закрытием — зелёным у закрывших (у них очки), как раньше.
  const made = (isPlaying && result.outcome === 'made') || (result.outcome === 'closed' && result.scored[team] > 0);
  const tone: Tone = made ? 'success' : delta < 0 ? 'danger' : 'plain';
  return { scored: String(result.scored[team]), delta: signed, tone };
}

const toneClass = (t: Tone) => (t === 'plain' ? '' : t);

function Cell(props: {
  row: ScoresheetRow;
  prev: ScoresheetRow | undefined;
  team: TeamId;
  input: HandInput;
  markStyle: MarkStyle;
  hiddenMarks?: readonly MarkKind[];
  format: LedgerFormat;
  isLast: boolean;
  dealer?: TeamId;
  /** Победитель партии — значок на последней строке. */
  winner?: TeamId | null;
}) {
  const { row, prev, team, input, markStyle, format, isLast, dealer } = props;
  const penalty = row.result.penalties[team];
  const p = handPoints(row, prev, team, input);
  const markItems = cellMarks(row, team, input, dealer, props.winner ? (props.winner === team ? true : 'lose') : undefined).filter(
    (m) => !props.hiddenMarks?.includes(m.kind),
  );
  const marks = (
    <>
      {markItems.map((m, i) => (
        <Mark key={i} style={markStyle} {...m} />
      ))}
      {penalty > 0 && format === 'classic' && <span className="tag tag--danger">−{penalty}</span>}
    </>
  );
  const total = row.totals[team];

  switch (format) {
    case 'stacked':
      return (
        <span className="lcell">
          <span className={`lcell__delta ${toneClass(p.tone)}`}>
            {p.delta}
            {marks}
          </span>
          <span className="lcell__total">{total}</span>
        </span>
      );

    case 'side':
      return (
        <span className="lcell">
          <span className="lcell__side">
            <span className="lcell__total">{total}</span>
            <span className={`lcell__delta ${toneClass(p.tone)}`}>{p.delta}</span>
          </span>
          {markItems.length > 0 && <span className="lcell__marks">{marks}</span>}
        </span>
      );

    case 'symbols': {
      // Символами пишем итог; старые строки бледнее. Отрицательный итог — числом.
      const bait = row.baitNo !== null && row.playing === team;
      return (
        <span className={isLast ? 'lcell lcell--sym' : 'lcell lcell--sym lcell--old'}>
          <span className="lcell__side">
            {total >= 0 ? <SymbolNumber value={total} size={isLast ? 24 : 19} /> : <b className="danger">{total}</b>}
            {bait && <b className="danger lcell__word">{tr("Б")}{row.baitNo}</b>}
            {dealer === team && <span className="muted lcell__word">{tr('С')}</span>}
          </span>
        </span>
      );
    }

    default:
      return (
        <span>
          <span className="ledger__points">
            <b className={toneClass(p.tone)}>{p.scored}</b>
            {marks}
          </span>
          <span className="ledger__total">= {total}</span>
        </span>
      );
  }
}

/** «Как на бумаге»: у каждой пары столбик итогов, старые зачёркнуты, последний крупно, рядом прибавка. */
function PaperLedger({ match, state, fontFamily, onRowClick, newestFirst, dealers, align, dealerStyle, onlyLast, bigLast }: LedgerProps) {
  const rows = onlyLast ? state.rows.slice(-1) : newestFirst ? [...state.rows].reverse() : state.rows;
  const { teams } = match;
  const startLine = (team: TeamId) =>
    hasStart(state) ? (
      <div className="paper__line">
        <span className="paper__total">{state.start[team]}</span>
      </div>
    ) : null;
  const column = (team: TeamId) =>
    rows.map((row) => {
      const input = match.hands[row.index]!.input;
      const p = handPoints(row, prevRow(state, row.index), team, input);
      const last = row.index === state.rows.length - 1;
      const bait = row.baitNo !== null && row.playing === team ? ` Б${row.baitNo}` : '';
      const isDealer = dealers?.[row.index] === team;
      // На бумаге: фон и обводка — у строки, остальные способы — буквой «с».
      const lineMark = isDealer && dealerStyle === 'tint' ? ' paper__line--tint' : isDealer && dealerStyle === 'outline' ? ' paper__line--outline' : '';
      const dealt = isDealer && !lineMark ? ` ${tr('с')}` : '';
      const big = bigLast && last ? ' paper__line--big' : '';
      const round = !onlyLast && (newestFirst ? roundEndsAbove(row.index, state.rows.length, false) : startsRound(row.index)) ? ' paper__line--round' : '';
      const won = last && state.winner === team ? ' ★' : '';
      const content = (
        <>
          <span className={last ? 'paper__total paper__total--last' : 'paper__total'}>{row.totals[team]}</span>
          <span className={`paper__delta ${toneClass(p.tone)}`}>
            {p.delta}
            {bait}
            {dealt}
            {won}
          </span>
        </>
      );
      return onRowClick ? (
        <button
          key={row.handId}
          className={`paper__line${lineMark}${big}${round}`}
          aria-label={tr(`Сдача ${row.index + 1}, исправить`)}
          onClick={() => onRowClick(row)}
        >
          {content}
        </button>
      ) : (
        <div key={row.handId} className={`paper__line${lineMark}${big}${round}`}>
          {content}
        </div>
      );
    });

  return (
    <div className={`card paper ledger--align-${align ?? 'left'}${onlyLast ? ' paper--only-last' : ''}`} style={fontFamily ? { fontFamily } : undefined}>
      {(['A', 'B'] as const).map((t) => (
        <div key={t} className={`paper__col lcol lcol--${t}`}>
          <div className="paper__name">{teams[t].name}</div>
          {!newestFirst && !onlyLast && startLine(t)}
          {column(t)}
          {newestFirst && !onlyLast && startLine(t)}
        </div>
      ))}
    </div>
  );
}
