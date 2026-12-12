import { tr } from '../i18n';
import { LAYOUT_INDEXES, layoutNames, type LayoutIndex, type RoundRobinSummary } from '../domain/roundRobin';
import { debtText, money, presetName, roundRobinLine, ruleChips, signedMoney, signedPoints, stakeSummary } from '../format';
import { matchPrice, stakeMode } from '../domain/stake';
import { useStore } from '../store';
import { Badge } from './Chip';
import { Icon } from './Icon';

// Общие кусочки «Круговой»: чип, выбор следующей пары, таблица игроков, «кто кому», условия.
// Ничего не считают — всё даёт roundRobinSummary (domain/roundRobin.ts).

/** Подпись чипа: «Круговая · партия 3 · лидер Вася». */
export const roundRobinChipText = (summary: Pick<RoundRobinSummary, 'leader' | 'players'>, no: number): string =>
  roundRobinLine(no, summary.leader !== null ? (summary.players[summary.leader] ?? null) : null);

/** Чип-ссылка на экран круговой — в записке и на главной (как чип серии). */
export function RoundRobinChip({ summary, no }: { summary: RoundRobinSummary; no: number }) {
  const go = useStore((s) => s.go);
  return (
    <button type="button" className="series-chip" data-testid="rr-line" onClick={() => go({ name: 'roundRobin', id: summary.id })}>
      <span className="series-chip__dot" aria-hidden="true" />
      {roundRobinChipText(summary, no)}
    </button>
  );
}

/** Вариант следующей пары: названия пар и пометка («предлагаем», «ещё раз теми же», сколько раз играли). */
export interface PairOption {
  layout: LayoutIndex;
  title: string;
  suggested: boolean;
  same: boolean;
  /** Пояснение под названием. */
  hint: string;
}

/** Три расклада пар — предложенный первым, остальные по кругу после него. */
export function pairOptions(summary: RoundRobinSummary): PairOption[] {
  const order = LAYOUT_INDEXES.map((i) => ((summary.suggested + i) % 3) as LayoutIndex);
  return order.map((layout) => {
    const names = layoutNames(summary.players, layout);
    const same = layout === summary.lastLayout;
    const played = summary.layoutCounts[layout];
    const parts = [
      same ? tr('ещё раз теми же') : '',
      played === 0 ? tr('ещё не играли') : tr(`играли ${played} раз`),
    ].filter(Boolean);
    return { layout, title: `${names.A} — ${names.B}`, suggested: layout === summary.suggested, same, hint: parts.join(' · ') };
  });
}

/** «Следующая партия»: три расклада строками, предложенный — первым и с пометкой. Нажатие — сразу новая партия. */
export function NextPairList({ summary, onPick }: { summary: RoundRobinSummary; onPick: (layout: LayoutIndex) => void }) {
  return (
    <div className="card list" role="group" aria-label={tr('Следующая пара')}>
      {pairOptions(summary).map((o) => (
        <button key={o.layout} type="button" className="list-row rr-pair" data-suggested={o.suggested || undefined} onClick={() => onPick(o.layout)}>
          <span className="list-row__text">
            <span className="rr-pair__title">
              {o.title}
              {o.suggested && <Badge tone="accent">{tr('предлагаем')}</Badge>}
            </span>
            <span className="list-row__hint">{o.hint}</span>
          </span>
          <span className="list-row__chevron">
            <Icon name="chevron" size={18} />
          </span>
        </button>
      ))}
    </div>
  );
}

/** Таблица игроков: место, игрок, победы–поражения, разница очков, марсы, деньги (по валютам). */
export function StandingsTable({ summary }: { summary: RoundRobinSummary }) {
  const withMoney = summary.balances.length > 0;
  return (
    <table className="card rr-table" aria-label={tr('Таблица игроков')}>
      <thead>
        <tr>
          <th scope="col" className="rr-table__place">
            #
          </th>
          <th scope="col" className="rr-table__name">
            {tr('Игрок')}
          </th>
          <th scope="col" title={tr('победы – поражения')}>
            {tr('В–П')}
          </th>
          <th scope="col" title={tr('разница очков')}>
            ±
          </th>
          <th scope="col" title={tr('выиграл с марсом')}>
            {tr('Марс')}
          </th>
          {withMoney && <th scope="col">{tr('Итог')}</th>}
        </tr>
      </thead>
      <tbody>
        {summary.standings.map((r) => (
          <tr key={r.player} className={r.place === 1 && r.played > 0 ? 'rr-table__lead' : undefined}>
            <td className="rr-table__place">{r.place}</td>
            <th scope="row" className="rr-table__name">
              {r.name}
            </th>
            <td>
              {r.wins}–{r.losses}
            </td>
            <td>{signedPoints(r.diff)}</td>
            <td>{r.marsWins || '—'}</td>
            {withMoney && (
              <td className="rr-table__money">
                {r.money.map((m) => (
                  <span key={m.currency} className={m.amount > 0 ? 'success' : m.amount < 0 ? 'danger' : 'muted'}>
                    {signedMoney(m.amount, m.currency)}
                  </span>
                ))}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** «Кто кому»: наименьшим числом переводов, по строке на перевод. Все в расчёте — так и пишем. */
export function DebtsList({ summary }: { summary: RoundRobinSummary }) {
  if (summary.balances.length === 0) return <span className="muted small">{tr('Партий с расчётом пока нет')}</span>;
  if (summary.debts.length === 0) return <span className="muted small">{tr('Все в расчёте')}</span>;
  return (
    <ul className="rr-debts">
      {summary.debts.map((d) => (
        <li key={`${d.from}-${d.to}-${d.currency}`}>
          <b>{debtText(d, summary.players)}</b>
        </li>
      ))}
    </ul>
  );
}

/** Условия круговой только для чтения: правила, цель, расчёт — «задано для всей круговой». */
export function RoundRobinTerms({
  summary,
  rulesOnly = false,
}: {
  summary: Pick<RoundRobinSummary, 'rules' | 'stake'>;
  /** Только правила (настройки партии: расчёт там же меняется — его строка и «не меняется» не нужны). */
  rulesOnly?: boolean;
}) {
  return (
    <section className="card card--pad rr-terms" role="group" aria-label={tr('Условия круговой')}>
      <span className="row-flex between">
        <b>
          {tr('Правила: ')}
          {presetName(summary.rules)} · {tr('до')} {summary.rules.target}
        </b>
      </span>
      <div className="row-flex wrap" style={{ gap: 6 }}>
        {ruleChips(summary.rules).map((c) => (
          <Badge key={c} tone="plain">
            {c}
          </Badge>
        ))}
      </div>
      {!rulesOnly && (
        <span>
          {tr('Расчёт')}: {summary.stake ? stakeSummary(summary.stake) : tr('без расчёта')}
        </span>
      )}
      {summary.stake && (
        <span className="muted small">
          {tr('Каждый проигравший платит одному победителю — половину суммы партии')}
          {stakeMode(summary.stake) === 'match' && ` (${tr('по')} ${money(matchPrice(summary.stake) / 2, summary.stake)} ${tr('с игрока')})`}
        </span>
      )}
      {!rulesOnly && <span className="muted small">{tr('Задано для всей круговой — в следующих партиях не меняется')}</span>}
    </section>
  );
}
