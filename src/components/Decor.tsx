// Декоративные элементы тем. Рендерятся всегда (кроме снега), а видны только при классе темы на <html>
// (см. src/themes/themes.ts: decor → theme-<decor>; стили — в src/styles/themes.css).
// Цвета — только переменные --dn-decor-* темы.

import { useStore } from '../store';
import { activeTheme } from '../themes/themes';

/** Елочка: три яруса, звезда и пара шаров. Стоит на нижнем крае своей рамки — ее ставят НА что-то. */
export function Fir({ className }: { className?: string }) {
  return (
    <svg className={`decor-fir ${className ?? ''}`} viewBox="0 0 24 30" aria-hidden="true">
      <rect x="10.4" y="25" width="3.2" height="5" fill="var(--dn-decor-fur-edge)" />
      <g fill="var(--dn-decor-green)" stroke="var(--dn-decor-green)" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M12 5.5 L17.2 13 H6.8 Z" />
        <path d="M12 10.5 L19.4 20 H4.6 Z" />
        <path d="M12 16 L21.4 26.2 H2.6 Z" />
      </g>
      <circle cx="12" cy="3.6" r="2.3" fill="var(--dn-decor-gold)" />
      <circle cx="9.2" cy="17.6" r="1.5" fill="var(--dn-decor-red)" />
      <circle cx="14.6" cy="22.6" r="1.5" fill="var(--dn-decor-gold)" />
      <circle cx="13.6" cy="11.4" r="1.3" fill="var(--dn-decor-fur)" />
    </svg>
  );
}

/** Снеговик в шапочке Деда Мороза и шарфе. Тоже стоит на нижнем крае рамки. */
export function Snowman({ className }: { className?: string }) {
  return (
    <svg className={`decor-snowman ${className ?? ''}`} viewBox="0 0 24 30" aria-hidden="true">
      <g fill="var(--dn-decor-fur)" stroke="var(--dn-decor-fur-edge)" strokeWidth="1.2">
        <circle cx="12" cy="22" r="7.4" />
        <circle cx="12" cy="11.4" r="5.2" />
      </g>
      {/* Шарф */}
      <path d="M7.6 15.6 Q 12 18, 16.4 15.6" fill="none" stroke="var(--dn-decor-red)" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M15.2 16.4 l 1.2 4" fill="none" stroke="var(--dn-decor-red)" strokeWidth="2.2" strokeLinecap="round" />
      {/* Шапочка */}
      <path d="M7.2 8.2 C 7.6 4, 10.4 1.6, 14 2 C 17 2.4, 18.6 4.6, 18.8 7 C 17.4 5.6, 16 5.4, 15 6.2 C 16 7, 16.6 7.8, 16.8 8.4 Z" fill="var(--dn-decor-red)" />
      <rect x="6" y="7.2" width="12" height="3" rx="1.5" fill="var(--dn-decor-fur)" stroke="var(--dn-decor-fur-edge)" strokeWidth="0.9" />
      <circle cx="19" cy="7.4" r="1.7" fill="var(--dn-decor-fur)" stroke="var(--dn-decor-fur-edge)" strokeWidth="0.9" />
      {/* Глаза, нос, пуговицы */}
      <circle cx="10.2" cy="12" r="0.8" fill="var(--dn-text)" />
      <circle cx="13.8" cy="12" r="0.8" fill="var(--dn-text)" />
      <path d="M12 13 l 3.2 0.9 l -3.2 0.7 Z" fill="var(--dn-decor-gold)" />
      <circle cx="12" cy="21" r="0.8" fill="var(--dn-text)" />
      <circle cx="12" cy="24.4" r="0.8" fill="var(--dn-text)" />
    </svg>
  );
}

/**
 * Елочка и снеговик стоят на верхнем крае пары карточек, по обе стороны от просвета между ними («Новогодняя»):
 * на счете в записке, на статистике в итогах. `className` — где именно (см. themes.css).
 */
export function ScoreScene({ className }: { className?: string }) {
  return (
    <span className={`decor decor--newyear decor-scene ${className ?? ''}`} aria-hidden="true">
      <Fir />
      <Snowman />
    </span>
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
