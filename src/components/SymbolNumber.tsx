import { toSymbols } from '../domain/symbols';

/**
 * Число символами клабора: перечёркнутые круги (100), круг (50), палки (20),
 * мелкая цифра сверху (минус) или снизу (плюс). Расчёт — domain/symbols.ts.
 */
export function SymbolNumber({ value, size = 22 }: { value: number; size?: number }) {
  const s = toSymbols(value);
  const h = size;
  const r = h * 0.36;
  const step = h * 0.82;
  const parts: JSX.Element[] = [];
  let x = 2;

  for (let i = 0; i < s.hundreds; i++) {
    const cx = x + h * 0.38;
    parts.push(
      <g key={`h${i}`}>
        <circle cx={cx} cy={h / 2} r={r} />
        <path d={`M${cx - r * 0.95} ${h / 2 + r * 0.95} L${cx + r * 0.95} ${h / 2 - r * 0.95}`} />
      </g>,
    );
    x += step;
  }
  if (s.circle) {
    parts.push(<circle key="c" cx={x + h * 0.38} cy={h / 2} r={r} />);
    x += step;
  }
  for (let i = 0; i < s.sticks; i++) {
    parts.push(<path key={`s${i}`} d={`M${x + 3} ${h * 0.14} L${x + 3} ${h * 0.86}`} />);
    x += h * 0.32;
  }
  const small = s.above || s.below;
  const width = x + (small ? h * 0.6 : 4);

  return (
    <svg
      width={width}
      height={h + 4}
      viewBox={`0 -2 ${width} ${h + 4}`}
      role="img"
      aria-label={String(value)}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.1}
      strokeLinecap="round"
      style={{ flex: 'none', overflow: 'visible' }}
    >
      {parts}
      {small > 0 && (
        <text
          x={x + 1}
          y={s.above ? h * 0.3 : h * 1.02}
          fontSize={h * 0.46}
          fill="currentColor"
          stroke="none"
          fontWeight={700}
        >
          {small}
        </text>
      )}
    </svg>
  );
}
