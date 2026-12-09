import { tr } from '../i18n';
import { IconButton, LinkButton, PrimaryButton, SecondaryButton, SoftButton } from '../components/Button';
import { Badge } from '../components/Chip';
import { Screen } from '../components/Screen';
import { dealers } from '../domain/match';
import { computeMatch } from '../domain/scoring';
import type { Match } from '../domain/types';
import { presetName, shortDate, storageNote } from '../format';
import { useStore } from '../store';
import { askDeleteMatch } from '../actions';

/** 01 · Главная: текущая партия, новая партия, недавние. */
export function HomeScreen() {
  const matches = useStore((s) => s.matches);
  const cloud = useStore((s) => s.cloud);
  const go = useStore((s) => s.go);
  const startDraft = useStore((s) => s.startDraft);

  // Текущая — последняя партия, с которой что-то делали, если она ещё идёт.
  // Если последней закончили другую — незаконченные остаются в списке «Ещё не закончены».
  const unfinished = matches.filter((m) => m.finishedAt === null);
  const latest = [...matches].sort((a, b) => lastActivity(b) - lastActivity(a))[0];
  const current = latest && latest.finishedAt === null ? latest : undefined;
  const otherUnfinished = unfinished.filter((m) => m !== current);
  const recent = matches.filter((m) => m.finishedAt !== null).slice(0, 3);

  const newMatch = () => {
    startDraft();
    go({ name: 'newMatch' });
  };

  return (
    <Screen footer={<div className="muted small center">{storageNote(cloud)}</div>}>
      <div className="topbar">
        <span className="row-flex" style={{ gap: 10 }}>
          <span className="brand">{tr("Д")}</span>
          <span>
            <b style={{ fontSize: 18 }}>{tr("Деберц")}</b>
            <span className="muted small" style={{ display: 'block' }}>
              {tr("записка для пары на пару")}
            </span>
          </span>
        </span>
        <IconButton icon="menu" label={tr("Настройки")} onClick={() => go({ name: 'settings' })} />
      </div>

      {current && <CurrentMatchCard match={current} />}

      {otherUnfinished.length > 0 && (
        <>
          <span className="label">{tr("Ещё не закончены")}</span>
          <div className="card">
            {otherUnfinished.map((m) => (
              <MatchRow key={m.id} match={m} />
            ))}
          </div>
        </>
      )}

      {current ? (
        <SecondaryButton onClick={newMatch}>{tr("+ Новая партия")}</SecondaryButton>
      ) : (
        <PrimaryButton onClick={newMatch}>{tr("+ Новая партия")}</PrimaryButton>
      )}

      <div className="row-flex between" style={{ marginTop: 8 }}>
        <span className="label">{tr("Недавние партии")}</span>
        <LinkButton small onClick={() => go({ name: 'history' })}>
          {tr("Все")}
        </LinkButton>
      </div>
      <div className="card list">
        {recent.length === 0 && (
          <div className="list-row muted">{tr("Сыгранных партий пока нет")}</div>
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
        <span className="label">{tr("Текущая партия")}</span>
        <span className="row-flex" style={{ gap: 0 }}>
          <span className="muted small">
            {presetName(rules)} {tr("· до ")}{rules.target}
          </span>
          <IconButton icon="close" muted label={tr("Удалить партию")} onClick={() => askDeleteMatch(match)} />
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
          ? tr(`Победа «${teams[state.winner].name}» — осталось завершить партию`)
          : tr(`Сдача ${match.hands.length + 1} · сдают ${dealer}${baits}`)}
      </div>
      <SoftButton onClick={() => go({ name: 'scoresheet', matchId: match.id })}>{tr("Продолжить")}</SoftButton>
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
            {match.teams.A.name} — {match.teams.B.name} {tr("· сдача ")}{match.hands.length + 1}
          </span>
        </span>
      </button>
      <IconButton icon="close" muted label={tr("Удалить партию")} onClick={() => askDeleteMatch(match)} />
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
  if (match.finishedAt === null) return <Badge tone="warning">{tr("идёт")}</Badge>;
  if (winner === null) return <Badge>{tr("без победителя")}</Badge>;
  return <Badge tone={winner === 'A' ? 'accent' : undefined}>{tr("победа ")}{match.teams[winner].name}</Badge>;
}

/** Когда с партией последний раз что-то делали: создали, записали сдачу, завершили. */
function lastActivity(m: Match): number {
  return Math.max(m.createdAt, m.finishedAt ?? 0, ...m.hands.map((h) => h.createdAt));
}
