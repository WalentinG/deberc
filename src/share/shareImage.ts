// «Поделиться картинкой»: записка (или итоги партии, или серия) одной картинкой PNG. Сервера нет, поэтому:
//  1) если устройство умеет делиться файлами — системное окно «Поделиться» (navigator.share);
//  2) иначе — картинка на весь экран: человек сам сохраняет или пересылает её долгим нажатием.
// Stories и shareMessage в Telegram требуют сервера — их здесь нет.

import { ledgerFontFamily, resolveLedgerView } from '../components/ledgerView';
import { resolveSeriesPrefs, type SeriesSummary } from '../domain/series';
import type { Match } from '../domain/types';
import { useStore } from '../store';
import { notify } from '../telegram';
import { activeTheme, currentTokens } from '../themes/themes';
import { endImageModel } from './endImage';
import { matchImageModel, type ShareImageModel } from './imageModel';
import { paintShareImage, type ImageStyle } from './paintImage';
import { seriesImageModel } from './seriesImage';
import { roundRobinImageModel } from './roundRobinImage';
import type { RoundRobinSummary } from '../domain/roundRobin';
import { track } from '../analytics';
import type { ShareWhat } from '../analytics/events';

export const IMAGE_FILE_NAME = 'deberts-notes.png';

/** Цвета и шрифты текущей темы: токены — те же, что на экране; шрифт цифр — как в записке (тема или «Вид записки»). */
function currentStyle(): ImageStyle {
  const body = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const s = useStore.getState();
  const num = ledgerFontFamily(resolveLedgerView(s.settings), activeTheme(s.themeId).fonts?.num);
  return { tokens: currentTokens(), fonts: { body, num: `${num}, ${body}` } };
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsDataURL(blob);
  });
}

/** Рисует записку партии (законченной или текущий счёт) и отдаёт картинку наружу. */
export function shareMatchImage(match: Match): Promise<void> {
  return shareImageModel(matchImageModel(match), 'match');
}

/** «Поделиться» на экране итогов: картинка как сам экран — итог, статистика пар, ачивки, расчёт, серия (без сдач). */
export function shareEndImage(match: Match, matches: readonly Match[]): Promise<void> {
  const settings = useStore.getState().settings;
  const { markStyle } = resolveLedgerView(settings);
  // Серии выключены в настройках — на картинке, как и на экране, блока «Серия» нет (seriesId в сторе не трогаем).
  const seriesOn = resolveSeriesPrefs(settings).enabled;
  const list = seriesOn ? matches : matches.map((m) => (m.seriesId ? { ...m, seriesId: undefined } : m));
  return shareImageModel(endImageModel(list.find((m) => m.id === match.id) ?? match, list, Date.now(), markStyle), 'end');
}

/** Итог серии (счёт по партиям, общий расчёт, партии) — одной картинкой. */
export function shareSeriesImage(series: SeriesSummary): Promise<void> {
  return shareImageModel(seriesImageModel(series), 'series');
}

/** Итог круговой (таблица игроков, «кто кому») — одной картинкой. */
export function shareRoundRobinImage(summary: RoundRobinSummary): Promise<void> {
  return shareImageModel(roundRobinImageModel(summary), 'round_robin');
}

async function shareImageModel(model: ShareImageModel, what: ShareWhat): Promise<void> {
  let blob: Blob;
  try {
    blob = await paintShareImage(model, currentStyle());
  } catch {
    track('share', { what, method: 'failed' });
    notify('Не получилось сделать картинку');
    return;
  }

  const file = new File([blob], IMAGE_FILE_NAME, { type: 'image/png' });
  if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      track('share', { what, method: 'system' });
      return;
    } catch (e) {
      // Человек сам закрыл окно «Поделиться» — это не ошибка.
      if ((e as { name?: string } | null)?.name === 'AbortError') {
        track('share', { what, method: 'cancelled' });
        return;
      }
      // Любая другая причина (запрет, сбой) — показываем картинку на экране.
    }
  }

  try {
    useStore.getState().showImage({ src: await toDataUrl(blob), alt: model.alt });
    track('share', { what, method: 'viewer' });
  } catch {
    track('share', { what, method: 'failed' });
    notify('Не получилось сделать картинку');
  }
}
