import { t } from '../i18n';
interface ToggleProps {
  label: string;
  on: boolean;
  onChange?: (on: boolean) => void;
  disabled?: boolean;
}

/** Тумблер вкл/выкл. */
export function Toggle({ label, on, onChange, disabled }: ToggleProps) {
  return (
    <button className="toggle" aria-label={t(label)} aria-pressed={on} disabled={disabled} onClick={() => onChange?.(!on)} />
  );
}

interface StepperProps {
  label: string;
  value: number;
  /** Как показать значение: «−100», «3-м». */
  format: (value: number) => string;
  step: number;
  min: number;
  max: number;
  onChange?: (value: number) => void;
  disabled?: boolean;
}

/** Число с кнопками «−» и «+». */
export function Stepper({ label, value, format, step, min, max, onChange, disabled }: StepperProps) {
  return (
    <span className="stepper" role="group" aria-label={t(label)}>
      <button
        className="stepper__btn"
        aria-label="Меньше"
        disabled={disabled || value - step < min}
        onClick={() => onChange?.(value - step)}
      >
        −
      </button>
      <span className="stepper__value">{format(value)}</span>
      <button
        className="stepper__btn"
        aria-label="Больше"
        disabled={disabled || value + step > max}
        onClick={() => onChange?.(value + step)}
      >
        +
      </button>
    </span>
  );
}
