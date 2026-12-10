import { PrimaryButton } from '../components/Button';
import { QrCode } from '../components/QrCode';
import { Screen, TopBar } from '../components/Screen';
import { shareApp } from '../actions';
import { tr } from '../i18n';
import { APP_LINK } from '../links';

/**
 * «QR-код приложения» (Настройки → О приложении): QR со ссылкой на мини-приложение — показать человеку рядом,
 * он наводит камеру и сразу открывает Klabor в Telegram. Внизу — «Поделиться ссылкой», как «Поделиться приложением» на главной.
 */
export function AppQrScreen() {
  return (
    <Screen footer={<PrimaryButton onClick={() => void shareApp()}>{tr('Поделиться ссылкой')}</PrimaryButton>}>
      <TopBar title={tr('QR-код приложения')} />
      <div className="card qr-card" data-testid="app-qr">
        <QrCode text={APP_LINK} size={260} label={tr('QR-код ссылки на приложение')} />
        <span className="muted small center">{tr('Наведите камеру телефона или сканер в Telegram — Klabor откроется сразу')}</span>
        <span className="invite-code small">{APP_LINK}</span>
      </div>
    </Screen>
  );
}
