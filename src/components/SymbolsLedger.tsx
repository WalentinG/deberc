import { tr } from '../i18n';
import type { CSSProperties } from 'react';
import { BOX_STROKES, paperStrip, type Glyph, type Note } from '../domain/paperSymbols';
import type { MatchState, ScoresheetRow } from '../domain/scoring';
import type { Match, TeamId } from '../domain/types';

/** Высота знака, px. */
const H = 26;

/** Знак записки: ⊗ — 100, ○ — 50, коробка палок (1–5 палок по 20). Зачёркнутый — бледный, с красной чертой. */
function GlyphSvg({ glyph }: { glyph: Glyph }) {
  const r = H * 0.4;
  const c = H / 2;
  const box = glyph.kind === 'sticks';
  const step = 6;
  const width = box ? step * 2 + 8 : H;
  const vertical = Math.min(glyph.strokes, 3);
  return (
    <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true" style={{ flex: 'none', overflow: 'visible' }}>
      {glyph.kind !== 'sticks' && <circle cx={c} cy={c} r={r} />}
      {glyph.kind === 'hundred' && (
        <path d={`M${c - r * 0.62} ${c - r * 0.62}L${c + r * 0.62} ${c + r * 0.62}M${c + r * 0.62} ${c - r * 0.62}L${c - r * 0.62} ${c + r * 0.62}`} />
      )}
      {box &&
        Array.from({ length: vertical }, (_, i) => <path key={i} d={`M${4 + i * step} ${H * 0.18}L${4 + i * step} ${H * 0.82}`} />)}
      {box && glyph.strokes >= 4 && <path d={`M1.5 ${H * 0.9}L${width - 1.5} ${H * 0.9}`} />}
      {box && glyph.strokes >= BOX_STROKES && <path d={`M1.5 ${H * 0.1}L${width - 1.5} ${H * 0.1}`} />}
    </svg>
  );
}

/** Мелкие цифры у знака: сверху (вычесть) и снизу (прибавить); устаревшие — зачёркнуты. */
function Notes({ notes }: { notes: Note[] }) {
  const line = (above: boolean) => {
    const list = notes.filter((n) => n.above === above);
    if (list.length === 0) return null;
    return (
      <span className={above ? 'sym__notes sym__notes--above' : 'sym__notes sym__notes--below'}>
        {list.map((n, i) => (
          <span key={i} className={n.crossed ? 'sym__note sym__note--crossed' : 'sym__note'}>
            {n.value}
          </span>
        ))}
      </span>
    );
  };
  return (
    <>
      {line(true)}
      {line(false)}
    </>
  );
}

/**
 * Записка символами — как на бумаге: у каждой пары одна строка знаков, которая растёт слева направо.
 * Знак нажимается — открывается сдача, в которой он нарисован (исправить).
 */
export function SymbolsLedger({
  match,
  state,
  onRowClick,
  fontFamily,
}: {
  match: Pick<Match, 'teams'>;
  state: MatchState;
  onRowClick?: (row: ScoresheetRow) => void;
  fontFamily?: string;
}) {
  const last = state.rows.length - 1;
  const strip = (team: TeamId) => {
    const s = paperStrip(state.start[team], state.rows.map((r) => r.totals[team]));
    const orphan = s.notes.filter((n) => n.glyph < 0);
    return (
      <div className="sym__strip">
        {orphan.length > 0 && (
          <span className="sym__glyph sym__glyph--empty">
            <Notes notes={orphan} />
          </span>
        )}
        {s.glyphs.map((g, i) => {
          const notes = s.notes.filter((n) => n.glyph === i);
          const row = g.hand >= 0 ? state.rows[g.hand] : undefined;
          const cls = `sym__glyph${g.struck ? ' sym__glyph--struck' : ''}${g.hand === last && last >= 0 ? ' sym__glyph--new' : ''}`;
          const body = (
            <>
              <GlyphSvg glyph={g} />
              <Notes notes={notes} />
            </>
          );
          return onRowClick && row ? (
            <button key={i} className={cls} aria-label={tr(`Сдача ${g.hand + 1}, исправить`)} onClick={() => onRowClick(row)}>
              {body}
            </button>
          ) : (
            <span key={i} className={cls}>
              {body}
            </span>
          );
        })}
      </div>
    );
  };
  const style: CSSProperties | undefined = fontFamily ? { fontFamily } : undefined;
  const empty = state.rows.length === 0 && state.start.A === 0 && state.start.B === 0;
  return (
    <div className="card sym ledger--symbols" style={style}>
      {empty && <div className="muted small sym__empty">{tr('Пока ни одной сдачи')}</div>}
      {(['A', 'B'] as const).map((t) => (
        <div key={t} className={`sym__row lcol--${t}`} role="group" aria-label={`${match.teams[t].name}: ${state.totals[t]}`}>
          <span className="sym__name">{match.teams[t].name}</span>
          {strip(t)}
        </div>
      ))}
    </div>
  );
}
