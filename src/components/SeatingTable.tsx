import { tr } from "../i18n";
import {
  LAYOUTS,
  swapTable,
  type LayoutIndex,
  type Seating,
} from "../domain/roundRobin";
import { haptic } from "../telegram";
import { MarkIcon } from "./marks/Mark";

/** Места по часовой: 0 — сверху, 1 — справа, 2 — снизу, 3 — слева. Партнёры — напротив. */
const POS = ["top", "right", "bottom", "left"] as const;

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
  const pairA = pairAIn ?? LAYOUTS[layout ?? 0]!.A;
  const start = Math.max(0, table.indexOf(dealer));
  const order = [0, 1, 2, 3].map((k) => players[table[(start + k) % 4]!]!);
  return (
    <div className="seating" data-testid="seating">
      <div
        className="seating__table"
        role="group"
        aria-label={tr("Кто где сидит")}
      >
        <div className="seating__felt" aria-hidden="true">
          {tr("по часовой")}
        </div>
        {table.map((p, seat) => {
          const name = players[p]!;
          const isDealer = p === dealer;
          return (
            <button
              key={seat}
              type="button"
              className={`seating__seat seating__seat--${POS[seat]} seating__seat--${pairA.includes(p) ? "a" : "b"}${isDealer ? " seating__seat--dealer" : ""}`}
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
          ⇄ {tr("Поменять местами")}
        </button>
      )}
      <span className="seating__order">
        {tr("Сдаёт")} <b>{order[0]}</b>
        {`, ${tr("дальше")}: ${order.slice(1).join(" → ")}`}
      </span>
      <span className="muted small center">
        {tr("Нажмите на игрока, который сдаёт первым")}
      </span>
    </div>
  );
}
