import { t } from '../i18n';
import { useStore } from '../store';

/**
 * Картинка на весь экран — запасной путь «Поделиться картинкой», когда системного «Поделиться» с файлами нет.
 * Обычный <img>: долгое нажатие открывает меню телефона «Сохранить / Поделиться».
 * Открывается через useStore.getState().showImage({...}).
 */
export function ImageViewer() {
  const image = useStore((s) => s.image);
  const close = useStore((s) => s.closeImage);
  if (!image) return null;

  return (
    <div className="image-viewer" role="dialog" aria-modal="true" aria-label={t('Записка картинкой')}>
      <div className="image-viewer__scroll">
        <img className="image-viewer__img" src={image.src} alt={image.alt} />
      </div>
      <div className="muted small center">{t('Нажмите и удерживайте, чтобы сохранить или переслать')}</div>
      <button className="btn btn--plain" autoFocus onClick={close}>
        {t('Закрыть')}
      </button>
    </div>
  );
}
