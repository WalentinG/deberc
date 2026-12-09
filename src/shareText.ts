// Текст для «Поделиться»: итог партии и (для записки) короткие строки по сдачам.
// Чистая функция: очки не считает сама, а берёт из computeMatch.

import { computeMatch } from './domain/scoring';
import type { Match } from './domain/types';
import { handsCount, presetName } from './format';
import { t } from './i18n';

export interface ShareOptions {
  /** Добавить строки по сдачам (вариант «Поделиться запиской»). Без них — только итог. */
  hands?: boolean;
}

/**
 * Пример:
 *   Мы 324 : 0 Вы
 *   Победа «Мы» · 2 сдачи · Клабор до 301
 *
 *   1. 162 : 0
 *   2. 324 : 0 · лыжа Вы
 */
export function matchShareText(match: Match, options: ShareOptions = {}): string {
  const state = computeMatch(match);
  const { teams, rules } = match;
  const status =
    match.finishedAt === null
      ? t('Партия идёт')
      : state.winner
        ? t(`Победа «${teams[state.winner].name}»`)
        : t('Партия завершена');
  const lines = [
    `${teams.A.name} ${state.totals.A} : ${state.totals.B} ${teams.B.name}`,
    [status, handsCount(match.hands.length), `${presetName(rules)} ${t('до')} ${rules.target}`].join(' · '),
  ];
  if (state.hanging) lines.push(`${t('висяк')} ${teams[state.hanging.team].name} ${state.hanging.points}`);

  if (options.hands && state.rows.length > 0) {
    lines.push('');
    if (state.start.A !== 0 || state.start.B !== 0) lines.push(`${t('начало')} ${state.start.A} : ${state.start.B}`);
    state.rows.forEach((row, i) => {
      const input = match.hands[i]!.input;
      const { outcome } = row.result;
      const notes: string[] = [];
      if (outcome === 'bait') notes.push(`${t('Б')}${row.baitNo ?? ''} ${teams[row.playing].name}`);
      if (outcome === 'hanging') notes.push(`${t('висяк')} ${teams[row.playing].name}`);
      if (outcome === 'closed') notes.push(t('Партия!'));
      if (outcome !== 'penalty' && input.ski) notes.push(`${t('лыжа')} ${teams[input.ski].name}`);
      if (input.penalty) notes.push(`${t('штраф')} ${teams[input.penalty.team].name} −${input.penalty.points}`);
      if (outcome === 'penalty') notes.push(t('пересдача'));
      lines.push([`${i + 1}. ${row.totals.A} : ${row.totals.B}`, ...notes].join(' · '));
    });
  }
  return lines.join('\n');
}
