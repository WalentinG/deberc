import { computeMatch } from './scoring';
import { teamOf } from './roundRobin';
import type { Match, Rules, Stake, TeamId } from './types';

/**
 * «Настройки партии» (из записки): что можно поменять у начатой или законченной партии.
 * Сдачи — события, всё остальное пересчитывается из них, поэтому правка правил или расчёта сразу
 * пересчитывает записку, статистику, ачивки и расчёт. В круговой правила (и цель) одни на всю круговую —
 * их здесь не меняют; расчёт круговой тоже общий — он меняется во всех её партиях.
 */
export interface MatchEdit {
  matchId: string;
  rules: Rules;
  firstDealer: TeamId;
  /** Круговая: кто из четырёх игроков сдаёт первым (индекс в players). */
  dealer?: number;
  start: Record<TeamId, number> | null;
  stake: Stake | null;
}

/** Черновик правки — из текущей партии. */
export function matchEditOf(match: Match): MatchEdit {
  return {
    matchId: match.id,
    rules: { ...match.rules },
    firstDealer: match.firstDealer,
    dealer: match.roundRobin
      ? (match.roundRobin.dealer ?? match.roundRobin.seats[match.firstDealer][0])
      : match.seating
        ? match.seating.dealer
        : undefined,
    start: match.start ? { ...match.start } : null,
    stake: match.stake ? { ...match.stake } : null,
  };
}

/** Партия с правками (для превью и сохранения). Круговая: правила не трогаем. */
export function withEdit(match: Match, edit: MatchEdit): Match {
  const rr = match.roundRobin;
  const dealer = rr && edit.dealer !== undefined ? edit.dealer : undefined;
  const next: Match = {
    ...match,
    rules: rr ? match.rules : { ...edit.rules },
    firstDealer: rr && dealer !== undefined ? teamOf(rr.seats, dealer) : edit.firstDealer,
    stake: edit.stake ? { ...edit.stake } : null,
  };
  if (rr && dealer !== undefined) next.roundRobin = { ...rr, dealer };
  // Партия игроками: кто сдаёт первым — игрок (его пара — firstDealer); посадку не меняем.
  if (!rr && match.seating && edit.dealer !== undefined) {
    next.seating = { ...match.seating, dealer: edit.dealer };
    next.firstDealer = edit.dealer < 2 ? 'A' : 'B';
  }
  if (edit.start && (edit.start.A > 0 || edit.start.B > 0)) next.start = { ...edit.start };
  else delete next.start;
  // Законченная партия, у которой по новым правилам победителя больше нет, — снова идёт (как после отмены сдачи).
  if (match.finishedAt !== null && computeMatch(match).winner !== null && computeMatch(next).winner === null) next.finishedAt = null;
  return next;
}

/** Что изменилось — для аналитики. */
export function editedFields(match: Match, edit: MatchEdit): string[] {
  const after = withEdit(match, edit);
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const out: string[] = [];
  if (match.rules.target !== after.rules.target) out.push('target');
  if (!same({ ...match.rules, target: 0 }, { ...after.rules, target: 0 })) out.push('rules');
  if (match.firstDealer !== after.firstDealer || match.roundRobin?.dealer !== after.roundRobin?.dealer || match.seating?.dealer !== after.seating?.dealer)
    out.push('dealer');
  if (!same(match.start, after.start)) out.push('start');
  if (!same(match.stake, after.stake)) out.push('stake');
  return out;
}

/**
 * Сохраняет правку: партия — с новыми правилами, сдающим, начальным счётом и расчётом;
 * в круговой расчёт меняется во всех её партиях. `now` — отметка изменения (для облака).
 */
export function applyMatchEdit(matches: Match[], edit: MatchEdit, now: number): Match[] {
  const match = matches.find((m) => m.id === edit.matchId);
  if (!match) return matches;
  const rrId = match.roundRobin?.id;
  return matches.map((m) => {
    if (m.id === match.id) return { ...withEdit(m, edit), updatedAt: now };
    if (rrId && m.roundRobin?.id === rrId) return { ...m, stake: edit.stake ? { ...edit.stake } : null, updatedAt: now };
    return m;
  });
}
