import { computeMatch } from '../domain/scoring';
import type { TeamId } from '../domain/types';
import { useStore } from '../store';

export function ScoresheetScreen({ matchId }: { matchId: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  const go = useStore((s) => s.go);
  const finishMatch = useStore((s) => s.finishMatch);
  if (!match) return <p className="hint">Партия не найдена</p>;

  const state = computeMatch(match);
  const { teams, rules } = match;
  const winner = state.winner;

  return (
    <div>
      <h1>Записка</h1>

      <div className="section" style={{ padding: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, textAlign: 'center' }}>
          {(['A', 'B'] as const).map((t) => (
            <div key={t}>
              <div className={t === 'A' ? 'team-a' : 'team-b'}>{teams[t].name}</div>
              <div style={{ fontSize: 40, fontWeight: 700 }}>{state.totals[t]}</div>
              <Baits count={state.baits[t]} from={rules.baitPenaltyFrom} />
              <Progress value={state.totals[t]} target={rules.target} team={t} />
            </div>
          ))}
        </div>
        {state.hanging && (
          <p className="hint" style={{ textAlign: 'center', marginBottom: 0 }}>
            Висяк: {state.hanging.points} у «{teams[state.hanging.team].name}»
          </p>
        )}
      </div>

      {winner && (
        <>
          <div className="spacer" />
          <div className="section" style={{ padding: 16, textAlign: 'center' }}>
            <strong className="success">Победа: {teams[winner].name}</strong>
          </div>
        </>
      )}

      <h2>Сдачи · до {rules.target}</h2>
      <div className="section">
        {state.rows.length === 0 && <div className="row hint">Пока ни одной сдачи</div>}
        {state.rows.map((row) => (
          <button key={row.handId} className="row" onClick={() => go({ name: 'hand', matchId, handId: row.handId })}>
            <span className="hint" style={{ width: 24 }}>
              {row.index + 1}
            </span>
            {(['A', 'B'] as const).map((t) => (
              <span key={t} className="grow" style={{ textAlign: 'center' }}>
                <Cell row={row} team={t} />
                <div className="hint">{row.totals[t]}</div>
              </span>
            ))}
            <span className="hint" style={{ width: 40, textAlign: 'right' }}>
              {row.result.gameNumber}
            </span>
          </button>
        ))}
      </div>

      <div className="spacer" />
      {!match.finishedAt && (
        <button className="btn" onClick={() => go({ name: 'hand', matchId })}>
          Записать сдачу
        </button>
      )}
      {winner && !match.finishedAt && (
        <button className="btn secondary" onClick={() => finishMatch(matchId)}>
          Завершить партию
        </button>
      )}
    </div>
  );
}

type Row = ReturnType<typeof computeMatch>['rows'][number];

function Cell({ row, team }: { row: Row; team: TeamId }) {
  const { result, playing } = row;
  const isPlaying = playing === team;
  const penalty = result.penalties[team];
  const baited = result.outcome === 'bait' && isPlaying;
  const hung = result.outcome === 'hanging' && isPlaying;

  return (
    <span>
      {isPlaying && <span aria-label="играли">• </span>}
      {baited ? (
        <span className="danger">
          0 ({result.raw[team]}) Б{row.baitNo}
        </span>
      ) : hung ? (
        <span className="hint">вис. {result.hangingOut?.points}</span>
      ) : (
        result.scored[team]
      )}
      {penalty > 0 && <span className="danger"> −{penalty}</span>}
      {row.burned[team] && <span className="danger"> сгорел</span>}
    </span>
  );
}

function Baits({ count, from }: { count: number; from: number }) {
  const dots = Array.from({ length: Math.max(from, count) }, (_, i) => (i < count ? '●' : '○')).join('');
  return (
    <div className={count >= from ? 'danger' : 'hint'} aria-label={`Бэйтов: ${count}`}>
      {dots}
    </div>
  );
}

function Progress({ value, target, team }: { value: number; target: number; team: TeamId }) {
  const pct = Math.max(0, Math.min(100, (value / target) * 100));
  return (
    <div style={{ height: 4, background: 'var(--dn-separator)', borderRadius: 2, marginTop: 8 }}>
      <div
        style={{
          width: `${pct}%`,
          height: '100%',
          borderRadius: 2,
          background: team === 'A' ? 'var(--dn-team-a)' : 'var(--dn-team-b)',
        }}
      />
    </div>
  );
}
