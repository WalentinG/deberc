import { t, tn } from '../i18n';
import type { ReactNode } from 'react';

interface ChipProps {
  children: ReactNode;
  /** undefined — обычная кнопка-чип, true/false — чип-переключатель. */
  on?: boolean;
  /** Пунктирная рамка — редкие действия (лыжа, штраф). */
  dashed?: boolean;
  /** Красная подсветка во включённом состоянии (бэйт, штраф). */
  danger?: boolean;
  /** Чип выглядит неактивным, но нажатие всё равно приходит — чтобы показать причину. */
  dimmed?: boolean;
  disabled?: boolean;
  label?: string;
  /** Значок перед словом (те же значки, что в записке). Слово остаётся. */
  icon?: ReactNode;
  onClick?: () => void;
}

export function Chip({ children, on, dashed, danger, dimmed, disabled, label, icon, onClick }: ChipProps) {
  const cls = ['chip', dashed && 'chip--dashed', danger && 'chip--danger', dimmed && 'chip--dimmed']
    .filter(Boolean)
    .join(' ');
  return (
    <button className={cls} aria-pressed={on} aria-label={label && t(label)} disabled={disabled} onClick={onClick}>
      {icon && <span className="chip__icon">{icon}</span>}
      {tn(children)}
    </button>
  );
}

/** Бэйдж-пилюля: «победа Мы», «идёт», «лыжа −100», «Игра 182». */
export function Badge({ children, tone }: { children: ReactNode; tone?: 'accent' | 'warning' | 'plain' | 'outline' }) {
  return <span className={tone ? `badge badge--${tone}` : 'badge'}>{tn(children)}</span>;
}
