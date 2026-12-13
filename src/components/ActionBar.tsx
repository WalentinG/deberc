import { useId, useState } from 'react';
import { t, tr } from '../i18n';
import { ActionSheet } from './ActionSheet';
import { Icon, type IconName } from './Icon';
import { trackAction } from '../analytics/ui';

export interface BarAction {
  icon: IconName;
  label: string;
  /** Пояснение: в «⋯» — второй строкой, у значка — описание для экранного диктора и подсказка мышью. */
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** Сколько значков помещается в капсулу. */
export const ACTION_BAR_MAX = 3;

/**
 * Делит действия на значки и «⋯»: до трех — все значками; больше — первые два значками, остальные в «⋯».
 * Порядок действий = порядок важности (самое частое — первым).
 */
export function splitActions<T>(actions: T[]): { icons: T[]; more: T[] } {
  if (actions.length <= ACTION_BAR_MAX) return { icons: actions, more: [] };
  return { icons: actions.slice(0, ACTION_BAR_MAX - 1), more: actions.slice(ACTION_BAR_MAX - 1) };
}

/**
 * Действия вверху экрана — капсула значков, как в Telegram: максимум 3 значка,
 * если действий больше — третьим «⋯», он открывает меню с остальными — оно выпадает сверху, под значком (ActionSheet top).
 * Одно действие — просто значок без капсулы. Удаление везде — корзиной (icon: 'trash'); крестик — только «Закрыть».
 */
export function ActionBar({ actions, title }: { actions: BarAction[]; /** Заголовок листа «⋯». */ title?: string }) {
  const [open, setOpen] = useState(false);
  const { icons, more } = splitActions(actions);
  if (actions.length === 0) return null;
  return (
    // Одно действие — просто значок, без капсулы: капсула нужна, только когда значков несколько.
    <div className={actions.length === 1 ? 'action-bar action-bar--single' : 'action-bar'} role="group" aria-label={tr('Действия')}>
      {icons.map((a) => (
        <BarButton key={a.label} action={a} />
      ))}
      {more.length > 0 && (
        <BarButton action={{ icon: 'more', label: tr('Еще'), hint: more.map((a) => t(a.label)).join(', '), onClick: () => setOpen(true) }} />
      )}
      {open && <ActionSheet top title={title} actions={more} onClose={() => setOpen(false)} />}
    </div>
  );
}

function BarButton({ action: a }: { action: BarAction }) {
  const hintId = useId();
  const label = t(a.label);
  const hint = a.hint ? t(a.hint) : undefined;
  return (
    <button
      type="button"
      className={a.danger ? 'icon-btn action-bar__btn action-bar__btn--danger' : 'icon-btn action-bar__btn'}
      aria-label={label}
      aria-describedby={hint ? hintId : undefined}
      title={hint ? `${label} — ${hint}` : label}
      disabled={a.disabled}
      onClick={() => {
        trackAction(a.label, 'bar');
        a.onClick();
      }}
    >
      <Icon name={a.icon} size={22} />
      {hint && (
        <span id={hintId} className="sr-only">
          {hint}
        </span>
      )}
    </button>
  );
}
