// Итоги партии: партия → что показать на экране «Партия окончена» и на картинке итогов.
// Чистая функция без React и canvas: экран (EndScreen) и картинка (share/endImage) раскладывают одно и то же.
// Очки не считаются заново — всё из computeMatch / matchStats / settlement / achievements / matchSeries.

import { achievementDef, achievements, type AchievementIcon, type AchievementId } from '../domain/achievements';
import { computeMatch } from '../domain/scoring';
import { matchSeries, type SeriesSummary } from '../domain/series';
import { settlement } from '../domain/stake';
import { matchStats, type TeamStats } from '../domain/stats';
import type { Match, TeamId } from '../domain/types';
import { duration, handsCount, seriesScore, seriesTotalText, settlementText, stakeSummary } from '../format';
import { t } from '../i18n';
import type { MarkKind } from './marks/icons';

/** Плитка статистики: значок + число + короткая подпись. */
export type EndTileKind = Extract<MarkKind, 'terz' | 'fifty' | 'hundred' | 'bella' | 'bait' | 'ski' | 'penalty'>;
/** Цвет плитки: комбинации — акцент, белла — золото, бэйты/лыжи/штрафы — мягкий красный. */
export type EndTileTone = 'accent' | 'warning' | 'danger';

export interface EndTile {
  kind: EndTileKind;
  /** «3», у штрафов — «−200». */
  value: string;
  /** «Терцы». */
  label: string;
  /** «штраф ×1» — у бэйтов, попавших под штраф. */
  note: string | null;
  tone: EndTileTone;
  /** У этой пары ноль — плитка приглушена (у соперников не ноль, поэтому она есть). */
  zero: boolean;
}

export interface EndAchievement {
  id: AchievementId;
  icon: AchievementIcon;
  title: string;
  description: string;
  /** Мягкая анти-ачивка («Три болта») — серым. */
  soft: boolean;
}

export interface EndTeam {
  team: TeamId;
  name: string;
  winner: boolean;
  /** «Сыграли игр 3 из 4». */
  played: { made: number; of: number; text: string };
  tiles: EndTile[];
  /** Очки «за слово» за партию. */
  wordPoints: number;
  /** Лучшая сдача: прибавка и номер сдачи с единицы. */
  best: { points: number; no: number } | null;
  achievements: EndAchievement[];
}

export interface EndSummary {
  names: Record<TeamId, string>;
  totals: Record<TeamId, number>;
  winner: TeamId | null;
  /** «Победа «Мы»» / «Партия завершена». */
  status: string;
  /** «Саша и Петя · 13 сдач · 1 ч 1 мин». */
  facts: string;
  /** Расчёт (если играли на интерес). settled — есть победитель и кто кому платит; иначе — условия. */
  settlement: { settled: boolean; main: string; lines: string[] } | null;
  /** Блок «Серия», если партия в серии. */
  series: { summary: SeriesSummary; no: number; label: string; score: string; totals: { main: string; perPlayer: string }[] } | null;
  /** Пары: победители первыми (без победителя — в порядке команд). */
  teams: EndTeam[];
}

interface TileDef {
  kind: EndTileKind;
  label: string;
  tone: EndTileTone;
  count: (s: TeamStats) => number;
}

/** Порядок плиток: сначала хорошее (комбинации, беллы), потом бэйты, лыжи, штрафы. */
const TILES: TileDef[] = [
  { kind: 'terz', label: 'Терцы', tone: 'accent', count: (s) => s.terzes },
  { kind: 'fifty', label: 'Полтины', tone: 'accent', count: (s) => s.fifties },
  { kind: 'hundred', label: 'Сотни', tone: 'accent', count: (s) => s.hundreds },
  { kind: 'bella', label: 'Беллы', tone: 'warning', count: (s) => s.bellas },
  { kind: 'bait', label: 'Бэйты', tone: 'danger', count: (s) => s.baits },
  { kind: 'ski', label: 'Лыжи', tone: 'danger', count: (s) => s.skis },
  { kind: 'penalty', label: 'Штрафы', tone: 'danger', count: (s) => s.penaltyPoints },
];

/** Бэйты видны всегда («0» — тоже новость); остальное — если есть хотя бы у одной пары. */
const ALWAYS: ReadonlySet<EndTileKind> = new Set(['bait']);

export function endSummary(match: Match, matches: readonly Match[], now: number): EndSummary {
  const state = computeMatch(match);
  const { teams } = match;
  const winner = state.winner;
  const stats = matchStats(match, state);
  const earned = achievements(match);
  const order: TeamId[] = winner === 'B' ? ['B', 'A'] : ['A', 'B'];

  const players = winner ? teams[winner].players.filter(Boolean).join(' и ') : '';
  const facts = [players, handsCount(match.hands.length), match.finishedAt !== null ? duration(match.finishedAt - match.createdAt) : '']
    .filter(Boolean)
    .join(' · ');

  const shown = TILES.filter((d) => ALWAYS.has(d.kind) || d.count(stats.teams.A) > 0 || d.count(stats.teams.B) > 0);

  const team = (id: TeamId): EndTeam => {
    const s = stats.teams[id];
    return {
      team: id,
      name: teams[id].name,
      winner: winner === id,
      played: { made: s.handsMade, of: s.handsPlayed, text: `${s.handsMade} ${t('из')} ${s.handsPlayed}` },
      tiles: shown.map((d) => {
        const n = d.count(s);
        return {
          kind: d.kind,
          value: d.kind === 'penalty' && n > 0 ? `−${n}` : String(n),
          label: t(d.label),
          note: d.kind === 'bait' && s.baitPenalties > 0 ? t(`штраф ×${s.baitPenalties}`) : null,
          tone: d.tone,
          zero: n === 0,
        };
      }),
      wordPoints: s.wordPoints,
      best: s.bestHand ? { points: s.bestHand.points, no: s.bestHand.index + 1 } : null,
      achievements: earned[id].map((a) => {
        const def = achievementDef(a);
        return { id: a, icon: def.icon ?? 'medal', title: t(def.title), description: t(def.description), soft: def.tone === 'soft' };
      }),
    };
  };

  let settled: EndSummary['settlement'] = null;
  if (match.stake) {
    const s = settlement(match, state);
    if (s) {
      const text = settlementText(s, match.stake, teams);
      settled = { settled: true, main: text.main, lines: [text.breakdown, text.perPlayer] };
    } else {
      settled = { settled: false, main: t('Победителя нет — рассчитываться не за что'), lines: [stakeSummary(match.stake)] };
    }
  }

  const inSeries = matchSeries(matches, match, now);

  return {
    names: { A: teams.A.name, B: teams.B.name },
    totals: { ...state.totals },
    winner,
    status: winner ? t(`Победа «${teams[winner].name}»`) : t('Партия завершена'),
    facts,
    settlement: settled,
    series: inSeries && {
      summary: inSeries.series,
      no: inSeries.no,
      label: t(`Серия · партия ${inSeries.no}`),
      score: seriesScore(inSeries.series),
      totals: inSeries.series.totals.map((total) => seriesTotalText(total, inSeries.series.names)),
    },
    teams: order.map(team),
  };
}
