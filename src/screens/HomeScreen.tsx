import { useState } from 'react';
import { tr } from '../i18n';
import { ActionSheet, type SheetAction } from '../components/ActionSheet';
import { IconButton, LinkButton, PrimaryButton, SecondaryButton, SoftButton } from '../components/Button';
import { Badge } from '../components/Chip';
import { Screen } from '../components/Screen';
import { dealers } from '../domain/match';
import { computeMatch, pointsNeeded } from '../domain/scoring';
import { lastActivity, matchSeries } from '../domain/series';
import { SeriesLine } from '../components/SeriesBits';
import type { Match } from '../domain/types';
import { presetName, shortDate, storageNote } from '../format';
import { matchScreen, useStore } from '../store';
import { askDeleteMatch } from '../actions';

/** 01 · Главная: текущая партия, новая партия, незаконченные и недавние. */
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
  const firstLaunch = matches.length === 0;

  const newMatch = () => {
    startDraft();
    go({ name: 'newMatch' });
  };

  return (
    <Screen footer={<div className="muted small center">{storageNote(cloud)}</div>}>
      <div className="topbar">
        <span className="home-head">
          <span className="brand">{tr("Д")}</span>
          <span className="home-head__text">
            <b className="home-head__title">{tr("Деберц")}</b>
            <span className="home-head__sub">{tr("записка для пары на пару")}</span>
          </span>
        </span>
        <IconButton icon="menu" label={tr("Настройки")} onClick={() => go({ name: 'settings' })} />
      </div>

      {firstLaunch && (
        <p className="home-intro">
          {tr("Начните партию и записывайте сдачи — очки, бэйты и очередь сдавать приложение посчитает само.")}
        </p>
      )}

      {current && <CurrentMatchCard match={current} />}

      {otherUnfinished.length > 0 && (
        <>
          <span className="label">{tr("Ещё не закончены")}</span>
          <div className="card list">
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

      {firstLaunch && (
        <div className="center">
          <LinkButton small tone="muted" onClick={() => go({ name: 'helpHowTo' })}>
            {tr("Как вести записку")}
          </LinkButton>
        </div>
      )}

      {recent.length > 0 && (
        <>
          <div className="row-flex between home-section-head">
            <span className="label">{tr("Недавние партии")}</span>
            <LinkButton small onClick={() => go({ name: 'history' })}>
              {tr("Все")}
            </LinkButton>
          </div>
          <div className="card list home-recent">
            {recent.map((m) => (
              <MatchRow key={m.id} match={m} />
            ))}
          </div>
        </>
      )}
    </Screen>
  );
}

function CurrentMatchCard({ match }: { match: Match }) {
  const go = useStore((s) => s.go);
  const matches = useStore((s) => s.matches);
  const [menu, setMenu] = useState(false);
  const state = computeMatch(match);
  const { teams, rules } = match;
  const inSeries = matchSeries(matches, match, Date.now());
  const needed = pointsNeeded(state, rules.target);
  const dealer = teams[dealers(match.firstDealer, match.hands, match.rules).next].name;
  const baits = (['A', 'B'] as const)
    .filter((t) => state.baits[t] > 0)
    .map((t) => ` · у ${teams[t].name} Б${state.baits[t]}`)
    .join('');
  // Удаление — редкое действие: прячем в меню «⋯», как в записке.
  const actions: SheetAction[] = [{ label: tr('Удалить партию'), danger: true, onClick: () => askDeleteMatch(match) }];

  return (
    <div className="card home-current">
      {menu && <ActionSheet title={`${teams.A.name} — ${teams.B.name}`} actions={actions} onClose={() => setMenu(false)} />}
      <div className="home-current__head">
        <span className="label">{tr("Текущая партия")}</span>
        <span className="muted small home-current__rules">
          {presetName(rules)} {tr("· до ")}{rules.target}
        </span>
        <IconButton icon="more" label={tr("Действия с партией")} onClick={() => setMenu(true)} />
      </div>
      <div className="home-current__teams">
        {(['A', 'B'] as const).map((t) => (
          <div key={t} className="home-current__team">
            <div className="home-current__name">{teams[t].name}</div>
            <div className="big-score">{state.totals[t]}</div>
            {needed && (
              <div className="muted small">
                {tr("до победы ")}
                {needed[t]}
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="home-current__status">
        {state.winner
          ? tr(`Победа «${teams[state.winner].name}» — осталось завершить партию`)
          : tr(`Сдача ${match.hands.length + 1} · сдают ${dealer}${baits}`)}
      </div>
      {inSeries && <SeriesLine series={inSeries.series} no={inSeries.no} wording="home" />}
      <SoftButton onClick={() => go({ name: 'scoresheet', matchId: match.id })}>{tr("Продолжить")}</SoftButton>
    </div>
  );
}

/**
 * Партия строкой — одна раскладка и для незаконченных, и для недавних:
 * команды, под ними дата и состояние (какая сдача или кто победил), справа счёт. Нажатие открывает записку, а законченную партию — её итоги.
 */
export function MatchRow({ match, no }: { match: Match; no?: number }) {
  const go = useStore((s) => s.go);
  const state = computeMatch(match);
  const { teams } = match;
  const status =
    match.finishedAt === null
      ? tr(`сдача ${match.hands.length + 1}`)
      : state.winner === null
        ? tr("без победителя")
        : `${tr("победа ")}${teams[state.winner].name}`;
  return (
    <button className="list-row home-row" onClick={() => go(matchScreen(match))}>
      <span className="list-row__text">
        <span className="home-row__teams">
          {teams.A.name} — {teams.B.name}
        </span>
        <span className="list-row__hint">
          {no !== undefined && `${tr(`партия ${no}`)} · `}
          {shortDate(match.createdAt)} · {status}
        </span>
      </span>
      <b className="home-row__score">
        {state.totals.A} : {state.totals.B}
      </b>
    </button>
  );
}

/** Бэйдж итога партии: победа первой команды — акцентом, второй — нейтральным. */
export function WinnerBadge({ match, winner }: { match: Match; winner: 'A' | 'B' | null }) {
  if (match.finishedAt === null) return <Badge tone="warning">{tr("идёт")}</Badge>;
  if (winner === null) return <Badge>{tr("без победителя")}</Badge>;
  return <Badge tone={winner === 'A' ? 'accent' : undefined}>{tr("победа ")}{match.teams[winner].name}</Badge>;
}
