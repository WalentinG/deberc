import { tr } from '../i18n';
import { Icon } from './Icon';

interface Props {
  onDigit: (digit: string) => void;
  onClear: () => void;
  onBackspace: () => void;
}

/** Свой цифровой блок — чтобы не вызывать системную клавиатуру. */
export function Keypad({ onDigit, onClear, onBackspace }: Props) {
  return (
    <div className="keypad" role="group" aria-label={tr("Цифры")}>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
        <button key={d} className="keypad__key" onClick={() => onDigit(d)}>
          {d}
        </button>
      ))}
      <button className="keypad__key keypad__key--tool" aria-label={tr("Очистить")} onClick={onClear}>
        C
      </button>
      <button className="keypad__key" onClick={() => onDigit('0')}>
        0
      </button>
      <button className="keypad__key keypad__key--tool" aria-label={tr("Стереть")} onClick={onBackspace}>
        <Icon name="backspace" />
      </button>
    </div>
  );
}
