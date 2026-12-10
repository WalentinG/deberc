import { t } from '../i18n';
import { useStore } from '../store';
import { trackDialog } from '../analytics/ui';

/**
 * Своё окно подтверждения (вместо window.confirm / tg.showConfirm):
 * системные окна в некоторых браузерах и встроенных webview молча блокируются.
 * Открывается через useStore.getState().ask({...}).
 */
export function ConfirmDialog() {
  const request = useStore((s) => s.confirm);
  const close = useStore((s) => s.closeConfirm);
  if (!request) return null;

  return (
    <div
      className="sheet-backdrop"
      role="presentation"
      onClick={() => {
        trackDialog(request.title, 'dismiss');
        close();
      }}
    >
      <div
        className="sheet"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div id="confirm-title" className="sheet__title">
          {t(request.title)}
        </div>
        {request.text && <div className="muted small center">{t(request.text)}</div>}
        <button
          className={request.danger ? 'btn btn--danger' : 'btn'}
          autoFocus
          onClick={() => {
            trackDialog(request.title, 'ok');
            close();
            request.onOk();
          }}
        >
          {t(request.okLabel)}
        </button>
        <button
          className="btn btn--secondary btn--plain"
          onClick={() => {
            trackDialog(request.title, 'cancel');
            close();
            request.onCancel?.();
          }}
        >
          {t(request.cancelLabel ?? 'Отмена')}
        </button>
      </div>
    </div>
  );
}
