// Партии и сдачи, черновики новой партии и «Настроек партии», отмена/возврат сдачи, серии и круговые.
import { t } from '../i18n';
import { matchCreatedProps, matchFinishedProps, roundRobinProps } from '../analytics/matchProps';
import { track } from '../analytics/core';
import { TOMBSTONE_TTL } from '../cloud/merge';
import { applyMatchEdit, editedFields, matchEditOf, type MatchEdit } from '../domain/matchSettings';
import { pairName, roundRobinTemplate, type LayoutIndex, type RoundRobinMatchSetup, type RoundRobinSummary } from '../domain/roundRobin';
import { reopenSeries, resolveSeriesPrefs, type SeriesDraft, type SeriesStart } from '../domain/series';
import { stakeMode } from '../domain/stake';
import type { HandInput, Match, Rules, Stake, Team, TeamId } from '../domain/types';
import { rememberStake } from './settings';
import type { Slice } from './state';

/** Черновик новой партии. Живет в сторе, чтобы не теряться при переходе на «Правила» и обратно. */
/** Отмененные подряд сдачи одной партии (последняя отмененная — в конце). */
export interface UndoneHands {
  matchId: string;
  entries: {
    /** id отмененной сдачи. */
    id: string;
    input: HandInput;
    /** Была ли партия законченной до отмены — «Вернуть» восстановит как было. */
    finishedAt: number | null;
    /** Сдачи партии сразу после отмены: изменились (облако, другой телефон) — вернуть уже нельзя. */
    handIds: string[];
  }[];
}

/** Что вернет «Вернуть сдачу» (null — нечего): только если с отмены партия не менялась. */
export function canRedo(undone: UndoneHands | null, match: Pick<Match, 'id' | 'hands'> | undefined) {
  if (!undone || !match || undone.matchId !== match.id) return null;
  const entry = undone.entries[undone.entries.length - 1];
  if (!entry) return null;
  const ids = match.hands.map((h) => h.id);
  return ids.length === entry.handIds.length && ids.every((id, i) => id === entry.handIds[i]) ? entry : null;
}

export interface MatchDraft {
  /** Названия пар. Игроков у обычной партии больше не вписывают (поле убрали); у старых партий они могут остаться. */
  names: Record<TeamId, string>;
  rules: Rules;
  firstDealer: TeamId;
  /** Начальный счет; null — с нуля. */
  start?: Record<TeamId, number> | null;
  /** Расчет (игра на интерес); null — без расчета. */
  stake?: Stake | null;
  /** Реванш: id партии, после которой играем, — с ней новая партия может составить серию. */
  rematchOf?: string;
  /** Карточка «Серия»: что тронули руками (тумблер, «начать новую серию»). См. domain/series.ts: seriesChoice. */
  series?: SeriesDraft;
  /** С какой партии уже подставили правила и расчет продолжаемой серии — чтобы не подставлять поверх правок еще раз. */
  prefilledFrom?: string;
  /** Черновик «Новой круговой»: имена четырех игроков и первая пара (правила, расчет, кто сдает — общие поля выше). */
  roundRobin?: {
    players: string[];
    layout: LayoutIndex;
    userIds?: (number | null)[];
    /** «Порядок за столом» включен: кто где сидит (индексы игроков по часовой) и кто сдает первым. Нет — выключен. */
    seating?: { table: number[]; dealer: number };
  };
  /**
   * Игроки за столом обычной партии (только когда сервер настроен): 4 места — A1, A2, B1, B2 — с именем и,
   * если выбран по аватарке из «С кем играл», Telegram id. Нет — поле не показывали.
   */
  players?: { names: string[]; userIds: (number | null)[] };
  /** Партию вписывают игроками (4 имени, пары 1·2 и 3·4), а не названиями команд; тогда обязательна посадка. */
  playersMode?: boolean;
  /** Посадка партии игроками: места по часовой и кто сдает первым (индексы [A1, A2, B1, B2]). */
  seating?: { table: number[]; dealer: number };
}

