import { tr } from '../i18n';
import { inviteCode } from '../invite';
import { useStore } from '../store';
import { canScanQr, notify, scanQr } from '../telegram';
import { LinkButton } from './Button';
import { track } from '../analytics';

/** «Присоединиться по QR»: сканер Telegram → экран «Приглашение». Нет сканера (браузер, старый Telegram) — ничего. */
export function JoinByQr() {
  const go = useStore((s) => s.go);
  if (!canScanQr()) return null;
  const scan = () =>
    scanQr('Наведите на QR-код приглашения', (text) => {
      const code = inviteCode(text);
      track('qr_scanned', { valid: Boolean(code) });
      if (code) go({ name: 'invite', code });
      else notify('Это не приглашение в записку');
    });
  return (
    <div className="center">
      <LinkButton small onClick={scan}>
        {tr('Присоединиться по QR')}
      </LinkButton>
    </div>
  );
}
