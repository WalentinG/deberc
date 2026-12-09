import { tr } from '../i18n';
import type { TeamId } from '../domain/types';
import { CHART_BANDS, chartEventKinds, chartGeometry, chartLineColor, type ChartEventKind, type EndChart } from './endSummary';
import { MARK_NAMES } from './marks/icons';

/** Размеры в единицах viewBox; SVG растягивается по ширине карточки, пропорции сохраняются. */
const W = 340;
const H = 176;
/** Зазор между колонками сдач и высота канта пары у верхнего края полоски. */
const GAP = 1.5;
const CAP = 2.5;
/** Подпись счёта слева — шире для длинных чисел («−1000»). */
const labelWidth = (chart: EndChart) => Math.max(...chart.y.ticks.map((v) => String(v).length), String(chart.target ?? '').length) * 6 + 8;

/**
 * График партии на экране итогов: нарастающий счёт обеих пар по сдачам, цель партии пунктиром,
 * события сдач (бэйт, лыжа, штраф, висяк) — мягкими полосками в колонке сдачи (несколько — делят её по ширине),
 * чья пара — кант цветом линии пары у верхнего края полоски. Комбинаций нет.
 * Чистый SVG, цвета — только токены темы.
 */
export function MatchChart({ chart, names }: { chart: EndChart; names: Record<TeamId, string> }) {
  const frame = { width: W, height: H, left: labelWidth(chart), right: 40, top: 14, bottom: 22 };
  const g = chartGeometry(chart, frame, GAP);
  const { x0, x1, y1 } = g.plot;
  // Главная линия рисуется последней — поверх второй.
  const order: TeamId[] = chart.winner === 'A' ? ['B', 'A'] : chart.winner === 'B' ? ['A', 'B'] : ['B', 'A'];
  const kinds = chartEventKinds(chart);
  const last = chart.series.A.length - 1;
  // Подписи итогов у концов линий: если сошлись — разводим по высоте.
  const endY = { A: g.lines.A[last]![1], B: g.lines.B[last]![1] };
  if (Math.abs(endY.A - endY.B) < 12) {
    const up: TeamId = chart.series.A[last]! >= chart.series.B[last]! ? 'A' : 'B';
    const mid = (endY.A + endY.B) / 2;
    endY[up] = mid - 6;
    endY[up === 'A' ? 'B' : 'A'] = mid + 6;
  }

  return (
    <section className="card end-chart" role="group" aria-label={tr('График партии')}>
      <svg className="end-chart__svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr('График партии')}>
        {/* Полоски — под сеткой и линиями: линии счёта остаются главными. */}
        {g.bands.map((b, i) => (
          <g key={i} data-event={b.kind} data-owner={b.team} data-hand={b.hand} className="end-chart__band">
            <rect x={b.x} y={b.y} width={b.w} height={b.h} style={bandStyle(b.kind)} />
            <rect
              x={b.x + Math.min(0.5, b.w / 6)}
              y={b.y}
              width={Math.max(0, b.w - 2 * Math.min(0.5, b.w / 6))}
              height={CAP}
              rx={CAP / 2}
              className={`end-chart__cap end-chart__team--${chartLineColor(chart, b.team)}`}
            />
          </g>
        ))}
        {g.yTicks.map((t) => (
          <g key={`y${t.value}`}>
            <line x1={x0} x2={x1} y1={t.y} y2={t.y} className={t.value === 0 ? 'end-chart__zero' : 'end-chart__grid'} />
            <text x={x0 - 6} y={t.y + 3.5} textAnchor="end" className="end-chart__tick">
              {t.value}
            </text>
          </g>
        ))}
        {g.target && (
          <g data-chart="target">
            <line x1={x0} x2={x1} y1={g.target.y} y2={g.target.y} className="end-chart__target" />
            <text x={x0 - 6} y={g.target.y + 3.5} textAnchor="end" className="end-chart__tick end-chart__tick--target">
              {g.target.value}
            </text>
          </g>
        )}
        {g.xTicks.map((t) => (
          <text key={`x${t.value}`} x={t.x} y={y1 + 15} textAnchor="middle" className="end-chart__tick">
            {t.value}
          </text>
        ))}
        {order.map((team) => {
          const color = chartLineColor(chart, team);
          const pts = g.lines[team];
          const [ex, ey] = pts[last]!;
          return (
            <g key={team} data-team={team} className={`end-chart__team end-chart__team--${color}`}>
              <polyline points={pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} className="end-chart__line" />
              <circle cx={ex} cy={ey} r={3} className="end-chart__dot" />
              <text x={ex + 6} y={endY[team] + 3.5} className="end-chart__end">
                {chart.series[team][last]}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="end-chart__legend">
        {order
          .slice()
          .reverse()
          .map((team) => (
            <span key={team} className={`end-chart__key end-chart__team--${chartLineColor(chart, team)}`}>
              <span className="end-chart__swatch" aria-hidden="true" />
              {names[team]}
            </span>
          ))}
        {kinds.map((k) => (
          <span key={k} className="end-chart__key" data-legend={k}>
            <span className="end-chart__band-key" style={keyStyle(k)} aria-hidden="true" />
            <span className="end-chart__word">{tr(MARK_NAMES[k])}</span>
          </span>
        ))}
      </div>
    </section>
  );
}

/** Цвет полоски — токен темы с мягкой непрозрачностью (CHART_BANDS — общий с картинкой итогов). */
function bandStyle(kind: ChartEventKind) {
  const { color, alpha } = CHART_BANDS[kind];
  return { fill: `var(--dn-${color})`, fillOpacity: alpha };
}

/** Образец полоски в легенде — тот же цвет и та же прозрачность. */
function keyStyle(kind: ChartEventKind) {
  const { color, alpha } = CHART_BANDS[kind];
  return { background: `color-mix(in srgb, var(--dn-${color}) ${Math.round(alpha * 100)}%, transparent)` };
}
