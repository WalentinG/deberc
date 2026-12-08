import { computeMatch } from '../domain/scoring';
import { useStore } from '../store';

export function HomeScreen() {
  const matches = useStore((s) => s.matches);
  const go = useStore((s) => s.go);
  const current = matches.find((m) => m.finishedAt === null);
  const recent = matches.filter((m) => m !== current).slice(0, 10);

  return (
    <div>
      <h1>Deberts Notes</h1>

      {current && (
        <>
          <h2>Текущая партия</h2>
          <div className="section">
            <MatchRow matchId={current.id} />
          </div>
          <div className="spacer" />
          <button className="btn" onClick={() => go({ name: 'scoresheet', matchId: current.id })}>
            Продолжить
          </button>
        </>
      )}

      <div className="spacer" />
      <button className={current ? 'btn secondary' : 'btn'} onClick={() => go({ name: 'newMatch' })}>
        Новая партия
      </button>

      {recent.length > 0 && (
        <>
          <h2>Недавние партии</h2>
          <div className="section">
            {recent.map((m) => (
              <MatchRow key={m.id} matchId={m.id} />
            ))}
          </div>
        </>
      )}

      <div className="spacer" />
      <button className="btn secondary" onClick={() => go({ name: 'settings' })}>
        Настройки
      </button>
    </div>
  );
}

function MatchRow({ matchId }: { matchId: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  const go = useStore((s) => s.go);
  if (!match) return null;
  const state = computeMatch(match);
  const date = new Date(match.createdAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });

  return (
    <button className="row" onClick={() => go({ name: 'scoresheet', matchId })}>
      <span className="grow">
        <span className="team-a">{match.teams.A.name}</span> — <span className="team-b">{match.teams.B.name}</span>
        <div className="hint">
          {date} · до {match.rules.target} · сдач: {match.hands.length}
        </div>
      </span>
      <strong>
        {state.totals.A} : {state.totals.B}
      </strong>
    </button>
  );
}
