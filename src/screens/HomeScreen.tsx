import { tr } from '../i18n';
import { ActionBar, type BarAction } from '../components/ActionBar';
import { LinkButton, PrimaryButton } from '../components/Button';
import { Badge } from '../components/Chip';
import { Icon } from '../components/Icon';
import { MarkIcon } from '../components/marks/Mark';
import { BaitDots, ProgressBar } from '../components/ScoreHeader';
import { Screen } from '../components/Screen';
import { Garland } from '../components/Decor';
import { dealers } from '../domain/match';
import { computeMatch, pointsNeeded } from '../domain/scoring';
import { lastActivity, matchSeries, type SeriesSummary } from '../domain/series';
import { SeriesChip, useSeriesPrefs } from '../components/SeriesBits';
import type { Match } from '../domain/types';
import { matchScreen, useStore } from '../store';
import { askDeleteMatch, shareApp } from '../actions';
import { refreshData } from '../cloud';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import { PullIndicator } from '../components/PullIndicator';
import { matchRoundRobin, type RoundRobinSummary } from '../domain/roundRobin';
import { RoundRobinChip } from '../components/RoundRobinBits';
import { hasBackend, useAccount, useMatchRole, useParticipants } from '../api';
import { SharedAvatars } from '../components/ShareBits';
import { Avatar } from '../components/Avatar';

/** 01 · Главная: текущая партия, новая партия, незаконченные и недавние. */
export function HomeScreen() {
  const matches = useStore((s) => s.matches);
  const go = useStore((s) => s.go);
  const startDraft = useStore((s) => s.startDraft);
  // Потянули вниз в самом верху — перечитываем сохранённое и облако Telegram.
  const pull = usePullToRefresh(refreshData);
  const startRoundRobinDraft = useStore((s) => s.startRoundRobinDraft);

  // Текущая — последняя партия, с которой что-то делали, если она ещё идёт.
  // Если последней закончили другую — незаконченные остаются в списке «Ещё не закончены».
  const unfinished = matches.filter((m) => m.finishedAt === null);
  const latest = [...matches].sort((a, b) => lastActivity(b) - lastActivity(a))[0];
  const current = latest && latest.finishedAt === null ? latest : undefined;
  const otherUnfinished = unfinished.filter((m) => m !== current);
  const recent = matches.filter((m) => m.finishedAt !== null).slice(0, 3);
  const firstLaunch = matches.length === 0;
  // Серии выключены в настройках — ни чипа, ни пометок «серия · партия N».
  const seriesPrefs = useSeriesPrefs();
  const seriesOf = (m: Match) => (seriesPrefs.enabled ? matchSeries(matches, m, Date.now(), seriesPrefs.idleMs) : null);

  const rrOf = (m: Match) => matchRoundRobin(matches, m);
  const newRoundRobin = () => {
    startRoundRobinDraft();
    go({ name: 'newRoundRobin' });
  };
  const newMatch = () => {
    startDraft();
    go({ name: 'newMatch' });
  };

  return (
    <Screen footer={<PrimaryButton onClick={newMatch}>{tr("+ Новая партия")}</PrimaryButton>}>
      <PullIndicator {...pull} />
      <Garland />
      <div className="topbar">
        <span className="home-head">
          <HomeBadge />
          <span className="home-head__text">
            <b className="home-head__title">{tr("Клабор")}</b>
            <span className="home-head__sub">{tr("записка для пары на пару")}</span>
          </span>
        </span>
        <ActionBar
          actions={[
            { icon: 'roundRobin', label: tr('Круговая'), hint: tr('4 игрока, пары меняются'), onClick: newRoundRobin },
            { icon: 'share', label: tr('Поделиться приложением'), hint: tr('ссылка в чат — откроется сразу в Telegram'), onClick: () => void shareApp() },
            { icon: 'settings', label: tr('Настройки'), onClick: () => go({ name: 'settings' }) },
          ]}
        />
      </div>

      {firstLaunch && (
        <p className="home-intro">
          {tr("Начните партию и записывайте сдачи — очки, бэйты и очередь сдавать приложение посчитает само.")}
        </p>
      )}

      {current && <CurrentMatchCard match={current} inSeries={seriesOf(current)} inRoundRobin={rrOf(current)} />}

      {otherUnfinished.length > 0 && (
        <>
          <span className="label">{tr("Ещё не закончены")}</span>
          <div className="card list">
            {otherUnfinished.map((m) => (
              <MatchRow key={m.id} match={m} seriesNo={seriesOf(m)?.no} roundRobinNo={rrOf(m)?.no} />
            ))}
          </div>
        </>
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
              <MatchRow key={m.id} match={m} seriesNo={seriesOf(m)?.no} roundRobinNo={rrOf(m)?.no} />
            ))}
          </div>
        </>
      )}
    </Screen>
  );
}

/**
 * Слева в шапке главной: вошли на сервер — аватарка (нажатие — «Профиль») на месте значка приложения,
 * иначе — значок приложения (белла: король и дама козырей). Шапка не меняет размеров.
 */
function HomeBadge() {
  const { profile, connection } = useAccount();
  const go = useStore((s) => s.go);
  if (hasBackend() && profile) {
    return (
      <button className="home-avatar" aria-label={tr('Профиль')} onClick={() => go({ name: 'profile' })}>
        <Avatar profile={profile} size={40} status={connection} />
      </button>
    );
  }
  return (
    <span className="brand" aria-hidden="true">
      <MarkIcon kind="bella" style="fill" size={24} />
    </span>
  );
}

