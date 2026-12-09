import { t, tn } from '../i18n';
import type { ReactNode } from 'react';

export interface SegmentOption<T> {
  value: T;
  label: ReactNode;
  /** Полное название для скринридера, если на кнопке сокращение (RU → «Русский»). */
  ariaLabel?: string;
  disabled?: boolean;
}

interface Props<T> {
  /** Подпись для скринридера. */
  label: string;
  value: T;
  options: SegmentOption<T>[];
  onChange: (value: T) => void;
  /** Узкий: кнопки по размеру текста, а не на всю ширину (короткие варианты справа в строке). */
  compact?: boolean;
}

/** Переключатель «один из нескольких»: кто играл, до скольки играем, пресет правил. */
export function SegmentedControl<T extends string | number>({ label, value, options, onChange, compact }: Props<T>) {
  return (
    <div className={compact ? 'seg seg--compact' : 'seg'} role="group" aria-label={t(label)}>
      {options.map((o) => (
        <button
          key={o.value}
          className="seg__item"
          aria-pressed={o.value === value}
          aria-label={o.ariaLabel}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          {tn(o.label)}
        </button>
      ))}
    </div>
  );
}
