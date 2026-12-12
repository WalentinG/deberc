import { tr } from '../i18n';
import { LAYOUTS, swapTable, type LayoutIndex, type Seating } from '../domain/roundRobin';
import { haptic } from '../telegram';
import { MarkIcon } from './marks/Mark';

/** Места по часовой: 0 — сверху, 1 — справа, 2 — снизу, 3 — слева. Партнёры — напротив. */
const POS = ['top', 'right', 'bottom', 'left'] as const;

/**
 * «Порядок за столом» (круговая): стол на четыре места. Цвет — пара; «Поменять местами» — второй вариант посадки
 * (других с партнёрами напротив нет); нажатие на игрока — он сдаёт первым (золотая колода). Ниже — очередь сдачи.
 */
export function SeatingTable({
  players,
  layout,
  pairA: pairAIn,
  fixed = false,
  seating,
  onChange,
}: {
  players: readonly string[];
  /** Расклад пар (для цвета пар) — или сразу первая пара (pairA), когда расклада нет (настройки партии). */
  layout?: LayoutIndex;
  pairA?: readonly number[];
  /** Посадку менять нельзя (настройки начатой партии): без «Поменять местами», только кто сдаёт первым. */
  fixed?: boolean;
  seating: Seating;
  onChange: (next: Seating) => void;
}) {
  const { table, dealer } = seating;
  // Место первого игрока — снизу (позиция 2), остальные по часовой от него.
  const base = Math.max(0, table.indexOf(0));
  const pairA = pairAIn ?? LAYOUTS[layout ?? 0]!.A;
  const start = Math.max(0, table.indexOf(dealer));
  const order = [0, 1, 2, 3].map((k) => players[table[(start + k) % 4]!]!);
  return (
    <div className="seating" data-testid="seating">
      <div className="seating__table" role="group" aria-label={tr('Кто где сидит')}>
        {/* На столе — аккуратная стрелка по кругу (по часовой), без текста; текст — для чтения с экрана. */}
        <div className="seating__felt">
          <svg className="seating__arrow" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
            {/* Дуга по часовой: от левого края через верх и правый край вниз; у конца — наконечник «влево» (так идёт ход внизу). */}
            <path d="M10 24A14 14 0 1 1 24 38" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M28.5 33.5L24 38l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="sr-only">{tr('по часовой')}</span>
        </div>
        {/* Стол рисуем от первого игрока (обычно тот, кто записывает, — себя пишут первым): он всегда снизу. */}
        {table.map((p, seat) => {
          const name = players[p]!;
          const isDealer = p === dealer;
          return (
            <button
              key={seat}
              type="button"
              className={`seating__seat seating__seat--${POS[(seat - base + 6) % 4]} seating__seat--${pairA.includes(p) ? 'a' : 'b'}${isDealer ? ' seating__seat--dealer' : ''}`}
              aria-pressed={isDealer}
              aria-label={tr(`${name}: сдаёт первым`)}
              onClick={() => {
                haptic.tap();
                onChange({ table, dealer: p });
              }}
            >
              <span className="seating__avatar">
                {[...name][0]?.toUpperCase()}
                {isDealer && (
                  <span className="seating__deck" aria-hidden="true">
                    <MarkIcon kind="dealer" style="line" size={14} />
                  </span>
                )}
              </span>
              <span className="seating__name">{name}</span>
            </button>
          );
        })}
      </div>
      {!fixed && (
        <button
          type="button"
          className="btn seating__swap"
          onClick={() => {
            haptic.tap();
            onChange({ table: swapTable(table), dealer });
          }}
        >
          ⇄ {tr('Поменять местами')}
        </button>
      )}
      <span className="seating__order">
        {tr('Сдаёт')} <b>{order[0]}</b>
        {`, ${tr('дальше')}: ${order.slice(1).join(' → ')}`}
      </span>
      <span className="muted small center">{tr('Нажмите на игрока, который сдаёт первым')}</span>
    </div>
  );
}