const rematchPlayers = (m: Match) => [...m.teams.A.players, ...m.teams.B.players].map((n) => n.trim());
/** Названия пар для реванша. Название, собранное из имен («Вася·Петя»), не фиксируем — пересоберется, если игроков поменяют. */
function rematchNames(m: Match): Record<TeamId, string> {
  const players = rematchPlayers(m);
  const seatNames = players.map((n, i) => n || t(`Игрок ${i + 1}`));
  const auto = (team: TeamId) => {
    const at = team === 'A' ? 0 : 2;
    return Boolean(players[at] || players[at + 1]) && m.teams[team].name === pairName(seatNames, team === 'A' ? [0, 1] : [2, 3]);
  };
  return { A: auto('A') ? t('Мы') : m.teams.A.name, B: auto('B') ? t('Вы') : m.teams.B.name };
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/** Меняет партию и отмечает время изменения. */
const patchMatch = (matches: Match[], id: string, fn: (m: Match) => Match) =>
  matches.map((m) => (m.id === id ? { ...fn(m), updatedAt: Date.now() } : m));

/** Отметка «закончили» / «возобновили» круговую — во все ее партии (действует более поздняя). */
const stampRoundRobin = (matches: Match[], id: string, field: 'closedAt' | 'reopenedAt') => {
  // Строго позже прежних отметок — даже если нажали дважды в одну миллисекунду.
  const own = matches.filter((m) => m.roundRobin?.id === id);
  const now = Math.max(Date.now(), ...own.map((m) => Math.max(m.roundRobin?.closedAt ?? 0, m.roundRobin?.reopenedAt ?? 0) + 1));
  return matches.map((m) => (m.roundRobin?.id === id ? { ...m, roundRobin: { ...m.roundRobin, [field]: now }, updatedAt: now } : m));
};

export interface MatchesSlice {
  matches: Match[];
  /** Удаленные партии: id → когда удалили. Нужны, чтобы удаление дошло до облака и других устройств. */
  deleted: Record<string, number>;
  /** Черновик новой партии. Не сохраняется. */
  draft: MatchDraft | null;
  /** Черновик «Настроек партии» (правила правятся на отдельном экране). Не сохраняется. */
  matchEdit: MatchEdit | null;
  /**
   * Отмененные подряд сдачи (стрелка «Отменить» в записке) — их можно вернуть стрелкой «Вернуть».
   * Любая другая правка партии сбрасывает. Не сохраняется.
   */
  undone: UndoneHands | null;
  /** Начинает черновик: пустой или «реванш» — с командами и правилами прошлой партии. */
  startDraft(rematchOf?: Match): void;
  patchDraft(patch: Partial<MatchDraft>): void;
  /** «Настройки партии»: начать правку с текущих значений партии. */
  startMatchEdit(matchId: string): void;
  patchMatchEdit(patch: Partial<MatchEdit>): void;
  /** Сохранить «Настройки партии»: все пересчитается из сдач; в круговой расчет — во всех ее партиях. */
  applyMatchSettings(edit: MatchEdit): void;
  /** Черновик новой круговой: пустой или «Сыграть еще такую же» — те же игроки, правила и расчет. */
  startRoundRobinDraft(from?: Pick<RoundRobinSummary, 'players' | 'rules' | 'stake' | 'userIds'>): void;

  createMatch(
    teams: Record<TeamId, Team>,
    rules: Rules,
    firstDealer: TeamId,
    start?: Record<TeamId, number> | null,
    stake?: Stake | null,
    /** Серия, в которую встает партия (см. domain/series.ts: seriesChoice); нет — партия сама по себе. */
    series?: SeriesStart | null,
    /** Партия игроками: посадка и кто сдает первым (см. Match.seating). */
    seating?: { table: number[]; dealer: number } | null,
  ): string;
  /** Партия круговой (первая или следующая) — см. domain/roundRobin.ts. Возвращает id партии. */
  createRoundRobinMatch(setup: RoundRobinMatchSetup): string;
  /** «Закончить круговую» / «Возобновить»: отметка во всех партиях круговой. */
  closeRoundRobin(id: string): void;
  reopenRoundRobin(id: string): void;
  /** «Закончить серию»: отметка во всех партиях серии — новые партии в нее больше не попадут. */
  closeSeries(seriesId: string): void;
  /** «Возобновить серию»: снимает закрытие, ставит отметку возобновления; другая идущая серия тех же пар закрывается. */
  reopenSeries(seriesId: string): void;
  /** Меняет или убирает (null) расчет партии. Заданный расчет запоминается как последний. */
  setStake(matchId: string, stake: Stake | null): void;
  addHand(matchId: string, input: HandInput): void;
  updateHand(matchId: string, handId: string, input: HandInput): void;
  removeHand(matchId: string, handId: string): void;
  /** «Отменить последнюю сдачу» из записки: убирает ее и запоминает — ее можно вернуть (redoHand). */
  undoHand(matchId: string): void;
  /** «Вернуть сдачу»: последнюю отмененную — обратно, как была (и законченность партии тоже). */
  redoHand(matchId: string): void;
  finishMatch(matchId: string): void;
  deleteMatch(matchId: string): void;
}

export const createMatches: Slice<MatchesSlice> = (set, get) => ({
  matches: [],
  deleted: {},
  draft: null,
  matchEdit: null,
  undone: null,
  startDraft: (rematchOf) => {
    track('match_draft_opened', { kind: rematchOf ? 'rematch' : 'new' });
    if (rematchOf) track('rematch', { series_continues: Boolean(rematchOf.seriesId) });
    set((s) => ({
      draft: rematchOf
        ? {
            names: rematchNames(rematchOf),
            rules: { ...rematchOf.rules },
            firstDealer: rematchOf.firstDealer,
            // Реванш — на тех же условиях. В новой партии расчет выключен, пока его не включат.
            stake: rematchOf.stake ? { ...rematchOf.stake } : null,
            rematchOf: rematchOf.id,
            // Те же игроки (выбранные по аватарке — тоже) и та же посадка.
            ...(rematchPlayers(rematchOf).some(Boolean)
              ? {
                  players: {
                    names: rematchPlayers(rematchOf),
                    userIds: [...(rematchOf.teams.A.userIds ?? [null, null]), ...(rematchOf.teams.B.userIds ?? [null, null])],
                  },
                }
              : {}),
            ...(rematchOf.seating ? { seating: { table: [...rematchOf.seating.table], dealer: rematchOf.seating.dealer } } : {}),
          }
        : { names: { A: t('Мы'), B: t('Вы') }, rules: { ...s.defaultRules }, firstDealer: 'A', stake: null },
    }));
  },
  startRoundRobinDraft: (from) => {
    track('match_draft_opened', { kind: from ? 'round_robin_again' : 'round_robin' });
    set((s) => {
      const tpl: ReturnType<typeof roundRobinTemplate> = from
        ? roundRobinTemplate(from)
        : { players: ['', '', '', ''], rules: { ...s.defaultRules }, stake: null };
      return {
        draft: {
          names: { A: '', B: '' },
          rules: tpl.rules,
          firstDealer: 'A',
          stake: tpl.stake,
          roundRobin: { players: tpl.players, layout: 0, ...(tpl.userIds ? { userIds: tpl.userIds } : {}) },
        },
      };
    });
  },
  patchDraft: (patch) => set((s) => ({ draft: s.draft ? { ...s.draft, ...patch } : s.draft })),
  startMatchEdit: (matchId) => {
    const match = get().matches.find((m) => m.id === matchId);
    set({ matchEdit: match ? matchEditOf(match) : null });
  },
  patchMatchEdit: (patch) => set((s) => ({ matchEdit: s.matchEdit ? { ...s.matchEdit, ...patch } : s.matchEdit })),
  applyMatchSettings: (edit) => {
    const match = get().matches.find((m) => m.id === edit.matchId);
    if (!match) return;
    const fields = editedFields(match, edit);
    if (fields.length === 0) return;
    track('match_settings_changed', {
      fields: fields.join(','),
      finished: match.finishedAt !== null,
      round_robin: Boolean(match.roundRobin),
    });
    set((s) => ({ matches: applyMatchEdit(s.matches, edit, Date.now()), undone: null, ...(fields.includes('stake') ? rememberStake(s, edit.stake) : {}) }));
  },
  createMatch: (teams, rules, firstDealer, start, stake, series, seating) => {
    const id = uid();
    const now = Date.now();
    const match: Match = { id, createdAt: now, teams, rules, firstDealer, hands: [], finishedAt: null, updatedAt: now };
    if (seating) match.seating = { table: [...seating.table], dealer: seating.dealer };
    if (start && (start.A !== 0 || start.B !== 0)) match.start = { ...start };
    if (stake) match.stake = { ...stake };
    set((s) => {
      let matches = s.matches;
      if (series?.kind === 'join') match.seriesId = series.seriesId;
      // Новая серия с этой партии — она первая.
      if (series?.kind === 'new') match.seriesId = uid();
      // Реванш (или новая партия) после партии без серии: серия начинается с нее — обе получают один новый seriesId.
      if (series?.kind === 'start' && matches.some((m) => m.id === series.withMatch && !m.seriesId)) {
        const seriesId = uid();
        match.seriesId = seriesId;
        matches = patchMatch(matches, series.withMatch, (m) => ({ ...m, seriesId }));
      }
      return { matches: [match, ...matches], ...rememberStake(s, stake) };
    });
    track('match_created', matchCreatedProps(match, get().draft, series));
    return id;
  },
  createRoundRobinMatch: (setup) => {
    const id = uid();
    const now = Date.now();
    const match: Match = {
      id,
      createdAt: now,
      teams: setup.teams,
      rules: { ...setup.rules },
      firstDealer: setup.firstDealer,
      hands: [],
      finishedAt: null,
      updatedAt: now,
      roundRobin: { ...setup.roundRobin },
    };
    if (setup.stake) match.stake = { ...setup.stake };
    const before = get().matches.filter((m) => m.roundRobin?.id === setup.roundRobin.id).length;
    set((s) => ({ matches: [match, ...s.matches], ...rememberStake(s, setup.stake) }));
    if (before === 0) track('round_robin_created', roundRobinProps(match));
    track('round_robin_match_created', { match_no: before + 1, seating: Array.isArray(setup.roundRobin.table) });
    return id;
  },
  closeRoundRobin: (id) => {
    track('round_robin_closed');
    set((s) => ({ matches: stampRoundRobin(s.matches, id, 'closedAt') }));
  },
  reopenRoundRobin: (id) => {
    track('round_robin_reopened');
    set((s) => ({ matches: stampRoundRobin(s.matches, id, 'reopenedAt') }));
  },
  closeSeries: (seriesId) => {
    track('series_closed');
    set((s) => {
      const now = Date.now();
      return { matches: s.matches.map((m) => (m.seriesId === seriesId ? { ...m, seriesClosedAt: now, updatedAt: now } : m)) };
    });
  },
  reopenSeries: (seriesId) => {
    track('series_reopened');
    set((s) => ({ matches: reopenSeries(s.matches, seriesId, Date.now(), resolveSeriesPrefs(s.settings).idleMs) }));
  },
  setStake: (matchId, stake) => {
    track('stake_changed', { on: Boolean(stake), mode: stake ? stakeMode(stake) : 'none' });
    set((s) => ({
      matches: patchMatch(s.matches, matchId, (m) => ({ ...m, stake: stake ? { ...stake } : null })),
      ...rememberStake(s, stake),
    }));
  },
  addHand: (matchId, input) =>
    set((s) => {
      const now = Date.now();
      return {
        matches: patchMatch(s.matches, matchId, (m) => ({
          ...m,
          hands: [...m.hands, { id: uid(), input, createdAt: now, updatedAt: now }],
        })),
        undone: null,
      };
    }),
  updateHand: (matchId, handId, input) =>
    set((s) => ({
      matches: patchMatch(s.matches, matchId, (m) => ({
        ...m,
        hands: m.hands.map((h) => (h.id === handId ? { ...h, input, updatedAt: Date.now() } : h)),
      })),
      undone: null,
    })),
  removeHand: (matchId, handId) =>
    set((s) => ({
      // Отмена сдачи снова открывает завершенную партию — можно исправить победную сдачу.
      matches: patchMatch(s.matches, matchId, (m) => ({
        ...m,
        hands: m.hands.filter((h) => h.id !== handId),
        finishedAt: null,
      })),
      undone: null,
    })),
  undoHand: (matchId) =>
    set((s) => {
      const match = s.matches.find((m) => m.id === matchId);
      const last = match?.hands[match.hands.length - 1];
      if (!match || !last) return {};
      const prev = s.undone?.matchId === matchId ? s.undone.entries : [];
      const hands = match.hands.slice(0, -1);
      return {
        // Отмена сдачи снова открывает завершенную партию — можно исправить победную сдачу.
        matches: patchMatch(s.matches, matchId, (m) => ({ ...m, hands, finishedAt: null })),
        undone: { matchId, entries: [...prev, { id: last.id, input: last.input, finishedAt: match.finishedAt, handIds: hands.map((h) => h.id) }] },
      };
    }),
  redoHand: (matchId) =>
    set((s) => {
      const match = s.matches.find((m) => m.id === matchId);
      const entry = canRedo(s.undone, match);
      if (!match || !entry || !s.undone) return {};
      const now = Date.now();
      // Новый id: прежний мог уже уйти в облако/на сервер как удаленный. В более ранних отменах — тоже новый.
      const id = uid();
      const entries = s.undone.entries.slice(0, -1).map((e) => ({ ...e, handIds: e.handIds.map((h) => (h === entry.id ? id : h)) }));
      return {
        matches: patchMatch(s.matches, matchId, (m) => ({
          ...m,
          hands: [...m.hands, { id, input: entry.input, createdAt: now, updatedAt: now }],
          finishedAt: entry.finishedAt,
        })),
        undone: entries.length > 0 ? { matchId, entries } : null,
      };
    }),
  finishMatch: (matchId) => {
    const match = get().matches.find((m) => m.id === matchId);
    set((s) => ({ matches: patchMatch(s.matches, matchId, (m) => ({ ...m, finishedAt: Date.now() })), undone: null }));
    if (match && match.finishedAt === null) track('match_finished', matchFinishedProps(match, Date.now()));
  },
  deleteMatch: (matchId) => {
    const match = get().matches.find((m) => m.id === matchId);
    if (match) track('match_deleted', { hands: match.hands.length, finished: match.finishedAt !== null });
    set((s) => ({
      matches: s.matches.filter((m) => m.id !== matchId),
      // Совсем старые отметки стираем, чтобы список не рос бесконечно.
      deleted: {
        ...Object.fromEntries(Object.entries(s.deleted).filter(([, at]) => Date.now() - at < TOMBSTONE_TTL)),
        [matchId]: Date.now(),
      },
    }));
  },
});

/** Игроки команды одной строкой: «Я, Дима». */
export function joinPlayers(team: Team): string {
  return team.players.filter(Boolean).join(', ');
}
