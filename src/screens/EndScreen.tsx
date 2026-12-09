import type { ReactNode } from 'react';
import { tr } from '../i18n';
import { AchievementBadges } from '../components/AchievementBadges';
import { IconButton, LinkButton, PrimaryButton, SecondaryButton } from '../components/Button';
import { SeriesTotals } from '../components/SeriesBits';
import { matchSeries } from '../domain/series';
import { Icon } from '../components/Icon';
import { Screen, TopBar } from '../components/Screen';
import { computeMatch } from '../domain/scoring';
import { settlement } from '../domain/stake';
import { matchStats, type TeamStats } from '../domain/stats';
import type { TeamId } from '../domain/types';
import { duration, handsCount, seriesScore, settlementText, stakeSummary } from '../format';
import { useStore } from '../store';
import { shareMatchImage } from '../share/shareImage';

/** Строка статистики: подпись и значение для каждой пары. */
interface StatRow {
  label: string;
  value: (stats: TeamStats) => ReactNode;
}

/** 07 · Конец партии: победитель, счёт, статистика, реванш. */
export function EndScreen({ matchId }: { matchId: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  const matches = useStore((s) => s.matches);
  const go = useStore((s) => s.go);
  const back = useStore((s) => s.back);
  const startDraft = useStore((s) => s.startDraft);

  if (!match) {
    return (
      <Screen>
        <TopBar title={tr("Партия окончена")} />
        <div className="muted center">{tr("Партия не найдена")}</div>
      </Screen>
    );
  }

  const state = computeMatch(match);
  const { teams } = match;
  const winner = state.winner;
  const players = winner ? teams[winner].players.filter(Boolean).join(' и ') : '';
  const facts = [
    players,
    handsCount(match.hands.length),
    match.finishedAt !== null ? duration(match.finishedAt - match.createdAt) : '',
  ].filter(Boolean);

  // Статистику считает домен (matchStats); экран только раскладывает её по строкам.
  // Победители — слева. Строки у обеих пар одни и те же, чтобы сравнивать по линии;
  // необязательные (сотни, лыжи, штрафы) видны, только если есть хотя бы у одной пары.
  const stats = matchStats(match, state);
  const order: TeamId[] = winner === 'B' ? ['B', 'A'] : ['A', 'B'];
  const any = (pick: (s: TeamStats) => number) => pick(stats.teams.A) > 0 || pick(stats.teams.B) > 0;
  const note = (text: string) => <span className="team-stats__note"> {text}</span>;
  const rows: StatRow[] = [
    {
      label: tr('Бэйты'),
      value: (s) => (
        <>
          {s.baits}
          {s.baitPenalties > 0 && note(`· ${tr(`штраф ×${s.baitPenalties}`)}`)}
        </>
      ),
    },
    { label: tr('Сыграли игр'), value: (s) => `${s.handsMade} ${tr('из')} ${s.handsPlayed}` },
    { label: tr('Терцы'), value: (s) => s.terzes },
    { label: tr('Полтины'), value: (s) => s.fifties },
    ...(match.rules.hundred || any((s) => s.hundreds) ? [{ label: tr('Сотни'), value: (s: TeamStats) => s.hundreds }] : []),
    { label: tr('Беллы'), value: (s) => s.bellas },
    { label: tr('За слово'), value: (s) => s.wordPoints },
    ...(any((s) => s.skis) ? [{ label: tr('Лыжи'), value: (s: TeamStats) => s.skis }] : []),
    ...(any((s) => s.penaltyPoints)
      ? [{ label: tr('Штрафы'), value: (s: TeamStats) => (s.penaltyPoints > 0 ? `−${s.penaltyPoints}` : 0) }]
      : []),
    {
      label: tr('Лучшая сдача'),
      value: (s) =>
        s.bestHand ? (
          <>
            {s.bestHand.points}
            {note(`№${s.bestHand.index + 1}`)}
          </>
        ) : (
          '—'
        ),
    },
  ];

  // Расчёт (если играли на интерес): кто кому сколько — считает домен.
  const stake = match.stake ?? null;
  const settled = settlement(match, state);
  const owed = settled && stake ? settlementText(settled, stake, teams) : null;

  // Серия (если партия в серии): счёт по партиям и общий расчёт — со сторон этой партии.
  const inSeries = matchSeries(matches, match, Date.now());

  const rematch = () => {
    startDraft(match);
    go({ name: 'newMatch' });
  };

  return (
    <Screen
      footer={
        <>
          <SecondaryButton onClick={() => go({ name: 'scoresheet', matchId })}>{tr("Посмотреть записку")}</SecondaryButton>
          <SecondaryButton plain onClick={() => void shareMatchImage(match)}>
            <span style={{ color: 'var(--dn-accent)', display: 'flex' }}>
              <Icon name="share" size={20} />
            </span>
            {tr("Поделиться")}
          </SecondaryButton>
          <PrimaryButton onClick={rematch}>{tr("Реванш")}</PrimaryButton>
        </>
      }
    >
      <TopBar
        title={tr("Партия окончена")}
        left={null}
        right={<IconButton icon="close" label={tr("Закрыть")} accent onClick={back} />}
      />

      <div className="hero">
        <span className="trophy">
          <Icon name="trophy" size={56} />
        </span>
        <div className="hero__title">{winner ? tr(`Победа «${teams[winner].name}»`) : tr('Партия завершена')}</div>
        <div className="muted">{facts.join(' · ')}</div>
      </div>

      <div className="card row-flex" style={{ justifyContent: 'space-around', padding: 16 }}>
        {(['A', 'B'] as const).map((t) => (
          <span key={t} className="center" style={{ order: t === 'A' ? 0 : 2 }}>
            <span className="label">{teams[t].name}</span>
            <div className={winner === t ? 'success' : undefined} style={{ fontSize: 48, fontWeight: 800, lineHeight: 1 }}>
              {state.totals[t]}
            </div>
          </span>
        ))}
        <span className="muted" style={{ fontSize: 24, order: 1 }}>
          :
        </span>
      </div>

      {stake && (
        <section className="card card--pad center" role="group" aria-label={tr('Расчёт')} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="label">{tr('Расчёт')}</span>
          {owed ? (
            <>
              <b className="settlement__main">{owed.main}</b>
              <span className="muted small">{owed.breakdown}</span>
              <span className="muted small">{owed.perPlayer}</span>
            </>
          ) : (
            <>
              <span>{tr('Победителя нет — рассчитываться не за что')}</span>
              <span className="muted small">{stakeSummary(stake)}</span>
            </>
          )}
        </section>
      )}

      {inSeries && (
        <section className="card card--pad center series-card" role="group" aria-label={tr('Серия')}>
          <span className="label">{tr(`Серия · партия ${inSeries.no}`)}</span>
          <b className="settlement__main">{seriesScore(inSeries.series)}</b>
          <SeriesTotals series={inSeries.series} />
          <LinkButton small onClick={() => go({ name: 'series', seriesId: inSeries.series.id })}>
            {tr('Все партии серии ›')}
          </LinkButton>
        </section>
      )}

      <div className="label">{tr('Статистика')}</div>
      <div className="team-stats">
        {order.map((t) => (
          <section key={t} className="card team-stats__team" role="group" aria-label={`${tr('Статистика')} — ${teams[t].name}`}>
            <div className={winner === t ? 'team-stats__name success' : 'team-stats__name'}>{teams[t].name}</div>
            <dl className="team-stats__rows">
              {rows.map((row) => (
                <div key={row.label} className="team-stats__row">
                  <dt>{row.label}</dt>
                  <dd>{row.value(stats.teams[t])}</dd>
                </div>
              ))}
            </dl>
            <AchievementBadges match={match} team={t} />
          </section>
        ))}
      </div>
    </Screen>
  );
}
