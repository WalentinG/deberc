// Рисовальщик «записки картинкой»: модель (imageModel.ts) → PNG на <canvas>, без внешних библиотек.
// Ничего не решает сам: что и где рисовать, сказано в модели; цвета и шрифты приходят из текущей темы.
// jsdom не умеет canvas, поэтому тесты экранов подменяют этот модуль целиком (vi.mock).

import { ICON_PATHS } from '../components/Icon';
import type { ThemeTokens } from '../themes/themes';
import type { FontRole, ImageItem, ShareImageModel, TextItem } from './imageModel';

export interface ImageStyle {
  tokens: ThemeTokens;
  /** CSS font-family для каждой роли шрифта. */
  fonts: Record<FontRole, string>;
}

/** Сколько ждём загрузки шрифта: дольше нельзя — «Поделиться» должно открыться сразу после нажатия. */
const FONT_WAIT_MS = 800;
/** Меньше этой доли кегль не уменьшаем — дальше текст обрезается с «…». */
const MIN_SHRINK = 0.6;

const fontOf = (item: Pick<TextItem, 'weight' | 'font'>, size: number, style: ImageStyle) =>
  `${item.weight} ${size}px ${style.fonts[item.font]}`;

/** Шрифты из настроек могут быть ещё не загружены (Google Fonts): просим браузер, но долго не ждём. */
async function fontsReady(model: ShareImageModel, style: ImageStyle): Promise<void> {
  if (!document.fonts?.load) return;
  const wanted = new Set(
    model.items.filter((i): i is TextItem => i.kind === 'text').map((i) => fontOf(i, 40, style)),
  );
  const loading = Promise.all([...wanted].map((f) => document.fonts.load(f, '0123456789 Мы'))).catch(() => undefined);
  await Promise.race([loading, new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS))]);
}

function drawText(ctx: CanvasRenderingContext2D, item: TextItem, style: ImageStyle): void {
  let size = item.size;
  let text = item.text;
  ctx.font = fontOf(item, size, style);
  const width = ctx.measureText(text).width;
  if (width > item.maxWidth) {
    size = Math.max(item.size * MIN_SHRINK, (item.size * item.maxWidth) / width);
    ctx.font = fontOf(item, size, style);
    // Уменьшили до предела, а всё равно не влезает — обрезаем.
    if (ctx.measureText(text).width > item.maxWidth + 0.5) {
      while (text.length > 1 && ctx.measureText(text.trimEnd() + '…').width > item.maxWidth) text = text.slice(0, -1);
      text = text.trimEnd() + '…';
    }
  }
  ctx.fillStyle = style.tokens[item.color];
  ctx.textAlign = item.align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, item.x, item.y);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawItem(ctx: CanvasRenderingContext2D, item: ImageItem, style: ImageStyle): void {
  const { tokens } = style;
  switch (item.kind) {
    case 'text':
      drawText(ctx, item, style);
      break;
    case 'rect':
      roundRect(ctx, item.x, item.y, item.w, item.h, item.radius);
      if (item.fill) {
        ctx.fillStyle = tokens[item.fill];
        ctx.fill();
      }
      if (item.stroke) {
        ctx.strokeStyle = tokens[item.stroke];
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      break;
    case 'line':
      ctx.strokeStyle = tokens[item.color];
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(item.x1, item.y1);
      ctx.lineTo(item.x2, item.y2);
      ctx.stroke();
      break;
    case 'icon': {
      // Те же контуры, что у иконок интерфейса (viewBox 24×24).
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.scale(item.size / 24, item.size / 24);
      ctx.strokeStyle = tokens[item.color];
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke(new Path2D(ICON_PATHS[item.icon]));
      ctx.restore();
      break;
    }
  }
}

/** Рисует модель и отдаёт PNG. Бросает ошибку, если canvas недоступен. */
export async function paintShareImage(model: ShareImageModel, style: ImageStyle): Promise<Blob> {
  await fontsReady(model, style);
  const canvas = document.createElement('canvas');
  canvas.width = model.width;
  canvas.height = model.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d is not available');
  ctx.fillStyle = style.tokens[model.background];
  ctx.fillRect(0, 0, model.width, model.height);
  for (const item of model.items) drawItem(ctx, item, style);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('canvas.toBlob returned null'))), 'image/png');
  });
}
