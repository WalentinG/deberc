import { useEffect } from 'react';
import { setting, useStore } from '../store';
import { notify, onTelegramEvent, setFullscreen, supportsFullscreen, tg } from '../telegram';
import { tr } from '../i18n';

// Полноэкранный режим Telegram по настройке. Telegram сообщает о смене режима событиями:
// пользователь мог выйти жестом — тогда выключаем и настройку; не получилось включить — тоже.
// Класс is-fullscreen на <html> добавляет отступы от кнопок Telegram и выреза экрана (src/styles/screen.css).

export function useFullscreen(): void {
  const wanted = useStore((s) => setting(s.settings, 'fullscreen'));
  const patchSettings = useStore((s) => s.patchSettings);

  useEffect(() => {
    if (!supportsFullscreen()) return;
    // Отступы считаем сами из значений Telegram (а не только из его CSS-переменных) и класс ставим сразу:
    // приложение может открыться уже развёрнутым, и тогда события «fullscreenChanged» не будет.
    const applyInsets = () => {
      const root = document.documentElement;
      const on = Boolean(tg?.isFullscreen);
      root.classList.toggle('is-fullscreen', on);
      const top = (tg?.safeAreaInset?.top ?? 0) + (tg?.contentSafeAreaInset?.top ?? 0);
      const bottom = (tg?.safeAreaInset?.bottom ?? 0) + (tg?.contentSafeAreaInset?.bottom ?? 0);
      root.style.setProperty('--dn-inset-top', `${top}px`);
      root.style.setProperty('--dn-inset-bottom', `${bottom}px`);
    };
    const sync = () => {
      applyInsets();
      if (!tg?.isFullscreen && useStore.getState().settings.fullscreen) patchSettings({ fullscreen: false });
    };
    applyInsets();
    const offSafe = onTelegramEvent('safeAreaChanged', applyInsets);
    const offContentSafe = onTelegramEvent('contentSafeAreaChanged', applyInsets);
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
      offSafe();
      offContentSafe();
    };
  }, [patchSettings]);

  useEffect(() => {
    setFullscreen(wanted);
  }, [wanted]);
}
