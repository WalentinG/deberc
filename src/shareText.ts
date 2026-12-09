// Текст для «Поделиться»: итог партии и (для записки) короткие строки по сдачам.
// Чистая функция: очки не считает сама, а берёт из computeMatch.

import { achievementDef, achievements } from './domain/achievements';
import { computeMatch } from './domain/scoring';
import { settlement } from './domain/stake';
import { matchStats } from './domain/stats';
import type { ScoresheetRow } from './domain/scoring';
import type { HandInput, Match, Team, TeamId } from './domain/types';
import { baitsCount, bellasCount, handsCount, presetName, settlementText, terzesCount } from './format';
import { t } from './i18n';

export interface ShareOptions {
  /** Добавить строки по сдачам (вариант «Поделиться запиской»). Без них — только итог. */
  hands?: boolean;
}

/** Пометки сдачи словами: «Б1 Мы», «висяк Мы», «Партия!», «лыжа Вы», «штраф Мы −100», «пересдача». */
export function handNotes(row: ScoresheetRow, input: HandInput, teams: Record<TeamId, Team>): string[] {
  const { outcome } = row.result;
  const notes: string[] = [];
  if (outcome === 'bait') notes.push(`${t('Б')}${row.baitNo ?? ''} ${teams[row.playing].name}`);
  if (outcome === 'hanging') notes.push(`${t('висяк')} ${teams[row.playing].name}`);
  if (outcome === 'closed') notes.push(t('Партия!'));
  if (outcome !== 'penalty' && input.ski) notes.push(`${t('лыжа')} ${teams[input.ski].name}`);
  if (input.penalty) notes.push(`${t('штраф')} ${teams[input.penalty.team].name} −${input.penalty.points}`);
  if (outcome === 'penalty') notes.push(t('пересдача'));
  return notes;
}

/**
 * Пример:
 *   Мы 324 : 0 Вы
 *   Победа «Мы» · 2 сдачи · Клабор до 301
 *   расчёт: Вы → Мы: 64 грн (по 32 грн с игрока)        — если играли на интерес
 *   Мы: 1 терц, за слово 20
 *   ачивки Мы: Всухую, Лыжники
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
  // Расчёт — сразу под итогом: кто кому сколько должен (только законченная партия с победителем).
  const settled = settlement(match, state);
  if (settled && match.stake) {
    const text = settlementText(settled, match.stake, teams);
    lines.push(`${t('расчёт')}: ${text.main} (${text.perPlayer})`);
  }
  if (state.hanging) lines.push(`${t('висяк')} ${teams[state.hanging.team].name} ${state.hanging.points}`);
  // Статистика — по короткой строке на пару, только для законченной партии (победители первыми):
  // «Мы: 2 бэйта, 5 терцев, 1 белла, за слово 140».
  if (match.finishedAt !== null && match.hands.length > 0) {
    const stats = matchStats(match, state);
    const order = state.winner === 'B' ? (['B', 'A'] as const) : (['A', 'B'] as const);
    for (const team of order) {
      const s = stats.teams[team];
      // Нули не пишем — текст остаётся коротким; у пары без событий строки нет.
      const facts = [
        s.baits > 0 ? baitsCount(s.baits) : '',
        s.terzes > 0 ? terzesCount(s.terzes) : '',
        s.bellas > 0 ? bellasCount(s.bellas) : '',
        s.wordPoints > 0 ? `${t('за слово')} ${s.wordPoints}` : '',
      ].filter(Boolean);
      if (facts.length > 0) lines.push(`${teams[team].name}: ${facts.join(', ')}`);
    }
  }
  // Ачивки — по строке на пару, у которой они есть: «ачивки Мы: Марс, Лыжники».
  const earned = achievements(match);
  for (const team of ['A', 'B'] as const) {
    if (earned[team].length === 0) continue;
    lines.push(`${t('ачивки')} ${teams[team].name}: ${earned[team].map((id) => t(achievementDef(id).title)).join(', ')}`);
  }

  if (options.hands && state.rows.length > 0) {
    lines.push('');
    if (state.start.A !== 0 || state.start.B !== 0) lines.push(`${t('начало')} ${state.start.A} : ${state.start.B}`);
    state.rows.forEach((row, i) => {
      lines.push([`${i + 1}. ${row.totals.A} : ${row.totals.B}`, ...handNotes(row, match.hands[i]!.input, teams)].join(' · '));
    });
  }
  return lines.join('\n');
}
