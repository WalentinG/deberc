import { other } from '../domain/types';
import { tr } from '../i18n';
import { ActionBar } from '../components/ActionBar';
import { IconButton, LinkButton, PrimaryButton } from '../components/Button';
import { endSummary } from '../components/endSummary';
import { resolveLedgerView } from '../components/ledgerView';
import { MatchChart } from '../components/MatchChart';
import { Laurel } from '../components/Laurel';
import { SeriesTotals, useSeriesPrefs } from '../components/SeriesBits';
import { Screen, TopBar } from '../components/Screen';
import { SantaHat } from '../components/Decor';
import { TeamStatsCard } from '../components/TeamStatsCard';
import { useStore } from '../store';
import { matchRoundRobin, playerTransfers } from '../domain/roundRobin';
import { NextPairList, roundRobinChipText } from '../components/RoundRobinBits';
import { askCloseRoundRobin, askDeleteMatch, leaveDeleted, playNextRoundRobin } from '../actions';
import { canWrite, useMatchRole } from '../api';
import { debtText } from '../format';
import { shareEndImage } from '../share/shareImage';

/**
 * 07 · Конец партии: кубок и победитель, счёт, расчёт, серия, статистика пар (пометки — как в записке), ачивки,
 * график партии. Внизу — только «Реванш»; вверху — «Закрыть» и капсула «Поделиться» (картинка итогов) + «Записка».
 * Что показывать, решает endSummary — то же рисует картинка итогов (share/endImage.ts).
 */
