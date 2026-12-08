import type { ReactNode } from 'react';

interface ChipProps {
  children: ReactNode;
  /** undefined — обычная кнопка-чип, true/false — чип-переключатель. */
  on?: boolean;
  /** Пунктирная рамка — редкие действия (лыжа, штраф). */
  dashed?: boolean;
  onClick?: () => void;
}

export function Chip({ children, on, dashed, onClick }: ChipProps) {
  return (
    <button className={dashed ? 'chip chip--dashed' : 'chip'} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}

/** Бэйдж-пилюля: «победа Мы», «идёт», «лыжа −100», «Игра 182». */
export function Badge({ children, tone }: { children: ReactNode; tone?: 'accent' | 'warning' | 'plain' | 'outline' }) {
  return <span className={tone ? `badge badge--${tone}` : 'badge'}>{children}</span>;
}
