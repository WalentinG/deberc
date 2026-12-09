// Действия с подтверждением, общие для нескольких экранов.

import { computeMatch } from './domain/scoring';
import type { Match } from './domain/types';
import { useStore } from './store';
import { APP_LINK } from './links';
import type { SeriesSummary } from './domain/series';
import { matchShareText, seriesShareText, type ShareOptions } from './shareText';
import { haptic, notify, shareViaTelegram } from './telegram';

/** Спрашивает подтверждение и удаляет партию. onDeleted — например, вернуться на главную. */
export function askDeleteMatch(match: Match, onDeleted?: () => void): void {
  const { totals } = computeMatch(match);
  const { A, B } = match.teams;
  useStore.getState().ask({
    title: 'Удалить партию?',
    text: match.hands.length === 0 ? 'Партия пустая.' : `${A.name} ${totals.A} : ${totals.B} ${B.name}. Это нельзя отменить.`,
    okLabel: 'Удалить',
    danger: true,
    onOk: () => {
      useStore.getState().deleteMatch(match.id);
      haptic.warning();
      onDeleted?.();
    },
  });
}

/**
 * Отправляет текст наружу: в Telegram — выбор чата; в браузере — системное «Поделиться»;
 * если нет ни того, ни другого — копирует в буфер и говорит «Скопировано».
 */
export async function shareText(text: string): Promise<void> {
  if (shareViaTelegram(text, APP_LINK)) return;
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      return;
    } catch (e) {
      // Человек сам закрыл окно «Поделиться» — это не ошибка.
      if ((e as { name?: string } | null)?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    notify('Скопировано');
  } catch {
    notify('Не получилось скопировать');
  }
}

/** «Поделиться запиской» (со сдачами) и «Поделиться в чат» (только итог). */
export function shareMatch(match: Match, options: ShareOptions = {}): Promise<void> {
  return shareText(matchShareText(match, options));
}

/** «Поделиться в чат» на экране серии: счёт по партиям и общий расчёт текстом. */
export function shareSeries(series: SeriesSummary): Promise<void> {
  return shareText(seriesShareText(series));
}

/** «Закончить серию»: спрашивает подтверждение. Партии и расчёт остаются, новые партии в серию больше не попадут. */
export function askCloseSeries(seriesId: string): void {
  useStore.getState().ask({
    title: 'Закончить серию?',
    text: 'Счёт и общий расчёт останутся в истории. Следующая партия начнёт новую серию.',
    okLabel: 'Закончить',
    onOk: () => {
      useStore.getState().closeSeries(seriesId);
      haptic.success();
    },
  });
}
