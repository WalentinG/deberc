// Действия с подтверждением, общие для нескольких экранов.

import { nextRoundRobinMatch, usesTable, type LayoutIndex, type RoundRobinSummary } from './domain/roundRobin';
import { computeMatch } from './domain/scoring';
import type { Match } from './domain/types';
import { reopenConflicts, resolveSeriesPrefs, seriesMatches } from './domain/series';
import { useStore } from './store';
import { APP_LINK } from './links';
import { tr } from './i18n';
import { matchShareText, type ShareOptions } from './shareText';
import { haptic, notify, shareViaTelegram } from './telegram';
import { track } from './analytics';
import type { ShareWhat } from './analytics/events';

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
 * Убирает из стека экраны, которые смотрят на удалённое (записка, итоги, ввод сдачи партии; экран серии или круговой):
 * остаёмся там, откуда пришли (история, главная). Пусто — главная.
 */
export function leaveDeleted(matchIds: readonly string[], groupId?: string): void {
  const gone = new Set(matchIds);
  useStore.setState((s) => {
    const stack = s.stack.filter((sc) => {
      if ('matchId' in sc && gone.has(sc.matchId)) return false;
      if (groupId && sc.name === 'series' && sc.seriesId === groupId) return false;
      if (groupId && sc.name === 'roundRobin' && sc.id === groupId) return false;
      return true;
    });
    return { stack: stack.length > 0 ? stack : [{ name: 'home' }] };
  });
}

/** Спрашивает подтверждение и удаляет серию или круговую целиком — все её партии. */
export function askDeleteGroup(kind: 'series' | 'roundRobin', groupId: string, title: string, matches: readonly Match[]): void {
  const count = matches.length;
  useStore.getState().ask({
    title: kind === 'series' ? 'Удалить серию?' : 'Удалить круговую?',
    text: `${title} · партий: ${count}. Все партии будут удалены — это нельзя отменить.`,
    okLabel: 'Удалить',
    danger: true,
    onOk: () => {
      const ids = matches.map((m) => m.id);
      for (const id of ids) useStore.getState().deleteMatch(id);
      haptic.warning();
      track('group_deleted', { kind: kind === 'series' ? 'series' : 'round_robin', matches: count });
      leaveDeleted(ids, groupId);
    },
  });
}

/**
 * Отправляет текст наружу: в Telegram — выбор чата; в браузере — системное «Поделиться»;
 * если нет ни того, ни другого — копирует в буфер и говорит «Скопировано».
 */
export async function shareText(text: string, what: ShareWhat = 'text'): Promise<void> {
  if (shareViaTelegram(text, APP_LINK)) {
    track('share', { what, method: 'telegram' });
    return;
  }
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      track('share', { what, method: 'system' });
      return;
    } catch (e) {
      // Человек сам закрыл окно «Поделиться» — это не ошибка.
      if ((e as { name?: string } | null)?.name === 'AbortError') {
        track('share', { what, method: 'cancelled' });
        return;
      }
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    track('share', { what, method: 'clipboard' });
    notify('Скопировано');
  } catch {
    track('share', { what, method: 'failed' });
    notify('Не получилось скопировать');
  }
}

/** «Поделиться приложением»: ссылка на мини-приложение в чат (в Telegram — выбор чата, по ссылке приложение открывается сразу). */
export function shareApp(): Promise<void> {
  const text = tr('Klabor — записка для счёта: очки, бэйты, кто ведёт и кто кому должен.');
  // В Telegram ссылка уходит отдельно (кнопкой-превью), в браузере — дописываем её в текст.
  if (shareViaTelegram(text, APP_LINK)) {
    track('share', { what: 'app', method: 'telegram' });
    return Promise.resolve();
  }
  return shareText(`${text}\n${APP_LINK}`, 'app');
}

/** «Поделиться запиской» (со сдачами) и «Поделиться в чат» (только итог). */
export function shareMatch(match: Match, options: ShareOptions = {}): Promise<void> {
  return shareText(matchShareText(match, options), 'match');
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
  // «Порядок за столом» в круговой включён — сначала рассаживаемся (пары новые) и выбираем, кто сдаёт.
  if (usesTable(summary)) {
    s.go({ name: 'roundRobinSeating', id: summary.id, layout });
    return;
  }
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
