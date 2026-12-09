// Декоративные элементы тем. Рендерятся всегда (кроме снега), а видны только при классе темы на <html>
// (см. src/themes/themes.ts: decor → theme-<decor>; стили — в styles.css, раздел «Темы с характером»).
// Цвета — только переменные --dn-decor-* темы.

import { useStore } from '../store';
import { activeTheme } from '../themes/themes';

/** Шапочка Деда Мороза — на углу карточки счёта и на кубке победителей («Новогодняя»). */
export function SantaHat({ className }: { className?: string }) {
  return (
    <svg className={`decor decor--newyear decor-hat ${className ?? ''}`} viewBox="0 0 48 40" aria-hidden="true">
      <path d="M6 30 C 8 16, 18 6, 30 6 C 38 6, 42 12, 42 20 C 38 15, 33 14, 30 16 C 34 20, 36 26, 36 30 Z" fill="var(--dn-decor-red)" />
      <rect x="3" y="27" width="37" height="9" rx="4.5" fill="var(--dn-decor-fur)" stroke="var(--dn-decor-fur-edge)" strokeWidth="1.2" />
      <circle cx="42" cy="21" r="5" fill="var(--dn-decor-fur)" stroke="var(--dn-decor-fur-edge)" strokeWidth="1.2" />
    </svg>
  );
}

/** Гирлянда с веточкой ели — над заголовком главной («Новогодняя»). */
export function Garland() {
  const bulbs = [
    { x: 58, y: 12, c: 'red' },
    { x: 96, y: 15, c: 'gold' },
    { x: 134, y: 12, c: 'green' },
    { x: 172, y: 15, c: 'red' },
    { x: 210, y: 12, c: 'gold' },
    { x: 248, y: 15, c: 'green' },
    { x: 286, y: 12, c: 'red' },
    { x: 324, y: 15, c: 'gold' },
  ];
  return (
    <svg className="decor decor--newyear decor-garland" viewBox="0 0 360 26" preserveAspectRatio="xMinYMid meet" aria-hidden="true">
      <path d="M36 6 Q 77 18, 115 7 T 191 7 T 267 7 T 343 7" fill="none" stroke="var(--dn-decor-green)" strokeWidth="1.5" opacity="0.7" />
      {/* Веточка ели */}
      <path d="M2 10 L 40 6" stroke="var(--dn-decor-green)" strokeWidth="2" strokeLinecap="round" />
      {[6, 13, 20, 27, 34].map((x) => (
        <g key={x} stroke="var(--dn-decor-green)" strokeWidth="1.6" strokeLinecap="round">
          <path d={`M${x} ${10 - x * 0.1} l 5 -6`} />
          <path d={`M${x} ${10 - x * 0.1} l 5 5`} />
        </g>
      ))}
      <circle cx="22" cy="15" r="4" fill="var(--dn-decor-red)" />
      {bulbs.map((b) => (
        <g key={b.x}>
          <rect x={b.x - 1.5} y={b.y - 4} width="3" height="3" fill="var(--dn-decor-green)" />
          <ellipse cx={b.x} cy={b.y + 3} rx="3.4" ry="4.6" fill={`var(--dn-decor-${b.c})`} />
        </g>
      ))}
    </svg>
  );
}

/** Снежинки: позиции и скорости — детерминированные, чтобы снег не «прыгал» при перерисовке. */
const FLAKES = Array.from({ length: 36 }, (_, i) => {
  // Псевдослучайное число 0…1 из номера снежинки (без Math.random — одинаково при каждой перерисовке).
  const r = (n: number) => {
    const x = Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  return {
    left: Math.round(r(1) * 1000) / 10,
    size: 3 + Math.round(r(2) * 3),
    duration: 14 + Math.round(r(3) * 14),
    delay: -Math.round(r(4) * 28),
    drift: Math.round((r(5) - 0.5) * 60),
    opacity: 0.3 + Math.round(r(6) * 30) / 100,
  };
});

/** Декор поверх всего приложения по теме: сейчас — снег у «Новогодней». Тапы не перехватывает. */
export function ThemeDecor() {
  const decor = activeTheme(useStore((s) => s.themeId)).decor;
  if (decor !== 'newyear') return null;
  return (
    <div className="snow" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className="snow__flake"
          style={{
            left: `${f.left}%`,
            width: f.size,
            height: f.size,
            opacity: f.opacity,
            animationDuration: `${f.duration}s`,
            animationDelay: `${f.delay}s`,
            ['--drift' as string]: `${f.drift}px`,
          }}
        />
      ))}
    </div>
  );
}
