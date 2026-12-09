import { tn } from '../i18n';
import type { ReactNode } from 'react';
import { Icon } from './Icon';

/** Секция списка: подпись и карточка со строками. */
export function ListSection({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <>
      {title && <div className="label">{tn(title)}</div>}
      <div className="card list">{children}</div>
    </>
  );
}

interface RowProps {
  label: ReactNode;
  /** Пояснение мелким шрифтом под названием. */
  hint?: ReactNode;
  /** Текущее значение справа (для строк-ссылок). */
  value?: ReactNode;
  /** Произвольный контрол справа: тумблер, степпер. */
  right?: ReactNode;
  /** Если задан — строка становится кнопкой со стрелкой «›». */
  onClick?: () => void;
}

export function Row({ label, hint, value, right, onClick }: RowProps) {
  const content = (
    <>
      <span className="list-row__text">
        {tn(label)}
        {hint && <span className="list-row__hint">{tn(hint)}</span>}
      </span>
      {value && <span className="list-row__value">{tn(value)}</span>}
      {right}
      {onClick && (
        <span className="list-row__chevron">
          <Icon name="chevron" size={18} />
        </span>
      )}
    </>
  );
  return onClick ? (
    <button className="list-row" onClick={onClick}>
      {content}
    </button>
  ) : (
    <div className="list-row">{content}</div>
  );
}
