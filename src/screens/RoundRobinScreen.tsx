import { tr } from '../i18n';
import { useState } from 'react';
import { ActionBar, type BarAction } from '../components/ActionBar';
import { ActionSheet } from '../components/ActionSheet';
import { PrimaryButton } from '../components/Button';
import { Badge } from '../components/Chip';
import { Icon } from '../components/Icon';
import { DebtsList, pairOptions, RoundRobinTerms, StandingsTable } from '../components/RoundRobinBits';
import { Screen, TopBar } from '../components/Screen';
import { roundRobinSummary, type RoundRobinMatchRow, type RoundRobinSummary } from '../domain/roundRobin';
import { matchesCount, seriesWhen } from '../format';
import { matchScreen, useStore } from '../store';
import { askCloseRoundRobin, askDeleteGroup, playNextRoundRobin } from '../actions';
import { haptic } from '../telegram';
import { shareRoundRobinImage } from '../share/shareImage';
import { canWrite, hasBackend, useGroupRole } from '../api';
import { shareAction } from '../components/ShareBits';

/**
 * Круговая: шапка (игроки, когда, идёт/закончена), таблица игроков, «кто кому», условия, партии строками.
 * Вверху — «Поделиться» (картинка) и «Закончить» / «Возобновить». Внизу — «Сыграть следующую» (выбор пары),
 * «Продолжить партию N» или, у законченной, «Сыграть ещё такую же». Всё считает roundRobinSummary.
 */
export function RoundRobinScreen({ id }: { id: string }) {
  const matches = useStore((s) => s.matches);
  const go = useStore((s) => s.go);
  const reopen = useStore((s) => s.reopenRoundRobin);
  const startRoundRobinDraft = useStore((s) => s.startRoundRobinDraft);
  const [choosing, setChoosing] = useState(false);
  const summary = roundRobinSummary(matches, id);
  // Зритель круговой только смотрит: без «Закончить», «Сыграть следующую».
  const role = useGroupRole(id, summary?.matches ?? []);
  const writable = canWrite(role);

  if (!summary) {
    return (
      <Screen>
        <TopBar title={tr('Круговая')} />
        <div className="muted center">{tr('Круговая не найдена')}</div>
      </Screen>
    );
  }

  const closed = summary.closedAt !== null;
  const actions: BarAction[] = [
    { icon: 'share', label: tr('Поделиться'), hint: tr('таблица и расчёт картинкой'), onClick: () => void shareRoundRobinImage(summary) },
    ...(hasBackend() ? [shareAction('roundRobin', summary.id, go)] : []),
  ];
  if (writable) actions.push(
    closed
      ? {
          icon: 'reopen',
          label: tr('Возобновить круговую'),
          hint: tr('можно играть дальше'),
          onClick: () => {
            reopen(summary.id);
            haptic.success();
          },
        }
      : { icon: 'flag', label: tr('Закончить круговую'), hint: tr('таблица и расчёт останутся'), onClick: () => askCloseRoundRobin(summary.id) },
  );
  // Удалить круговую целиком (все её партии) — только владелец.
  if (role === 'owner') actions.push({
    icon: 'trash',
    label: tr('Удалить круговую'),
    hint: tr('все партии круговой'),
    danger: true,
    onClick: () => askDeleteGroup('roundRobin', summary.id, summary.players.join(', '), summary.matches),
  });

  const again = () => {
    startRoundRobinDraft(summary);
    go({ name: 'newRoundRobin' });
  };
  const ongoing = summary.ongoing;
  const ongoingNo = ongoing ? summary.matches.indexOf(ongoing) + 1 : 0;
  const footer = !writable ? (
    ongoing ? <PrimaryButton onClick={() => go({ name: 'scoresheet', matchId: ongoing.id })}>{tr(`Смотреть партию ${ongoingNo}`)}</PrimaryButton> : null
  ) : closed ? (
    <PrimaryButton onClick={again}>{tr('Сыграть ещё такую же')}</PrimaryButton>
  ) : ongoing ? (
    <PrimaryButton onClick={() => go({ name: 'scoresheet', matchId: ongoing.id })}>{tr(`Продолжить партию ${ongoingNo}`)}</PrimaryButton>
  ) : (
    <PrimaryButton onClick={() => setChoosing(true)}>{tr('Сыграть следующую')}</PrimaryButton>
  );

  return (
    <Screen footer={footer}>
      <TopBar
        small
        title={tr('Круговая')}
        subtitle={`${matchesCount(summary.matches.length)} · ${closed ? tr('закончена') : tr('идёт')}`}
        right={<ActionBar actions={actions} title={summary.players.join(', ')} />}
      />

      <RoundRobinHero summary={summary} closed={closed} />

      <StandingsTable summary={summary} />

      {summary.stake && (
        <section className="card card--pad series-card" role="group" aria-label={tr('Кто кому')}>
          <span className="label">{tr('Кто кому')}</span>
          <DebtsList summary={summary} />
        </section>
      )}

      <span className="label">{tr(`Партии · ${summary.matches.length}`)}</span>
      <div className="card list series-matches">
        {summary.rows.map((row) => (
          <RoundRobinMatchLine key={row.match.id} row={row} />
        ))}
      </div>

      <RoundRobinTerms summary={summary} />

      {choosing && (
        <ActionSheet
          title={tr('Следующая пара')}
          onClose={() => setChoosing(false)}
          actions={pairOptions(summary).map((o) => ({
            label: o.title,
            hint: o.suggested ? `${tr('предлагаем')} · ${o.hint}` : o.hint,
            checked: o.suggested,
            onClick: () => playNextRoundRobin(summary, o.layout),
          }))}
        />
      )}
    </Screen>
  );
}

