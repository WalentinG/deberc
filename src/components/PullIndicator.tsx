import { tr } from '../i18n';
import { PULL_THRESHOLD, type PullState } from '../hooks/usePullToRefresh';

/**
 * Индикатор «потяните, чтобы обновить» над главной: тихая стрелка, которая поворачивается, когда можно отпускать,
 * и крутилка, пока обновляем. В покое места не занимает.
 */
export function PullIndicator({ state, offset }: { state: PullState; offset: number }) {
  if (state === 'idle' && offset === 0) return null;
  const label =
    state === 'refreshing' ? tr('Обновляем…') : state === 'ready' ? tr('Отпустите, чтобы обновить') : tr('Потяните, чтобы обновить');
  const progress = Math.min(1, offset / PULL_THRESHOLD);
  return (
    <div className="pull" style={{ height: offset }} role="status" aria-live="polite" aria-label={label}>
      <span className={state === 'refreshing' ? 'pull__icon pull__icon--spin' : 'pull__icon'} style={{ opacity: progress }}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {state === 'refreshing' ? (
            <path d="M21 12a9 9 0 1 1-3-6.7" />
          ) : (
            <path d="M12 5v14M6 13l6 6 6-6" style={{ transform: state === 'ready' ? 'rotate(180deg)' : undefined, transformOrigin: 'center', transition: 'transform 150ms' }} />
          )}
        </svg>
      </span>
      <span className="pull__text muted small" style={{ opacity: progress }}>
        {label}
      </span>
    </div>
  );
}
