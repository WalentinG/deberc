import { tr } from '../i18n';
import { ActionBar } from '../components/ActionBar';
import { IconButton, LinkButton, PrimaryButton } from '../components/Button';
import { endSummary } from '../components/endSummary';
import { resolveLedgerView } from '../components/ledgerView';
import { MatchChart } from '../components/MatchChart';
import { TROPHY_SVG } from '../components/trophy';
import { SeriesTotals, useSeriesPrefs } from '../components/SeriesBits';
import { Screen, TopBar } from '../components/Screen';
import { TeamStatsCard } from '../components/TeamStatsCard';
import { useStore } from '../store';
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

  return (
    <Screen footer={<PrimaryButton onClick={rematch}>{tr("Реванш")}</PrimaryButton>}>
      {/*
        Вверху: слева «Закрыть» (туда, откуда пришли), справа — капсула со значками «Поделиться» и «Записка».
        Капсула — общий ActionBar: действий меньше трёх — без «⋯».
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
            ]}
          />
        }
      />

      <div className="hero">
        {winner && (
          <span className="end-trophy" role="img" aria-label={tr('Кубок')}>
            <svg
              width={34}
              height={34}
              viewBox="0 0 24 24"
              aria-hidden="true"
              // Кубок — статичная строка из components/trophy.ts.
              dangerouslySetInnerHTML={{ __html: TROPHY_SVG }}
            />
          </span>
        )}
        <div className="hero__title">{sum.status}</div>
        {sum.facts && <div className="muted">{sum.facts}</div>}
      </div>

      <div className="card end-score">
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
