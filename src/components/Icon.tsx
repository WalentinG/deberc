// Иконки из макета — простые контурные SVG. Цвет берётся из currentColor.

const PATHS = {
  back: 'M15 5l-7 7 7 7',
  chevron: 'M9 6l6 6-6 6',
  // Свернуть / развернуть историю сдач: стрелки сходятся и расходятся.
  collapse: 'M7 4l5 5 5-5M7 20l5-5 5 5',
  expand: 'M7 9l5-5 5 5M7 15l5 5 5-5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  share: 'M12 3v12M7 8l5-5 5 5M5 14v5h14v-5',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12l5 5 9-10',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  backspace: 'M9 5h11v14H9l-6-7zM12 9l5 6M17 9l-5 6',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  // Записка: лист со строками.
  sheet: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 8h6M9 12h6M9 16h4',
  // Отменить последнюю сдачу: стрелка назад с загибом.
  undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  // Завершить (партию, серию): флажок.
  flag: 'M5 21V4M5 4h12l-2.5 4.5L17 13H5',
  // Расчёт: стопка монет.
  coins: 'M4 7a8 3 0 1 0 16 0a8 3 0 1 0-16 0M4 7v5c0 1.66 3.58 3 8 3s8-1.34 8-3V7M4 12v5c0 1.66 3.58 3 8 3s8-1.34 8-3v-5',
  trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3',
} as const;

/** Контуры иконок (viewBox 24×24) — ими же рисуется кубок на «записке картинкой». */
export const ICON_PATHS = PATHS;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22, stroke = 2 }: { name: IconName; size?: number; stroke?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
