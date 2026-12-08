import { IconButton, LinkButton, PrimaryButton, SecondaryButton } from '../components/Button';
import { Badge } from '../components/Chip';
import { Screen } from '../components/Screen';
import { dealerOf } from '../domain/match';
import { computeMatch } from '../domain/scoring';
import type { Match } from '../domain/types';
import { presetName, shortDate } from '../format';
import { useStore } from '../store';

/** 01 · Главная: текущая партия, новая партия, недавние. */
export function HomeScreen() {
  const matches = useStore((s) => s.matches);
  const go = useStore((s) => s.go);
  const startDraft = useStore((s) => s.startDraft);

  const current = matches.find((m) => m.finishedAt === null);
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
  const dealer = teams[dealerOf(match.firstDealer, match.hands.length)].name;
  const baits = (['A', 'B'] as const)
    .filter((t) => state.baits[t] > 0)
    .map((t) => ` · у ${teams[t].name} Б${state.baits[t]}`)
    .join('');

  return (
    <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="row-flex between">
        <span className="label">Текущая партия</span>
        <span className="muted small">
          {presetName(rules)} · до {rules.target}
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
      <PrimaryButton onClick={() => go({ name: 'scoresheet', matchId: match.id })}>Продолжить</PrimaryButton>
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
