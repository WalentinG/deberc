import { useEffect } from 'react';
import { useStore } from '../store';
import { notify, onTelegramEvent, setFullscreen, supportsFullscreen, tg } from '../telegram';
import { tr } from '../i18n';

// Полноэкранный режим Telegram по настройке. Telegram сообщает о смене режима событиями:
// пользователь мог выйти жестом — тогда выключаем и настройку; не получилось включить — тоже.
// Класс is-fullscreen на <html> добавляет отступы от кнопок Telegram и выреза экрана (styles.css).

export function useFullscreen(): void {
  const wanted = useStore((s) => s.settings.fullscreen ?? false);
  const patchSettings = useStore((s) => s.patchSettings);

  useEffect(() => {
    if (!supportsFullscreen()) return;
    const sync = () => {
      const on = Boolean(tg?.isFullscreen);
      document.documentElement.classList.toggle('is-fullscreen', on);
      if (!on && useStore.getState().settings.fullscreen) patchSettings({ fullscreen: false });
    };
    const failed = () => {
      document.documentElement.classList.remove('is-fullscreen');
      if (useStore.getState().settings.fullscreen) {
        patchSettings({ fullscreen: false });
        notify(tr('Полноэкранный режим сейчас недоступен'));
      }
    };
    const offChanged = onTelegramEvent('fullscreenChanged', sync);
    const offFailed = onTelegramEvent('fullscreenFailed', failed);
    return () => {
      offChanged();
      offFailed();
    };
  }, [patchSettings]);

  useEffect(() => {
    setFullscreen(wanted);
  }, [wanted]);
}
