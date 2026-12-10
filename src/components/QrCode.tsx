import { useMemo } from 'react';
import { encodeQr } from '../share/qr';

/**
 * QR-код ссылки (SVG). Цвета — токены темы, но сканерам нужен контраст «тёмное на светлом»: в светлой схеме —
 * текст на карточке, в тёмной — наоборот, фон на цвете текста (класс qr--dark).
 */
export function QrCode({ text, size = 220, label }: { text: string; size?: number; label: string }) {
  const qr = useMemo(() => encodeQr(text), [text]);
  const quiet = 4;
  const n = qr.size + quiet * 2;
  // Один path на все тёмные модули — лёгкий SVG.
  const d = useMemo(() => {
    let out = '';
    qr.modules.forEach((row, y) => row.forEach((dark, x) => dark && (out += `M${x + quiet} ${y + quiet}h1v1h-1z`)));
    return out;
  }, [qr]);
  const dark = typeof document !== 'undefined' && document.documentElement.style.colorScheme === 'dark';
  return (
    <svg className={dark ? 'qr qr--dark' : 'qr'} role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" data-qr-text={text}>
      <rect width={n} height={n} className="qr__bg" />
      <path d={d} className="qr__fg" />
    </svg>
  );
}
