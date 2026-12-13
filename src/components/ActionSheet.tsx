import { t } from '../i18n';
import { Icon } from './Icon';
import { trackAction } from '../analytics/ui';
export interface SheetAction {
  label: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  /** Пункт — текущий выбор (меню-выбор из нескольких вариантов): справа галочка. */
  checked?: boolean;
  onClick: () => void;
}

/**
 * Меню действий. По умолчанию — лист снизу экрана; top — выпадает сверху, под значком «⋯» (без кнопки «Закрыть»:
 * закрывается нажатием мимо).
 */
export function ActionSheet({ title, actions, onClose, top = false }: { title?: string; actions: SheetAction[]; onClose: () => void; top?: boolean }) {
  return (
    <div className={top ? 'sheet-backdrop sheet-backdrop--top' : 'sheet-backdrop'} role="presentation" onClick={onClose}>
      <div className={top ? 'sheet sheet--top' : 'sheet'} role="dialog" aria-modal="true" aria-label={t(title ?? 'Действия')} onClick={(e) => e.stopPropagation()}>
        {title && <div className="sheet__title">{t(title)}</div>}
        <div className="card list">
          {actions.map((a) => (
            <button
              key={a.label}
              className={a.danger ? 'list-row sheet__action danger' : 'list-row sheet__action'}
              disabled={a.disabled}
              aria-pressed={a.checked}
              onClick={() => {
                onClose();
                trackAction(a.label, 'menu');
                a.onClick();
              }}
            >
              <span className="list-row__text">
                {t(a.label)}
                {a.hint && <span className="list-row__hint">{t(a.hint)}</span>}
              </span>
              {a.checked && (
                <span className="sheet__check">
                  <Icon name="check" size={20} />
                </span>
              )}
            </button>
          ))}
        </div>
        {!top && (
          <button className="btn btn--plain" onClick={onClose}>
            {t('Закрыть')}
          </button>
        )}
      </div>
    </div>
  );
}
