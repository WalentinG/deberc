import { t } from '../i18n';
export interface SheetAction {
  label: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** Меню действий снизу экрана (например, «⋯» в записке). */
export function ActionSheet({ title, actions, onClose }: { title?: string; actions: SheetAction[]; onClose: () => void }) {
  return (
    <div className="sheet-backdrop" role="presentation" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title ?? 'Действия'} onClick={(e) => e.stopPropagation()}>
        {title && <div className="sheet__title">{t(title)}</div>}
        <div className="card list">
          {actions.map((a) => (
            <button
              key={a.label}
              className={a.danger ? 'list-row sheet__action danger' : 'list-row sheet__action'}
              disabled={a.disabled}
              onClick={() => {
                onClose();
                a.onClick();
              }}
            >
              <span className="list-row__text">
                {t(a.label)}
                {a.hint && <span className="list-row__hint">{t(a.hint)}</span>}
              </span>
            </button>
          ))}
        </div>
        <button className="btn btn--plain" onClick={onClose}>
          {t('Закрыть')}
        </button>
      </div>
    </div>
  );
}