function CurrentMatchCard({
  match,
  inSeries,
  inRoundRobin,
}: {
  match: Match;
  inSeries: { series: SeriesSummary; no: number } | null;
  inRoundRobin: { summary: RoundRobinSummary; no: number } | null;
}) {
  const go = useStore((s) => s.go);
  const state = computeMatch(match);
  const { teams, rules } = match;
  const needed = pointsNeeded(state, rules.target);
  const dealer = teams[dealers(match.firstDealer, match.hands, match.rules).next].name;
  // Одно действие — один значок (корзина), без меню «⋯». Подтверждение спросит askDeleteMatch.
  // Чужую общую партию удалить нельзя — корзины нет.
  const owner = useMatchRole(match) === 'owner';
  const actions: BarAction[] = owner ? [{ icon: 'trash', label: tr('Удалить партию'), danger: true, onClick: () => askDeleteMatch(match) }] : [];
  const others = useParticipants(match.id);

  const leader = state.totals.A === state.totals.B ? null : state.totals.A > state.totals.B ? 'A' : 'B';

  return (
    <div className="card home-current">
      <div className="home-current__head">
        <span className="home-current__live">
          <span className="live-dot" aria-hidden="true" />
          {state.winner
            ? tr(`Победа «${teams[state.winner].name}» — осталось завершить партию`)
            : `${tr('Идёт')} · ${tr(`сдача ${match.hands.length + 1} · сдают ${dealer}`)}`}
        </span>
        {others.length > 0 && <SharedAvatars matchId={match.id} />}
        <ActionBar actions={actions} title={`${teams.A.name} — ${teams.B.name}`} />
      </div>
      {/* Вся карточка открывает записку — отдельной «Продолжить» нет. */}
      <button className="home-current__open" aria-label={tr('Продолжить')} onClick={() => go({ name: 'scoresheet', matchId: match.id })}>
      <div className="home-current__teams">
          {(['A', 'B'] as const).map((t) => (
            <div key={t} className={leader !== null && leader !== t ? 'home-current__team home-current__team--trail' : 'home-current__team'}>
              <div className="row-flex between">
                <span className="home-current__name">{teams[t].name}</span>
                <BaitDots count={state.baits[t]} penaltyFrom={rules.baitPenaltyFrom} />
              </div>
              <div className="big-score">{state.totals[t]}</div>
              <ProgressBar value={state.totals[t]} target={rules.target} lead={leader === null || leader === t} />
              {needed && (
                <div className="muted small">
                  {tr('ещё')} {needed[t]}
                </div>
              )}
            </div>
          ))}
        </div>
        <span className="home-current__chevron" aria-hidden="true">
          <Icon name="chevron" size={20} />
        </span>
      </button>
      {inSeries && <SeriesChip series={inSeries.series} no={inSeries.no} />}
      {inRoundRobin && <RoundRobinChip summary={inRoundRobin.summary} no={inRoundRobin.no} />}
    </div>
  );
}

/**
 * Партия строкой — мини-таблица: две строки «пара — счёт». У победителя — кубок и жирный шрифт, проигравшие — серым.
 * Внизу мелко — только пометки (серия, круговая) и «идёт · сдача N» у незаконченной. Нажатие открывает записку,
 * а законченную партию — её итоги.
 */
export function MatchRow({
  match,
  seriesNo,
  roundRobinNo,
}: {
  match: Match;
  /** Номер партии в серии — пометка «серия · партия 2». */
  seriesNo?: number;
  /** Номер партии в круговой — пометка «круговая · партия 2». */
  roundRobinNo?: number;
}) {
  const go = useStore((s) => s.go);
  const state = computeMatch(match);
  const { teams } = match;
  const finished = match.finishedAt !== null;
  const winner = finished ? state.winner : null;
  const marks = [
    seriesNo !== undefined ? tr(`серия · партия ${seriesNo}`) : null,
    roundRobinNo !== undefined ? tr(`круговая · партия ${roundRobinNo}`) : null,
  ].filter((m): m is string => m !== null);
  const status = !finished ? tr(`идёт · сдача ${match.hands.length + 1}`) : winner === null ? tr('без победителя') : null;
  const shared = useParticipants(match.id).length > 0;
  return (
    <button className="home-row" aria-label={`${teams.A.name} — ${teams.B.name} ${state.totals.A} : ${state.totals.B}`} onClick={() => go(matchScreen(match))}>
      {(['A', 'B'] as const).map((t) => (
        <span key={t} className={winner === t ? 'home-row__line home-row__line--win' : winner ? 'home-row__line home-row__line--lose' : 'home-row__line'}>
          <span className="home-row__name">{teams[t].name}</span>
          {/* Кубок — справа, у счёта: имена стоят ровно, не сдвигаются. */}
          <span className="home-row__pts">
            {winner === t && (
              <span className="home-row__cup" aria-label={tr('победа')} role="img">
                <Icon name="trophy" size={14} />
              </span>
            )}
            {state.totals[t]}
          </span>
        </span>
      ))}
      {(marks.length > 0 || status || shared) && (
        <span className="home-row__meta">
          {shared && <SharedAvatars matchId={match.id} />}
          {marks.map((m) => (
            <span key={m} className="series-mark">
              {m}
            </span>
          ))}
          {status && <span className="home-row__status">{status}</span>}
        </span>
      )}
    </button>
  );
}

/** Бэйдж итога партии: победа первой команды — акцентом, второй — нейтральным. */
export function WinnerBadge({ match, winner }: { match: Match; winner: 'A' | 'B' | null }) {
  if (match.finishedAt === null) return <Badge tone="warning">{tr("идёт")}</Badge>;
  if (winner === null) return <Badge>{tr("без победителя")}</Badge>;
  return <Badge tone={winner === 'A' ? 'accent' : undefined}>{tr("победа ")}{match.teams[winner].name}</Badge>;
}
