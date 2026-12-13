import { t } from '../i18n';
import { trackAction } from '../analytics/ui';
import { Icon } from './Icon';

export interface ViewGroup {
  /** Название настройки («Формат счета»). */
  label: string;
  options: readonly { id: string; title: string }[];
  value: string;
  onPick: (id: string) => void;
}

/**
 * «Вид» — шторка снизу с быстрыми настройками вида экрана: у каждой настройки ряд чипов, выбор применяется сразу
 * (экран под шторкой — живое превью). Внизу — ссылка на все настройки.
 */
export function ViewSheet({ title, groups, more, onClose }: { title: string; groups: ViewGroup[]; more?: { label: string; onClick: () => void }; onClose: () => void }) {
  return (
    <div className="sheet-backdrop" role="presentation" onClick={onClose}>
      <div className="sheet view-sheet" role="dialog" aria-modal="true" aria-label={t(title)} onClick={(e) => e.stopPropagation()}>
        <div className="view-sheet__title">
          <Icon name="view" size={20} />
          {t(title)}
        </div>
        {groups.map((g) => (
          <div key={g.label} className="view-sheet__group" role="group" aria-label={t(g.label)}>
            <span className="view-sheet__label">{t(g.label)}</span>
            <div className="view-sheet__chips">
              {g.options.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="chip view-chip"
                  aria-pressed={o.id === g.value}
                  onClick={() => {
                    trackAction(`${g.label}: ${o.title}`, 'menu');
                    g.onPick(o.id);
                  }}
                >
                  {t(o.title)}
                </button>
              ))}
            </div>
          </div>
        ))}
        {more && (
          <button
            type="button"
            className="btn btn--plain view-sheet__more"
            onClick={() => {
              onClose();
              more.onClick();
            }}
          >
            {t(more.label)}
          </button>
        )}
        <button className="btn btn--plain" onClick={onClose}>
          {t('Готово')}
        </button>
      </div>
    </div>
  );
}
