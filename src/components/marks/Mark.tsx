import { t } from '../../i18n';
import { ICONS, MARK_NAMES, MARK_TONES, type IconStyle, type MarkKind, type MarkStyle, type MarkTone } from './icons';

/** Тон тега в режиме «Словами»: красная рамка для плохого, мягкая подложка для остального. */
const WORD_DANGER: Partial<Record<MarkKind, true>> = { ski: true, bait: true, penalty: true };

interface MarkProps {
  kind: MarkKind;
  style: MarkStyle;
  /** Сколько раз (2 терца → «2×»). Значок рисуется один раз. */
  count?: number;
  /** Подпись после значка: номер бэйта, «−100». В режиме «Словами» заменяет название. */
  suffix?: string;
  /** Текст для режима «Словами» вместо названия по умолчанию. */
  word?: string;
}

/** Пометка в строке записки: значок выбранного набора или слово. */
export function Mark({ kind, style, count = 1, suffix, word }: MarkProps) {
  const name = MARK_NAMES[kind];
  const times = count > 1 ? `${count}×` : '';

  // «Без пометок»: оставляем только номер бэйта.
  if (style === 'none') {
    if (kind === 'bait') return <span className="tag tag--danger">{t(word ?? name)}</span>;
    // «Кто сдавал» включают отдельно в настройках — показываем и без пометок.
    if (kind === 'win' || kind === 'lose') return <span className="tag">{t(word ?? name)}</span>;
    return kind === 'dealer' ? <span className="tag">{t(word ?? name)}</span> : null;
  }

  if (style === 'words') {
    return (
      <span className={WORD_DANGER[kind] ? 'tag tag--danger' : 'tag'}>
        {times}
        {t(word ?? name)}
      </span>
    );
  }

  const tone: MarkTone = MARK_TONES[style][kind];
  // Переводим само название: целой строки «бэйт 1» в словаре нет.
  const label = `${count > 1 ? `${count} × ` : ''}${t(name)}${suffix ? ` ${suffix}` : ''}`;
  return (
    <span className={`mark mark--${tone}`} role="img" aria-label={label} title={label}>
      {times && <span className="mark__count">{times}</span>}
      <MarkIcon kind={kind} style={style} size={kind === 'win' ? 22 : 16} />
      {suffix && <span className="mark__suffix">{suffix}</span>}
    </span>
  );
}

/** Голый значок (для легенды и превью). */
export function MarkIcon({ kind, style, size }: { kind: MarkKind; style: IconStyle; size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={{ flex: 'none' }}
      // Значки — статичные строки из icons.ts, пользовательских данных в них нет.
      dangerouslySetInnerHTML={{ __html: ICONS[style][kind] }}
    />
  );
}