export function EndScreen({ matchId }: { matchId: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  const matches = useStore((s) => s.matches);
  const go = useStore((s) => s.go);
  const back = useStore((s) => s.back);
  const startDraft = useStore((s) => s.startDraft);
  // Значки — по настройке записки; скрытые в записке пометки здесь всё равно показываем (это итоги).
  const markStyle = useStore((s) => resolveLedgerView(s.settings).markStyle);
  const seriesOn = useSeriesPrefs().enabled;
  // Зритель общей партии только смотрит: ни реванша, ни следующей пары круговой.
  const role = useMatchRole(match);
  const writable = canWrite(role);
  const owner = role === 'owner';

  if (!match) {
    return (
      <Screen>
        <TopBar title={tr("Партия окончена")} />
        <div className="muted center">{tr("Партия не найдена")}</div>
      </Screen>
    );
  }

  const sum = endSummary(match, matches, Date.now());
  const { winner } = sum;

  const rematch = () => {
    startDraft(match);
    go({ name: 'newMatch' });
  };

  // Партия круговой: вместо «Реванша» — выбор следующей пары (или продолжить идущую партию круговой).
  const rr = matchRoundRobin(matches, match);
  const rrOpen = rr !== null && rr.summary.closedAt === null;
  const rrOngoing = rr?.summary.ongoing ?? null;
  const footer = !writable ? undefined : !rr ? (
    <PrimaryButton onClick={rematch}>{tr('Реванш')}</PrimaryButton>
  ) : rrOpen && rrOngoing ? (
    <PrimaryButton onClick={() => go({ name: 'scoresheet', matchId: rrOngoing.id })}>
      {tr(`Продолжить партию ${rr.summary.matches.indexOf(rrOngoing) + 1}`)}
    </PrimaryButton>
  ) : !rrOpen ? (
    <PrimaryButton onClick={() => go({ name: 'roundRobin', id: rr.summary.id })}>{tr('Таблица круговой')}</PrimaryButton>
  ) : undefined;

  return (
    <Screen footer={footer}>
      {/*
        Вверху: слева «Закрыть» (туда, откуда пришли), справа — капсула со значками «Поделиться» и «Записка».
        Капсула — общий ActionBar: до трёх действий — без «⋯».
      */}
      <TopBar
        small
        title={tr("Партия окончена")}
        left={
          <span className="topbar__balance">
            <IconButton icon="close" label={tr("Закрыть")} accent onClick={back} />
          </span>
        }
        right={
          <ActionBar
            actions={[
              { icon: 'share', label: tr('Поделиться'), onClick: () => void shareEndImage(match, matches) },
              { icon: 'sheet', label: tr('Посмотреть записку'), onClick: () => go({ name: 'scoresheet', matchId }) },
              // Удалить может только владелец; после удаления — туда, откуда пришли (история, главная).
              ...(owner
                ? [{ icon: 'trash' as const, label: tr('Удалить партию'), danger: true, onClick: () => askDeleteMatch(match, () => leaveDeleted([match.id])) }]
                : []),
            ]}
          />
        }
      />

      <div className="hero">
        {winner ? (
          // Победитель — в лавровом венке: мелко «Победа», крупно имя. Целиком («Победа «Мы»») — для чтения с экрана.
          <div className="end-wreath" data-testid="end-wreath">
            <Laurel className="end-wreath__laurel" />
            <SantaHat className="decor-hat--wreath" />
            <span className="end-wreath__text">
              <span className="end-wreath__kicker" aria-hidden="true">
                {tr('Победа')}
              </span>
              <span className={`end-wreath__name end-wreath__name--${nameSize(match.teams[winner].name)}`} aria-hidden="true">
                «{match.teams[winner].name}»
              </span>
              {/* В венке — и очки победителей, зелёным. */}
              <span className="end-wreath__total" data-testid="end-wreath-total">
                {sum.totals[winner]}
              </span>
              <span className="sr-only">{sum.status}</span>
            </span>
          </div>
        ) : (
          <div className="hero__title">{sum.status}</div>
        )}
        {/* Под венком — проигравшие и их очки; без победителя — обычный счёт «A : B». */}
        {winner ? (
          <div className="end-loser" data-testid="end-loser">
            <span className="end-loser__total">{sum.totals[other(winner)]}</span>
            <span className="end-loser__name">{sum.names[other(winner)]}</span>
          </div>
        ) : (
        <div className="end-score">
          {(['A', 'B'] as const).map((t) => (
            <span key={t} className={winner === t ? 'end-score__team end-score__team--win' : 'end-score__team'} style={{ order: t === 'A' ? 0 : 2 }}>
              <span className="end-score__name">{sum.names[t]}</span>
              <span className="end-score__total">{sum.totals[t]}</span>
            </span>
          ))}
          <span className="end-score__colon" aria-hidden="true">
            :
          </span>
        </div>
        )}
        {sum.facts && <div className="muted">{sum.facts}</div>}
      </div>

      {sum.settlement && (
        <section className="card card--pad center" role="group" aria-label={tr('Расчёт')} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="label">{tr('Расчёт')}</span>
          {sum.settlement.settled ? <b className="settlement__main">{sum.settlement.main}</b> : <span>{sum.settlement.main}</span>}
          {sum.settlement.lines.map((line) => (
            <span key={line} className="muted small">
              {line}
            </span>
          ))}
        </section>
      )}

      {rr && (
        <section className="card card--pad center series-card" role="group" aria-label={tr('Круговая')}>
          <span className="label">{roundRobinChipText(rr.summary, rr.no)}</span>
          {playerTransfers(match).length > 0 && (
            <span className="small">{playerTransfers(match).map((d) => debtText(d, rr.summary.players)).join(' · ')}</span>
          )}
          {!rrOpen && <span className="muted small">{tr('Круговая закончена')}</span>}
          <LinkButton small onClick={() => go({ name: 'roundRobin', id: rr.summary.id })}>
            {tr('Таблица круговой ›')}
          </LinkButton>
        </section>
      )}

      {rr && rrOpen && !rrOngoing && writable && (
        <>
          <div className="label">{tr('Следующая партия')}</div>
          <NextPairList summary={rr.summary} onPick={(layout) => playNextRoundRobin(rr.summary, layout)} />
          <div className="center">
            <LinkButton small tone="muted" onClick={() => askCloseRoundRobin(rr.summary.id)}>
              {tr('Закончить круговую')}
            </LinkButton>
          </div>
        </>
      )}

      {sum.series && seriesOn && (
        <section className="card card--pad center series-card" role="group" aria-label={tr('Серия')}>
          <span className="label">{sum.series.label}</span>
          <b className="settlement__main">{sum.series.score}</b>
          <SeriesTotals series={sum.series.summary} />
          <LinkButton small onClick={() => go({ name: 'series', seriesId: sum.series!.summary.id })}>
            {tr('Все партии серии ›')}
          </LinkButton>
        </section>
      )}

      <div className="label">{tr('Статистика')}</div>
      <div className="team-stats">
        {sum.teams.map((team) => (
          <TeamStatsCard key={team.team} team={team} markStyle={markStyle} />
        ))}
      </div>

      {sum.chart && <div className="label">{tr('График партии')}</div>}
      {sum.chart && <MatchChart chart={sum.chart} names={sum.names} />}
    </Screen>
  );
}

/** Размер имени в венке: длинное — мельче, чтобы поместилось между ветками. */
function nameSize(name: string): 'l' | 'm' | 's' | 'xs' {
  const n = [...name].length;
  return n <= 5 ? 'l' : n <= 8 ? 'm' : n <= 11 ? 's' : 'xs';
}
