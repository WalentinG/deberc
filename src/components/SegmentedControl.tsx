import { t, tn } from '../i18n';
import type { ReactNode } from 'react';

export interface SegmentOption<T> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
}

interface Props<T> {
  /** Подпись для скринридера. */
  label: string;
  value: T;
  options: SegmentOption<T>[];
  onChange: (value: T) => void;
}

/** Переключатель «один из нескольких»: кто играл, до скольки играем, пресет правил. */
export function SegmentedControl<T extends string | number>({ label, value, options, onChange }: Props<T>) {
  return (
    <div className="seg" role="group" aria-label={t(label)}>
      {options.map((o) => (
        <button
          key={o.value}
          className="seg__item"
          aria-pressed={o.value === value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          {tn(o.label)}
        </button>
      ))}
    </div>
  );
}
