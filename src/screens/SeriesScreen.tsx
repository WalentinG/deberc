import { useState } from 'react';
import { tr } from '../i18n';
import { ActionSheet, type SheetAction } from '../components/ActionSheet';
import { IconButton, SecondaryButton } from '../components/Button';
import { Icon } from '../components/Icon';
import { Screen, TopBar } from '../components/Screen';
import { SeriesTotals } from '../components/SeriesBits';
import { seriesSummary } from '../domain/series';
import { matchesCount } from '../format';
import { useStore } from '../store';
import { askCloseSeries } from '../actions';
import { shareSeriesImage } from '../share/shareImage';
import { MatchRow } from './HomeScreen';

/** 09 · Серия: счёт по партиям, общий расчёт и партии серии. Всё считает домен (seriesSummary) из партий. */
export function SeriesScreen({ seriesId }: { seriesId: string }) {
  const matches = useStore((s) => s.matches);
  const [menu, setMenu] = useState(false);
  const series = seriesSummary(matches, seriesId, Date.now());

  if (!series) {
    return (
      <Screen>
        <TopBar title={tr('Серия')} />
        <div className="muted center">{tr('Серия не найдена')}</div>
      </Screen>
    );
  }

  const closed = series.closedAt !== null;
  const lead = series.wins[0] === series.wins[1] ? null : series.wins[0] > series.wins[1] ? 0 : 1;
  const actions: SheetAction[] = [
    {
      label: tr('Закончить серию'),
      hint: closed ? tr('серия уже закончена') : tr('следующая партия начнёт новую'),
      disabled: closed,
      onClick: () => askCloseSeries(series.id),
    },
  ];

  return (
    <Screen
      footer={
        <SecondaryButton plain onClick={() => void shareSeriesImage(series)}>
          <span style={{ color: 'var(--dn-accent)', display: 'flex' }}>
            <Icon name="share" size={20} />
          </span>
          {tr('Поделиться')}
        </SecondaryButton>
      }
    >
      <TopBar
        small
        title={tr('Серия')}
        subtitle={`${matchesCount(series.matches.length)} · ${closed ? tr('закончена') : tr('идёт')}`}
        right={<IconButton icon="more" label={tr('Ещё: закончить серию')} onClick={() => setMenu(true)} />}
      />
      {menu && <ActionSheet actions={actions} onClose={() => setMenu(false)} />}

      <section className="card row-flex" role="group" aria-label={tr('Счёт по партиям')} style={{ justifyContent: 'space-around', padding: 16 }}>
        {([0, 1] as const).map((p) => (
          <span key={p} className="center" style={{ order: p === 0 ? 0 : 2, minWidth: 0 }}>
            <span className="label">{series.names[p]}</span>
            <div className={lead === p ? 'success' : undefined} style={{ fontSize: 48, fontWeight: 800, lineHeight: 1 }}>
              {series.wins[p]}
            </div>
          </span>
        ))}
        <span className="muted" style={{ fontSize: 24, order: 1 }}>
          :
        </span>
      </section>

      <section className="card card--pad center series-card" role="group" aria-label={tr('Общий расчёт')}>
        <span className="label">{tr('Общий расчёт')}</span>
        <SeriesTotals series={series} />
      </section>

      <span className="label">{tr(`Партии · ${series.matches.length}`)}</span>
      <div className="card list">
        {series.matches.map((m, i) => (
          <MatchRow key={m.id} match={m} no={i + 1} />
        ))}
      </div>
    </Screen>
  );
}
