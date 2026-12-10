/**
 * Лавровый венок победителя (итоги партии): две ветки по дуге снизу вверх, листья парами — наружу и внутрь.
 * Рисуется один раз при загрузке модуля; цвет — currentColor (задаёт CSS через токены).
 */
const W = 200;
const H = 170;
const CX = W / 2;
const CY = H / 2;
const R = 78;
/** Насколько ветка поднимается по дуге и какой просвет между ветками внизу (градусы). */
const SPAN = 140;
const GAP = 16;
const LEAVES = 9;
const LEN = 18;
const WID = 6.5;

const rad = (d: number) => (d * Math.PI) / 180;
const pt = (a: number): [number, number] => [CX + R * Math.cos(rad(a)), CY + R * Math.sin(rad(a))];
const round = (n: number) => Math.round(n * 100) / 100;

interface Leaf {
  x: number;
  y: number;
  angle: number;
  len: number;
  wid: number;
  opacity: number;
}

function branch(from: number, to: number): { stem: string; leaves: Leaf[] } {
  const [x1, y1] = pt(from);
  const [x2, y2] = pt(to);
  const sweep = to > from ? 1 : 0;
  const stem = `M${round(x1)},${round(y1)} A${R},${R} 0 0 ${sweep} ${round(x2)},${round(y2)}`;
  const s = Math.sign(to - from);
  const leaves: Leaf[] = [];
  for (let i = 0; i < LEAVES; i++) {
    const t = i / (LEAVES - 1);
    const a = from + (to - from) * t;
    const [x, y] = pt(a);
    const grow = a + 90 * s; // куда растёт ветка
    const k = 1 - t * 0.35; // к верхушке листья мельче
    leaves.push({ x, y, angle: grow - 34 * s, len: LEN * k, wid: WID * k, opacity: 0.95 });
    leaves.push({ x, y, angle: grow + 30 * s, len: LEN * k * 0.86, wid: WID * k * 0.9, opacity: 0.8 });
  }
  leaves.push({ x: x2, y: y2, angle: to + 90 * s, len: LEN * 0.7, wid: WID * 0.7, opacity: 0.95 });
  return { stem, leaves };
}

const BRANCHES = [branch(90 + GAP, 90 + GAP + SPAN), branch(90 - GAP, 90 - GAP - SPAN)];

const leafPath = (l: Leaf) => `M0,0 Q${round(l.len / 2)},${round(-l.wid)} ${round(l.len)},0 Q${round(l.len / 2)},${round(l.wid)} 0,0Z`;

/** Тот же венок разметкой для картинки «Поделиться»: вписан в квадрат 24×24 (как значки), по центру. */
export const LAUREL_SVG = (() => {
  const k = 24 / W;
  const dy = (24 - H * k) / 2;
  const body = BRANCHES.map(
    (b) =>
      `<path d="${b.stem}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>` +
      b.leaves
        .map((l) => `<path d="${leafPath(l)}" fill="currentColor" opacity="${l.opacity}" transform="translate(${round(l.x)},${round(l.y)}) rotate(${round(l.angle)})"/>`)
        .join(''),
  ).join('');
  return `<g transform="translate(0,${round(dy)}) scale(${round(k * 1000) / 1000})">${body}</g>`;
})();

/** Доля высоты венка от ширины (200×170) — чтобы вписать текст в картинку. */
export const LAUREL_RATIO = H / W;

export function Laurel({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {BRANCHES.map((b, i) => (
        <g key={i} fill="currentColor">
          <path d={b.stem} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
          {b.leaves.map((l, j) => (
            <path
              key={j}
              d={leafPath(l)}
              opacity={l.opacity}
              transform={`translate(${round(l.x)},${round(l.y)}) rotate(${round(l.angle)})`}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}