/** Шапка: игроки, когда играли, идёт/закончена, лидер. */
function RoundRobinHero({ summary, closed }: { summary: RoundRobinSummary; closed: boolean }) {
  const leader = summary.leader !== null ? summary.players[summary.leader] : null;
  const note = leader
    ? closed
      ? tr(`Круговую выиграл ${leader}`)
      : tr(`Ведёт ${leader}`)
    : summary.standings.some((r) => r.played > 0)
      ? tr('Первое место делят')
      : tr('Сыграйте первую партию');
  return (
    <section className="card series-hero" aria-label={tr('Круговая')}>
      <div className="series-hero__head">
        <span className="series-hero__when">{seriesWhen(summary.createdAt)}</span>
        {closed ? <Badge>{tr('закончена')}</Badge> : <Badge tone="warning">{tr('идёт')}</Badge>}
      </div>
      <div className="rr-hero__players">{summary.players.join(' · ')}</div>
      <div className={leader ? 'series-hero__note success' : 'series-hero__note'}>{note}</div>
    </section>
  );
}

/** Партия строкой: номер, кто с кем против кого, счёт, победитель. Нажатие — итоги или записка. */
function RoundRobinMatchLine({ row }: { row: RoundRobinMatchRow }) {
  const go = useStore((s) => s.go);
  const { match, no, names, totals, winner } = row;
  const going = match.finishedAt === null;
  const result = going ? tr('идёт') : winner === null ? tr('без победителя') : `${tr('победа ')}${names[winner]}`;
  return (
    <button
      className="list-row series-match rr-match"
      onClick={() => go(matchScreen(match))}
      aria-label={`${tr(`Партия ${no}`)}: ${names.A} ${totals.A} : ${totals.B} ${names.B}, ${result}`}
    >
      <span className="series-match__no" aria-hidden="true">
        {no}
      </span>
      <span className="rr-match__text">
        <span className="rr-match__pairs">
          <span className={winner === 'B' ? 'series-match__lost' : winner === 'A' ? 'success' : undefined}>{names.A}</span>
          <span className="series-match__colon"> — </span>
          <span className={winner === 'A' ? 'series-match__lost' : winner === 'B' ? 'success' : undefined}>{names.B}</span>
        </span>
        <span className="muted small">
          {totals.A} : {totals.B}
          {going ? ` · ${tr('идёт')}` : winner === null ? ` · ${tr('без победителя')}` : ''}
        </span>
      </span>
      <span className="list-row__chevron">
        <Icon name="chevron" size={18} />
      </span>
    </button>
  );
}
