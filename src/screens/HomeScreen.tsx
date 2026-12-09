import { IconButton, LinkButton, PrimaryButton, SecondaryButton, SoftButton } from '../components/Button';
import { Badge } from '../components/Chip';
import { Screen } from '../components/Screen';
import { dealers } from '../domain/match';
import { computeMatch } from '../domain/scoring';
import type { Match } from '../domain/types';
import { presetName, shortDate } from '../format';
import { useStore } from '../store';
import { askDeleteMatch } from '../actions';

/** 01 · Главная: текущая партия, новая партия, недавние. */
export function HomeScreen() {
  const matches = useStore((s) => s.matches);
  const go = useStore((s) => s.go);
  const startDraft = useStore((s) => s.startDraft);

  // Все незаконченные партии: самая свежая — большой карточкой, остальные — списком.
  const unfinished = matches.filter((m) => m.finishedAt === null);
  const current = unfinished[0];
  const otherUnfinished = unfinished.slice(1);
  const recent = matches.filter((m) => m.finishedAt !== null).slice(0, 3);

  const newMatch = () => {
    startDraft();
    go({ name: 'newMatch' });
  };

  return (
    <Screen footer={<div className="muted small center">Партии сохраняются на этом устройстве</div>}>
      <div className="topbar">
        <span className="row-flex" style={{ gap: 10 }}>
          <span className="brand">Д</span>
          <span>
            <b style={{ fontSize: 18 }}>Деберц</b>
            <span className="muted small" style={{ display: 'block' }}>
              записка для пары на пару
            </span>
          </span>
        </span>
        <IconButton icon="menu" label="Настройки" onClick={() => go({ name: 'settings' })} />
      </div>

      {current && <CurrentMatchCard match={current} />}

      {otherUnfinished.length > 0 && (
        <>
          <span className="label">Ещё не закончены</span>
          <div className="card">
            {otherUnfinished.map((m) => (
              <MatchRow key={m.id} match={m} />
            ))}
          </div>
        </>
      )}

      {current ? (
        <SecondaryButton onClick={newMatch}>+ Новая партия</SecondaryButton>
      ) : (
        <PrimaryButton onClick={newMatch}>+ Новая партия</PrimaryButton>
      )}

      <div className="row-flex between" style={{ marginTop: 8 }}>
        <span className="label">Недавние партии</span>
        <LinkButton small onClick={() => go({ name: 'history' })}>
          Все
        </LinkButton>
      </div>
      <div className="card list">
        {recent.length === 0 && (
          <div className="list-row muted">Сыгранных партий пока нет</div>
        )}
        {recent.map((m) => (
          <RecentRow key={m.id} match={m} />
        ))}
      </div>
    </Screen>
  );
}

function CurrentMatchCard({ match }: { match: Match }) {
  const go = useStore((s) => s.go);
  const state = computeMatch(match);
  const { teams, rules } = match;
  const dealer = teams[dealers(match.firstDealer, match.hands, match.rules).next].name;
  const baits = (['A', 'B'] as const)
    .filter((t) => state.baits[t] > 0)
    .map((t) => ` · у ${teams[t].name} Б${state.baits[t]}`)
    .join('');

  return (
    <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="row-flex between">
        <span className="label">Текущая партия</span>
        <span className="row-flex" style={{ gap: 0 }}>
          <span className="muted small">
            {presetName(rules)} · до {rules.target}
          </span>
          <IconButton icon="close" muted label="Удалить партию" onClick={() => askDeleteMatch(match)} />
        </span>
      </div>
      <div className="row-flex between">
        <span>
          <span className="muted" style={{ fontSize: 13 }}>
            {teams.A.name}
          </span>
          <div className="big-score">{state.totals.A}</div>
        </span>
        <span className="muted" style={{ fontSize: 20 }}>
          :
        </span>
        <span style={{ textAlign: 'right' }}>
          <span className="muted" style={{ fontSize: 13 }}>
            {teams.B.name}
          </span>
          <div className="big-score">{state.totals.B}</div>
        </span>
      </div>
      <div className="muted" style={{ fontSize: 13 }}>
        {state.winner
          ? `Победа «${teams[state.winner].name}» — осталось завершить партию`
          : `Сдача ${match.hands.length + 1} · сдают ${dealer}${baits}`}
      </div>
      <SoftButton onClick={() => go({ name: 'scoresheet', matchId: match.id })}>Продолжить</SoftButton>
    </div>
  );
}

/** Незаконченная партия в списке: открыть или удалить. */
function MatchRow({ match }: { match: Match }) {
  const go = useStore((s) => s.go);
  const state = computeMatch(match);
  return (
    <div className="match-row">
      <button className="match-row__main" onClick={() => go({ name: 'scoresheet', matchId: match.id })}>
        <span className="muted" style={{ width: 60, fontSize: 13 }}>
          {shortDate(match.createdAt)}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <b style={{ fontSize: 16 }}>
            {state.totals.A} : {state.totals.B}
          </b>
          <span className="muted small" style={{ display: 'block' }}>
            {match.teams.A.name} — {match.teams.B.name} · сдача {match.hands.length + 1}
          </span>
        </span>
      </button>
      <IconButton icon="close" muted label="Удалить партию" onClick={() => askDeleteMatch(match)} />
    </div>
  );
}

function RecentRow({ match }: { match: Match }) {
  const go = useStore((s) => s.go);
  const state = computeMatch(match);
  return (
    <button className="list-row" onClick={() => go({ name: 'scoresheet', matchId: match.id })}>
      <span className="muted" style={{ width: 60, fontSize: 13 }}>
        {shortDate(match.createdAt)}
      </span>
      <b style={{ flex: 1, fontSize: 16 }}>
        {state.totals.A} : {state.totals.B}
      </b>
      <WinnerBadge match={match} winner={state.winner} />
    </button>
  );
}

/** Бэйдж итога партии: победа первой команды — акцентом, второй — нейтральным. */
export function WinnerBadge({ match, winner }: { match: Match; winner: 'A' | 'B' | null }) {
  if (match.finishedAt === null) return <Badge tone="warning">идёт</Badge>;
  if (winner === null) return <Badge>без победителя</Badge>;
  return <Badge tone={winner === 'A' ? 'accent' : undefined}>победа {match.teams[winner].name}</Badge>;
}
