// Действия с подтверждением, общие для нескольких экранов.

import { nextRoundRobinMatch, type LayoutIndex, type RoundRobinSummary } from './domain/roundRobin';
import { computeMatch } from './domain/scoring';
import type { Match } from './domain/types';
import { reopenConflicts, resolveSeriesPrefs, seriesMatches } from './domain/series';
import { useStore } from './store';
import { APP_LINK } from './links';
import { tr } from './i18n';
import { matchShareText, type ShareOptions } from './shareText';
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

/** «Поделиться приложением»: ссылка на мини-приложение в чат (в Telegram — выбор чата, по ссылке приложение открывается сразу). */
export function shareApp(): Promise<void> {
  const text = tr('Klabor — записка для счёта: очки, бэйты, кто ведёт и кто кому должен.');
  // В Telegram ссылка уходит отдельно (кнопкой-превью), в браузере — дописываем её в текст.
  if (shareViaTelegram(text, APP_LINK)) return Promise.resolve();
  return shareText(`${text}\n${APP_LINK}`);
}

/** «Поделиться запиской» (со сдачами) и «Поделиться в чат» (только итог). */
export function shareMatch(match: Match, options: ShareOptions = {}): Promise<void> {
  return shareText(matchShareText(match, options));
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

/**
 * «Возобновить серию» (закончилась вручную или сама): спрашивает подтверждение. Следующая партия этих пар продолжит её.
 * Если у этих пар идёт другая серия — она будет закончена (две идущие серии одних пар не нужны), об этом — в подтверждении.
 */
export function askReopenSeries(seriesId: string): void {
  const { matches, settings } = useStore.getState();
  const now = Date.now();
  const conflict = reopenConflicts(matches, seriesId, now, resolveSeriesPrefs(settings).idleMs)[0];
  const text = conflict
    ? `${tr('Следующая партия этих пар продолжит её.')} ${tr(
        `Идущая серия «${conflict.names[0]} — ${conflict.names[1]}» (партия ${seriesMatches(matches, conflict.id).length}) будет закончена.`,
      )}`
    : 'Следующая партия этих пар продолжит её.';
  useStore.getState().ask({
    title: 'Возобновить серию?',
    text,
    okLabel: 'Возобновить',
    onOk: () => {
      useStore.getState().reopenSeries(seriesId);
      haptic.success();
    },
  });
}

/** Следующая партия круговой с выбранной парой: сразу открывается её записка (правила и расчёт — те же). */
export function playNextRoundRobin(summary: RoundRobinSummary, layout: LayoutIndex): void {
  const s = useStore.getState();
  const id = s.createRoundRobinMatch(nextRoundRobinMatch(summary, layout));
  haptic.success();
  s.reset({ name: 'scoresheet', matchId: id });
}

/** «Закончить круговую»: с подтверждением. Партии и расчёт остаются; круговую можно возобновить. */
export function askCloseRoundRobin(id: string): void {
  useStore.getState().ask({
    title: 'Закончить круговую?',
    text: 'Таблица и расчёт останутся в истории. Круговую можно возобновить.',
    okLabel: 'Закончить',
    onOk: () => {
      useStore.getState().closeRoundRobin(id);
      haptic.success();
    },
  });
}
