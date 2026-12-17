// @vitest-environment happy-dom
import { EMPTY_SHARED } from './api/shareModel';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveLedgerView } from './components/ledgerView';
import { DEFAULT_PRESET } from './domain/rules';
import { computeMatch } from './domain/scoring';
import { matchSeries, seriesSummary } from './domain/series';
import { settlement } from './domain/stake';
import { joinPlayers, useStore } from './store';
import { input, klabor, rulesWith, stakeByMatch, stakeWith } from './test/builders';
import { resetStore } from './test/store';
import { defaultSettings, setting } from './store/appSettings';
import { knownSchemeMode } from './themes/themes';

const STORAGE_KEY = 'deberts-notes';
const teams = () => ({
  A: { name: 'Мы', players: ['Я', 'Дима'] as [string, string] },
  B: { name: 'Вы', players: ['', ''] as [string, string] },
});
const store = () => useStore.getState();

beforeEach(resetStore);

describe('значения по умолчанию', () => {
  it('настройки, тема, правила, стартовый экран', () => {
    const s = store();
    expect(s.settings).toEqual({
      haptics: true,
      confirmUndo: false,
      wordInput: 'game',
      markStyle: 'playful',
      newestFirst: true,
      ledgerFormat: 'rounds',
      ledgerFont: 'neucha',
      ledgerAlign: 'inward',
      dealerStyle: 'number',
      fullscreen: true,
      keepAwake: true,
      seriesEnabled: false,
      analytics: false,
      colorScheme: 'auto',
      themeReset: 1,
      showNextDealer: true,
      nextDealerReset: 1,
      settingsReset: 1,
    });
    // Тема по умолчанию — «Как в Telegram».
    expect(s.themeId).toBe('telegram');
    expect(s.defaultRules).toEqual(DEFAULT_PRESET.rules);
    expect(s.defaultRules).not.toBe(DEFAULT_PRESET.rules);
    expect(s.matches).toEqual([]);
    expect(s.stack).toEqual([{ name: 'home' }]);
    expect(s.draft).toBeNull();
    expect(s.confirm).toBeNull();
  });
});

describe('навигация', () => {
  it('go / back / reset / goHome', () => {
    store().go({ name: 'settings' });
    store().go({ name: 'appearance' });
    expect(store().stack.map((x) => x.name)).toEqual(['home', 'settings', 'appearance']);
    store().back();
    expect(store().stack.map((x) => x.name)).toEqual(['home', 'settings']);
    store().reset({ name: 'history' });
    expect(store().stack.map((x) => x.name)).toEqual(['home', 'history']);
    store().goHome();
    expect(store().stack).toEqual([{ name: 'home' }]);
  });

  it('назад с главной — остаемся на главной', () => {
    store().back();
    store().back();
    expect(store().stack).toEqual([{ name: 'home' }]);
  });
});

describe('черновик новой партии', () => {
  it('пустой черновик берет правила по умолчанию (копией)', () => {
    store().setDefaultRules(rulesWith({ target: 501, hundred: true }));
    store().startDraft();
    const d = store().draft!;
    expect(d.names).toEqual({ A: 'Мы', B: 'Вы' });
    expect(d.firstDealer).toBe('A');
    expect(d.rules).toEqual(rulesWith({ target: 501, hundred: true }));
    expect(d.rules).not.toBe(store().defaultRules);
  });

  it('реванш: команды, правила, сдающий и игроки — из прошлой партии', () => {
    const id = store().createMatch({ A: { name: 'Одесса', players: ['Я', 'Дима'] }, B: { name: 'Киев', players: ['Аня', ''] } }, rulesWith({ target: 301 }), 'B');
    store().startDraft(store().matches.find((m) => m.id === id));
    expect(store().draft).toEqual({
      names: { A: 'Одесса', B: 'Киев' },
      rules: rulesWith({ target: 301 }),
      firstDealer: 'B',
      stake: null,
      rematchOf: id,
      players: { names: ['Я', 'Дима', 'Аня', ''], userIds: [null, null, null, null] },
    });
  });

  it('реванш партии «игроками»: посадка та же, а название, собранное из имен, не фиксируется', () => {
    const id = store().createMatch(
      { A: { name: 'Валик·Петя', players: ['Валик', 'Петя'] }, B: { name: 'Одесса', players: ['Костя', 'Саша'] } },
      rulesWith({ target: 301 }),
      'B',
      null,
      null,
      undefined,
      { table: [0, 2, 1, 3], dealer: 2 },
    );
    store().startDraft(store().matches.find((m) => m.id === id));
    expect(store().draft).toMatchObject({ names: { A: 'Мы', B: 'Одесса' }, seating: { table: [0, 2, 1, 3], dealer: 2 } });
  });

  it('расчет: новая партия — без него, даже если раньше играли на интерес; реванш — на тех же условиях (копией)', () => {
    const stake = stakeWith({ amount: 5, perPoints: 100 });
    const id = store().createMatch(teams(), klabor, 'A', null, stake);
    store().startDraft();
    expect(store().draft!.stake).toBeNull();
    const played = store().matches.find((m) => m.id === id)!;
    store().startDraft(played);
    expect(store().draft!.stake).toEqual(stake);
    expect(store().draft!.stake).not.toBe(played.stake);
  });

  it('patchDraft меняет только переданное; без черновика ничего не делает', () => {
    store().patchDraft({ firstDealer: 'B' });
    expect(store().draft).toBeNull();
    store().startDraft();
    store().patchDraft({ firstDealer: 'B' });
    expect(store().draft!.firstDealer).toBe('B');
    expect(store().draft!.names).toEqual({ A: 'Мы', B: 'Вы' });
  });
});

describe('партии и сдачи', () => {
  it('новая партия встает первой в списке', () => {
    const first = store().createMatch(teams(), klabor, 'A');
    const second = store().createMatch(teams(), klabor, 'B');
    expect(first).not.toBe(second);
    expect(store().matches.map((m) => m.id)).toEqual([second, first]);
    expect(store().matches[0]).toMatchObject({ hands: [], finishedAt: null, firstDealer: 'B' });
  });

  it.each([
    { start: undefined, saved: undefined },
    { start: null, saved: undefined },
    { start: { A: 0, B: 0 }, saved: undefined },
    { start: { A: 900, B: 400 }, saved: { A: 900, B: 400 } },
    { start: { A: 0, B: 62 }, saved: { A: 0, B: 62 } },
  ])('начальный счет $start сохраняется как $saved (нулевой — не хранится)', ({ start, saved }) => {
    const id = store().createMatch(teams(), klabor, 'A', start);
    const m = store().matches.find((x) => x.id === id)!;
    expect(m.start).toEqual(saved);
    if (start && saved) expect(m.start).not.toBe(start);
    expect(computeMatch(m).totals).toEqual(saved ?? { A: 0, B: 0 });
  });

  it('у сдачи стабильный id и время записи; исправление двигает updatedAt, id остается', () => {
    vi.useFakeTimers({ now: 1_000 });
    try {
      const a = store().createMatch(teams(), klabor, 'A');
      store().addHand(a, input({ cardsA: 100 }));
      const h = store().matches[0]!.hands[0]!;
      expect(h).toMatchObject({ createdAt: 1_000, updatedAt: 1_000 });
      vi.setSystemTime(5_000);
      store().updateHand(a, h.id, input({ cardsA: 60 }));
      expect(store().matches[0]!.hands[0]).toMatchObject({ id: h.id, createdAt: 1_000, updatedAt: 5_000 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('сдачи: добавить, исправить, удалить — только в своей партии', () => {
    const a = store().createMatch(teams(), klabor, 'A');
    const b = store().createMatch(teams(), klabor, 'A');
    const get = (id: string) => store().matches.find((m) => m.id === id)!;

    store().addHand(a, input({ cardsA: 100 }));
    store().addHand(a, input({ cardsA: 50 }));
    expect(get(a).hands).toHaveLength(2);
    expect(get(b).hands).toHaveLength(0);
    expect(new Set(get(a).hands.map((h) => h.id)).size).toBe(2);

    const [h1, h2] = get(a).hands;
    store().updateHand(a, h2!.id, input({ cardsA: 120 }));
    expect(get(a).hands.map((h) => h.input.cardsA)).toEqual([100, 120]);
    expect(get(a).hands[1]!.id).toBe(h2!.id);
    expect(computeMatch(get(a)).totals).toEqual({ A: 220, B: 104 });

    store().removeHand(a, h1!.id);
    expect(get(a).hands.map((h) => h.id)).toEqual([h2!.id]);

    store().removeHand(b, h2!.id); // чужая сдача — ничего не меняется
    expect(get(a).hands).toHaveLength(1);
  });

  it('удаление сдачи снова открывает завершенную партию', () => {
    const a = store().createMatch(teams(), klabor, 'A');
    store().addHand(a, input());
    store().addHand(a, input());
    store().finishMatch(a);
    const last = store().matches[0]!.hands[1]!;
    store().removeHand(a, last.id);
    expect(store().matches[0]).toMatchObject({ finishedAt: null });
    expect(store().matches[0]!.hands).toHaveLength(1);
  });

  it('завершить и удалить партию', () => {
    const a = store().createMatch(teams(), klabor, 'A');
    const b = store().createMatch(teams(), klabor, 'A');
    store().finishMatch(a);
    expect(store().matches.find((m) => m.id === a)!.finishedAt).toBeTypeOf('number');
    expect(store().matches.find((m) => m.id === b)!.finishedAt).toBeNull();
    store().deleteMatch(a);
    expect(store().matches.map((m) => m.id)).toEqual([b]);
    store().deleteMatch('нет такой');
    expect(store().matches).toHaveLength(1);
  });

  describe('расчет', () => {
    it('партия без расчета: поля нет, последний расчет не трогаем', () => {
      store().createMatch(teams(), klabor, 'A');
      store().createMatch(teams(), klabor, 'A', null, null);
      expect(store().matches.map((m) => 'stake' in m)).toEqual([false, false]);
      expect(store().settings.lastStake).toBeUndefined();
      expect(store().settingsAt).toBeUndefined();
    });

    it('партия с расчетом: он в партии (копией) и запомнен как последний — вместе с настройками', () => {
      const stake = stakeWith({ amount: 5, perPoints: 100, mars: 'bonus', marsBonus: 150 });
      const id = store().createMatch(teams(), klabor, 'A', null, stake);
      const created = store().matches.find((m) => m.id === id)!;
      expect(created.stake).toEqual(stake);
      expect(created.stake).not.toBe(stake);
      expect(store().settings.lastStake).toEqual(stake);
      expect(store().settings.haptics).toBe(true);
      expect(store().settingsAt).toBeGreaterThan(0);
      // Следующая партия без расчета последний не стирает.
      store().createMatch(teams(), klabor, 'A');
      expect(store().settings.lastStake).toEqual(stake);
    });

    it('setStake: добавить, изменить и убрать расчет идущей партии', () => {
      const id = store().createMatch(teams(), klabor, 'A');
      const other = store().createMatch(teams(), klabor, 'A');
      const stakeOf = (matchId: string) => store().matches.find((m) => m.id === matchId)!.stake;
      store().setStake(id, stakeWith());
      expect(stakeOf(id)).toEqual(stakeWith());
      expect(store().settings.lastStake).toEqual(stakeWith());
      store().setStake(id, stakeWith({ mars: 'none' }));
      expect(stakeOf(id)!.mars).toBe('none');
      store().setStake(id, null);
      expect(stakeOf(id)).toBeNull();
      expect(store().settings.lastStake).toEqual(stakeWith({ mars: 'none' }));
      expect(stakeOf(other)).toBeUndefined();
    });
  });

  it('настройки меняются по одной', () => {
    store().patchSettings({ ledgerFormat: 'paper' });
    store().patchSettings({ confirmUndo: true });
    expect(store().settings).toMatchObject({ ledgerFormat: 'paper', confirmUndo: true, haptics: true, markStyle: 'playful' });
    store().setTheme('newyear');
    expect(store().themeId).toBe('newyear');
  });

  it('окно подтверждения: ask / closeConfirm', () => {
    store().ask({ title: 'Удалить?', okLabel: 'Удалить', onOk: () => {} });
    expect(store().confirm?.title).toBe('Удалить?');
    store().closeConfirm();
    expect(store().confirm).toBeNull();
  });
});

describe('сохранение (localStorage)', () => {
  const saved = () => JSON.parse(localStorage.getItem(STORAGE_KEY)!) as { state: Record<string, unknown>; version: number };

  it('сохраняются партии, тема, настройки и правила — без навигации, черновика и окон', () => {
    store().createMatch(teams(), klabor, 'A');
    store().go({ name: 'settings' });
    store().startDraft();
    store().ask({ title: 't', okLabel: 'ok', onOk: () => {} });
    expect(Object.keys(saved().state).sort()).toEqual(['defaultRules', 'deleted', 'matches', 'people', 'settings', 'shared', 'themeId']);
    expect(saved().version).toBe(2);
  });

  /** Кладет в localStorage «старое» сохранение и перечитывает стор, как при запуске приложения. */
  /** Сохранение до разового сброса всех настроек (SETTINGS_RESET) — как есть, без отметки. */
  async function loadBeforeReset(state: Record<string, unknown>) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ state, version: 1 }));
    await useStore.persist.rehydrate();
  }
  /** То же, но с отметкой сброса: проверяем чтение старых полей, а не сам сброс. */
  async function loadSaved(state: Record<string, unknown>) {
    const marked = state.settings ? { ...state, settings: { settingsReset: 1, ...(state.settings as object) } } : state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ state: marked, version: 1 }));
    await useStore.persist.rehydrate();
  }

  it('сохранение версии 1: у сдач появляется updatedAt = время записи (синхронизация сдач)', async () => {
    const old = { id: 'old', createdAt: 1, teams: teams(), rules: klabor, firstDealer: 'A', finishedAt: null,
      hands: [{ id: 'h1', input: { playing: 'A', cardsA: 100, combos: { A: [], B: [] }, bella: null, ski: null }, createdAt: 77 }] };
    await loadSaved({ matches: [old] });
    expect(store().matches[0]!.hands[0]).toMatchObject({ id: 'h1', createdAt: 77, updatedAt: 77 });
    expect(saved().version).toBe(2);
  });

  it('старые настройки без новых полей: записка открывается с видом по умолчанию', async () => {
    // Так выглядели настройки до появления формата, значков, шрифта и клавиатуры.
    await loadSaved({ matches: [], themeId: 'telegram', settings: { haptics: false, confirmUndo: true } });
    const { settings } = store();
    expect(settings.haptics).toBe(false);
    expect(settings.confirmUndo).toBe(true);
    const view = resolveLedgerView(settings);
    expect([view.format, view.markStyle, view.font.id, view.paper]).toEqual(['stacked', 'playful', 'system', false]);
  });

  it('старые настройки без порядка, расположения и «кто сдавал»: новые снизу, слева, сдававшие не отмечены', async () => {
    await loadSaved({ settings: { haptics: true, confirmUndo: false, markStyle: 'line', ledgerFormat: 'side' } });
    expect(resolveLedgerView(store().settings)).toMatchObject({ newestFirst: false, align: 'left', dealerStyle: 'off', format: 'side', markStyle: 'line' });
  });

  it('светлая/темная схема: старое сохранение без поля и мусор — «Авто»; выбор сохраняется, «Сбросить настройки» — снова «Авто»', async () => {
    await loadSaved({ settings: { haptics: true, confirmUndo: false } });
    expect(store().settings.colorScheme).toBeUndefined();
    expect(knownSchemeMode(store().settings.colorScheme)).toBe('auto');
    await loadSaved({ settings: { haptics: true, confirmUndo: false, colorScheme: 'sepia' } as never });
    expect(knownSchemeMode(store().settings.colorScheme)).toBe('auto');

    store().patchSettings({ colorScheme: 'dark' });
    expect((saved().state.settings as { colorScheme?: string }).colorScheme).toBe('dark');
    await useStore.persist.rehydrate();
    expect(store().settings.colorScheme).toBe('dark');

    const before = store().settingsAt ?? 0;
    store().resetSettings();
    // Явное 'auto', а не «нет поля»: иначе сброс не дойдет через облако (там поля сливаются).
    expect(store().settings.colorScheme).toBe('auto');
    expect(store().settingsAt).toBeGreaterThanOrEqual(before);
  });

  it('старое сохранение с выключенным «сколько надо» (0.23–0.28) открывается: настройки больше нет, остальное цело', async () => {
    await loadSaved({ settings: { haptics: false, confirmUndo: false, showNeeded: false } as never });
    expect(store().settings.haptics).toBe(false);
  });

  it('тумблер «показывать, кто сдавал» из 0.12–0.13 читается как «значком»', async () => {
    await loadSaved({ settings: { haptics: true, confirmUndo: false, showDealer: true } });
    expect(resolveLedgerView(store().settings).dealerStyle).toBe('icon');
  });

  it('старое значение формата «inline» читается как формат по умолчанию', async () => {
    await loadSaved({ settings: { haptics: true, confirmUndo: false, ledgerFormat: 'inline', markStyle: 'fill' } });
    const view = resolveLedgerView(store().settings);
    expect(view.format).toBe('stacked');
    expect(view.markStyle).toBe('fill');
  });

  it('разовый сброс всех настроек: сохранение без settingsReset получает настройки нового игрока; язык, расчет, статистика и партии — как были', async () => {
    const before = Date.now();
    const lastStake = { amount: 5, perPoints: 10, mars: 'none', marsBonus: 0, currency: 'грн' };
    const old = { id: 'old', createdAt: 1, teams: teams(), rules: klabor, firstDealer: 'A', finishedAt: null, hands: [] };
    await loadBeforeReset({
      matches: [old],
      themeId: 'newyear',
      defaultRules: { ...klabor, target: 501 },
      settings: { haptics: false, confirmUndo: true, showKeypad: false, wordInput: 'combos', markStyle: 'line', ledgerFormat: 'paper', ledgerFont: 'mono',
        ledgerAlign: 'left', newestFirst: true, dealerStyle: 'off', fullscreen: false, keepAwake: false, voiceInput: true, seriesEnabled: true,
        colorScheme: 'dark', hiddenMarks: ['bella'], themeReset: 1, nextDealerReset: 1, language: 'uk', seenVersion: '0.80.0', lastStake, analytics: false },
      settingsAt: 5,
    });
    const s = store();
    expect(s.settings).toEqual({ ...defaultSettings(), language: 'uk', seenVersion: '0.80.0', lastStake, analytics: false });
    expect(s.themeId).toBe('telegram');
    expect(s.defaultRules).toEqual(DEFAULT_PRESET.rules);
    expect(s.matches.map((m) => m.id)).toEqual(['old']);
    // Время настроек — сейчас: старые настройки из облака сброс не перебьют.
    expect(s.settingsAt).toBeGreaterThanOrEqual(before);
    expect((saved().state.settings as { settingsReset?: number }).settingsReset).toBe(1);
  });

  it('сброс всех настроек — один раз: после него выбор игрока сохраняется', async () => {
    const settings = { ...defaultSettings(), wordInput: 'combos', markStyle: 'fill' };
    await loadBeforeReset({ themeId: 'newyear', settings, settingsAt: 5 });
    expect(store().settings).toEqual(settings);
    expect(store().themeId).toBe('newyear');
    expect(store().settingsAt).toBe(5);
  });

  it('кто уже играл, новый набор по умолчанию не получает: его вид записки и статистика — как были', async () => {
    const old = { ...defaultSettings(), ledgerFormat: 'stacked', ledgerAlign: 'center', newestFirst: undefined, analytics: undefined };
    await loadBeforeReset({ themeId: 'telegram', settings: old, settingsAt: 5 });
    expect(resolveLedgerView(store().settings)).toMatchObject({ format: 'stacked', align: 'center', newestFirst: false });
    expect(setting(store().settings, 'analytics')).toBe(true);
    expect(store().settingsAt).toBe(5);
  });

  it('разовый сброс темы: старое сохранение (без themeReset) получает тему по умолчанию, остальные настройки — как были', async () => {
    const before = Date.now();
    await loadSaved({ themeId: 'dark', settings: { haptics: false, confirmUndo: true, ledgerFormat: 'paper' }, settingsAt: 5 });
    expect(store().themeId).toBe('telegram');
    expect(store().settings).toMatchObject({ haptics: false, confirmUndo: true, ledgerFormat: 'paper', themeReset: 1 });
    // Время настроек — сейчас: старые настройки из облака тему не перебьют.
    expect(store().settingsAt).toBeGreaterThanOrEqual(before);
  });

  it('сброс темы — один раз: после него выбранная игроком тема сохраняется', async () => {
    await loadSaved({ themeId: 'telegram', settings: { haptics: true, confirmUndo: false, themeReset: 1, nextDealerReset: 1 }, settingsAt: 5 });
    expect(store().themeId).toBe('telegram');
    expect(store().settingsAt).toBe(5);
  });

  it('разовое включение «Кто сдает следующим»: у всех, кто выключал или не трогал, — включено; потом выбор сохраняется', async () => {
    await loadSaved({ themeId: 'telegram', settings: { haptics: true, confirmUndo: false, themeReset: 1, showNextDealer: false }, settingsAt: 5 });
    expect(store().settings).toMatchObject({ showNextDealer: true, nextDealerReset: 1 });
    expect(store().settingsAt).toBeGreaterThan(5);
    await loadSaved({ themeId: 'telegram', settings: { haptics: true, confirmUndo: false, themeReset: 1, showNextDealer: false, nextDealerReset: 1 }, settingsAt: 5 });
    expect(store().settings.showNextDealer).toBe(false);
  });

  it('сохранение без части разделов: недостающее — по умолчанию', async () => {
    await loadSaved({ themeId: 'newyear' });
    expect(store().themeId).toBe('newyear');
    expect(store().settings).toEqual(defaultSettings());
    expect(store().matches).toEqual([]);
    expect(store().defaultRules).toEqual(DEFAULT_PRESET.rules);
    expect(store().settings.haptics).toBe(true);
    expect(store().stack).toEqual([{ name: 'home' }]);
  });

  it('удаленная тема «Зеленое сукно» (felt) и неизвестная тема читаются как «Как в Telegram»', async () => {
    await loadSaved({ themeId: 'felt', settings: { haptics: false, confirmUndo: true, themeReset: 1 } });
    expect(store().themeId).toBe('telegram');
    expect(store().settings.haptics).toBe(false);
    await loadSaved({ themeId: 'neon' });
    expect(store().themeId).toBe('telegram');
    await loadSaved({ themeId: 42 });
    expect(store().themeId).toBe('telegram');
  });

  it('старая партия с правилами без новых полей считается с прежними умолчаниями', async () => {
    const oldRules = { target: 1001, baitPenaltyFrom: 3, baitPenalty: 100, skiPenalty: 100 };
    const hands = [
      { id: 'a', createdAt: 1, input: { playing: 'A', cardsA: 81, combos: { A: [], B: [] }, bella: null, ski: null } },
      { id: 'b', createdAt: 2, input: { playing: 'A', cardsA: 100, combos: { A: [], B: [] }, bella: null, ski: null } },
    ];
    await loadSaved({
      matches: [{ id: 'old', createdAt: 1, teams: teams(), rules: oldRules, firstDealer: 'A', hands, finishedAt: null }],
      defaultRules: oldRules,
    });
    const state = computeMatch(store().matches[0]!);
    // Висяк (режим carry по умолчанию) достался A во второй сдаче.
    expect(state.totals).toEqual({ A: 181, B: 143 });
    store().startDraft();
    expect(store().draft!.rules).toEqual(oldRules);
  });

  it('наследие: старая партия со сдачей «Партия!» (closing) и правилами «можно закрыть досрочно» — открывается и считается как раньше', async () => {
    // Досрочное закрытие убрали, но такие сдачи и правила могли остаться в сохранениях (и в облаке).
    const oldRules = { ...klabor, target: 301, allowClosing: true };
    const hands = [
      { id: 'a', createdAt: 1, input: { playing: 'A', cardsA: 162, combos: { A: [], B: [] }, bella: null, ski: null } },
      { id: 'b', createdAt: 2, input: { playing: 'A', cardsA: 100, combos: { A: [], B: [] }, bella: null, ski: null } },
      // Закрыли «Мы»: 19 в картах + терц — им 39, соперникам 0.
      { id: 'c', createdAt: 3, input: { playing: 'B', cardsA: 0, combos: { A: ['terz'], B: [] }, bella: null, ski: null, closing: { team: 'A', cards: 19 } } },
    ];
    await loadSaved({
      matches: [{ id: 'old', createdAt: 1, teams: teams(), rules: oldRules, firstDealer: 'A', hands, finishedAt: 4 }],
      defaultRules: { ...klabor, allowClosing: false },
      settings: { haptics: true, confirmUndo: false, hiddenMarks: ['terz', 'closing'] },
    });
    const old = store().matches[0]!;
    const state = computeMatch(old);
    expect(state.totals).toEqual({ A: 301, B: 62 });
    expect(state.winner).toBe('A');
    expect(state.rows[2]!.result.scored).toEqual({ A: 39, B: 0 });
    // Старая пометка «партия!» в скрытых пометках просто пропадает.
    expect(resolveLedgerView(store().settings).hiddenMarks).toEqual(['terz']);
    // Новая партия по старым правилам по умолчанию создается без ошибок.
    store().startDraft();
    expect(store().draft!.rules.target).toBe(1001);
  });

  it('старая партия без расчета: открывается, рассчитываться не за что, реванш — без расчета', async () => {
    const hands = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: `h${n}`, createdAt: n, input: input({ cardsA: 162 }) }));
    await loadSaved({ matches: [{ id: 'old', createdAt: 1, teams: teams(), rules: klabor, firstDealer: 'A', hands, finishedAt: 9 }] });
    const old = store().matches[0]!;
    expect(computeMatch(old).winner).toBe('A');
    expect(old.stake).toBeUndefined();
    expect(settlement(old)).toBeNull();
    expect(store().settings.lastStake).toBeUndefined();
    store().startDraft(old);
    expect(store().draft!.stake).toBeNull();
  });

  it('старый расчет без поля способа (и в партии, и «последний») — это «за очки»: считается как раньше, реванш — тоже', async () => {
    const hands = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: `h${n}`, createdAt: n, input: input({ cardsA: 162 }) }));
    const oldStake = { amount: 1, perPoints: 10, mars: 'double', marsBonus: 100, currency: 'грн' };
    await loadSaved({
      matches: [{ id: 'old', createdAt: 1, teams: teams(), rules: klabor, firstDealer: 'A', hands, finishedAt: 9, stake: oldStake }],
      settings: { lastStake: oldStake },
    });
    const old = store().matches[0]!;
    expect(old.stake).toEqual(oldStake);
    // 1134 : 0 → 113 грн, марс ×2 → 226.
    expect(settlement(old)).toMatchObject({ mode: 'points', points: 1134, base: 113, total: 226 });
    expect(store().settings.lastStake).toEqual(oldStake);
    store().startDraft(old);
    expect(store().draft!.stake).toEqual(oldStake);
  });

  it('расчет «за партию» и последний способ переживают «перезапуск»', async () => {
    const stake = stakeByMatch({ matchAmount: 250 });
    store().createMatch(teams(), klabor, 'A', null, stake);
    const snapshot = saved().state;
    resetStore();
    await loadSaved(snapshot);
    expect(store().matches[0]!.stake).toEqual(stake);
    expect(store().settings.lastStake).toEqual(stake);
    store().startDraft(store().matches[0]!);
    expect(store().draft!.stake).toEqual(stake);
  });

  it('расчет партии и последний расчет переживают «перезапуск»', async () => {
    const stake = stakeWith({ amount: 2, currency: '$' });
    store().createMatch(teams(), klabor, 'A', null, stake);
    const snapshot = saved().state;
    resetStore();
    await loadSaved(snapshot);
    expect(store().matches[0]!.stake).toEqual(stake);
    expect(store().settings.lastStake).toEqual(stake);
  });

  it('старое сохранение без отметок для облака (updatedAt, deleted, settingsAt) открывается как раньше', async () => {
    await loadSaved({ matches: [{ id: 'old', createdAt: 1, teams: teams(), rules: klabor, firstDealer: 'A', hands: [], finishedAt: null }] });
    expect(store().deleted).toEqual({});
    expect(store().settingsAt).toBeUndefined();
    expect(store().matches[0]!.updatedAt).toBeUndefined();
    store().addHand('old', input());
    expect(store().matches[0]!.updatedAt).toBeGreaterThan(1);
  });

  it('старое сохранение без общего доступа (shared, people, userIds игроков) открывается: все пусто, партии — свои', async () => {
    await loadSaved({ matches: [{ id: 'old', createdAt: 1, teams: teams(), rules: klabor, firstDealer: 'A', hands: [], finishedAt: null }] });
    expect(store().shared).toEqual(EMPTY_SHARED);
    expect(store().people).toEqual({ userId: null, list: [] });
    expect(store().matches[0]!.teams.A.userIds).toBeUndefined();
  });

  it('реванш переносит игроков за столом, выбранных по аватарке', () => {
    const id = store().createMatch(
      { A: { name: 'Мы', players: ['Я', 'Боб'], userIds: [1, 2] }, B: { name: 'Вы', players: ['', ''] } },
      klabor,
      'A',
    );
    store().startDraft(store().matches.find((m) => m.id === id));
    expect(store().draft!.players).toEqual({ names: ['Я', 'Боб', '', ''], userIds: [1, 2, null, null] });
  });

  it('изменения переживают «перезапуск»', async () => {
    const id = store().createMatch(teams(), rulesWith({ target: 501 }), 'B');
    store().addHand(id, input({ cardsA: 100 }));
    store().patchSettings({ ledgerFormat: 'symbols', ledgerFont: 'mono' });
    store().setTheme('newyear');
    const snapshot = localStorage.getItem(STORAGE_KEY)!;

    resetStore();
    expect(store().matches).toEqual([]);
    localStorage.setItem(STORAGE_KEY, snapshot);
    await useStore.persist.rehydrate();

    expect(store().matches[0]).toMatchObject({ id, firstDealer: 'B', rules: { target: 501 } });
    expect(store().matches[0]!.hands).toHaveLength(1);
    expect(store().settings).toMatchObject({ ledgerFormat: 'symbols', ledgerFont: 'mono' });
    expect(store().themeId).toBe('newyear');
  });
});

describe('игроки команды (круговая и старые сохранения)', () => {
  it('joinPlayers пропускает пустых', () => {
    expect(joinPlayers({ name: 'Мы', players: ['Я', 'Дима'] })).toBe('Я, Дима');
    expect(joinPlayers({ name: 'Мы', players: ['', 'Дима'] })).toBe('Дима');
    expect(joinPlayers({ name: 'Мы', players: ['', ''] })).toBe('');
  });
});

describe('отметки для облака', () => {
  it('любая правка партии обновляет updatedAt', () => {
    const id = store().createMatch(teams(), klabor, 'A');
    const stamp = () => store().matches[0]!.updatedAt!;
    expect(stamp()).toBe(store().matches[0]!.createdAt);
    const touch = (change: () => void) => {
      useStore.setState({ matches: store().matches.map((m) => ({ ...m, updatedAt: 1 })) });
      change();
      expect(stamp()).toBeGreaterThan(1);
    };
    touch(() => store().addHand(id, input()));
    touch(() => store().updateHand(id, store().matches[0]!.hands[0]!.id, input({ cardsA: 90 })));
    touch(() => store().finishMatch(id));
    touch(() => store().removeHand(id, store().matches[0]!.hands[0]!.id));
  });

  it('правка одной партии не трогает другие', () => {
    const a = store().createMatch(teams(), klabor, 'A');
    const b = store().createMatch(teams(), klabor, 'A');
    const before = store().matches.find((m) => m.id === a)!;
    store().addHand(b, input());
    expect(store().matches.find((m) => m.id === a)).toBe(before);
  });

  it('удаление партии запоминается — чтобы дошло до облака', () => {
    const id = store().createMatch(teams(), klabor, 'A');
    store().deleteMatch(id);
    expect(store().matches).toEqual([]);
    expect(store().deleted[id]).toBeGreaterThan(0);
  });

  it('совсем старые отметки об удалении стираются при следующем удалении', () => {
    useStore.setState({ deleted: { ancient: 1, recent: Date.now() - 1000 } });
    const id = store().createMatch(teams(), klabor, 'A');
    store().deleteMatch(id);
    expect(Object.keys(store().deleted).sort()).toEqual([id, 'recent'].sort());
  });

  it('смена настроек, темы и правил по умолчанию отмечает время', () => {
    expect(store().settingsAt).toBeUndefined();
    for (const change of [() => store().patchSettings({ haptics: false }), () => store().setTheme('newyear'), () => store().setDefaultRules(rulesWith({ target: 501 }))]) {
      useStore.setState({ settingsAt: undefined });
      change();
      expect(store().settingsAt).toBeGreaterThan(0);
    }
  });
});

describe('серия партий', () => {
  const start = () => store().createMatch(teams(), klabor, 'A');
  const byId = (id: string) => store().matches.find((m) => m.id === id)!;

  it('партия сама по себе — без серии; новая партия без «продолжить» — тоже', () => {
    const first = start();
    const second = store().createMatch(teams(), klabor, 'A', null, null, null);
    expect(byId(first).seriesId).toBeUndefined();
    expect(byId(second).seriesId).toBeUndefined();
  });

  it('реванш после партии без серии: обе партии получают один новый seriesId — серия из двух', () => {
    const first = start();
    const second = store().createMatch(teams(), klabor, 'A', null, null, { kind: 'start', withMatch: first });
    const seriesId = byId(second).seriesId!;
    expect(seriesId).toBeTruthy();
    expect(byId(first).seriesId).toBe(seriesId);
    // Первая партия изменилась — отметка времени обновилась, чтобы изменение ушло в облако.
    expect(byId(first).updatedAt).toBeGreaterThanOrEqual(byId(first).createdAt);
    expect(seriesSummary(store().matches, seriesId, Date.now())!.matches.map((m) => m.id)).toEqual([first, second]);
  });

  it('следующая партия продолжает ту же серию', () => {
    const first = start();
    const second = store().createMatch(teams(), klabor, 'A', null, null, { kind: 'start', withMatch: first });
    const seriesId = byId(second).seriesId!;
    const third = store().createMatch(teams(), klabor, 'A', null, null, { kind: 'join', seriesId });
    expect(byId(third).seriesId).toBe(seriesId);
    expect(matchSeries(store().matches, byId(third), Date.now())!.no).toBe(3);
  });

  it('реванш после партии, которой уже нет или которая уже в серии, — новая партия остается без серии, чужую серию не трогаем', () => {
    const first = start();
    const second = store().createMatch(teams(), klabor, 'A', null, null, { kind: 'start', withMatch: first });
    const seriesId = byId(second).seriesId;
    const third = store().createMatch(teams(), klabor, 'A', null, null, { kind: 'start', withMatch: first });
    expect(byId(third).seriesId).toBeUndefined();
    expect(byId(first).seriesId).toBe(seriesId);
    const fourth = store().createMatch(teams(), klabor, 'A', null, null, { kind: 'start', withMatch: 'нет такой' });
    expect(byId(fourth).seriesId).toBeUndefined();
  });

  it('«Закончить серию»: отметка во всех партиях серии, остальные партии не тронуты; серия закрыта', () => {
    const first = start();
    const second = store().createMatch(teams(), klabor, 'A', null, null, { kind: 'start', withMatch: first });
    const alone = start();
    const seriesId = byId(second).seriesId!;
    const before = byId(alone);
    expect(seriesSummary(store().matches, seriesId, Date.now())!.closedAt).toBeNull();
    store().closeSeries(seriesId);
    const closedAt = byId(first).seriesClosedAt!;
    expect(closedAt).toBeGreaterThan(0);
    expect(byId(second).seriesClosedAt).toBe(closedAt);
    expect(byId(second).updatedAt).toBe(closedAt);
    expect(byId(alone)).toBe(before);
    expect(seriesSummary(store().matches, seriesId, Date.now())!.closedAt).toBe(closedAt);
  });

  it('удалили партию серии — серия считается без нее; удалили все — серии нет', () => {
    const first = start();
    const second = store().createMatch(teams(), klabor, 'A', null, null, { kind: 'start', withMatch: first });
    const seriesId = byId(second).seriesId!;
    store().deleteMatch(first);
    expect(seriesSummary(store().matches, seriesId, Date.now())!.matches.map((m) => m.id)).toEqual([second]);
    store().deleteMatch(second);
    expect(seriesSummary(store().matches, seriesId, Date.now())).toBeNull();
    expect(Object.keys(store().deleted).sort()).toEqual([first, second].sort());
  });

  it('серия переживает «перезапуск»; старое сохранение без серий открывается как раньше', async () => {
    const first = start();
    const second = store().createMatch(teams(), klabor, 'A', null, null, { kind: 'start', withMatch: first });
    const seriesId = byId(second).seriesId;
    const saved = localStorage.getItem(STORAGE_KEY)!;
    resetStore();
    localStorage.setItem(STORAGE_KEY, saved);
    await useStore.persist.rehydrate();
    expect(store().matches.map((m) => m.seriesId)).toEqual([seriesId, seriesId]);

    // Так партии выглядели до серий: полей seriesId и seriesClosedAt нет.
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ state: { matches: [{ id: 'old', createdAt: 1, teams: teams(), rules: klabor, firstDealer: 'A', hands: [], finishedAt: 9 }] }, version: 1 }));
    await useStore.persist.rehydrate();
    const old = store().matches[0]!;
    expect(old.seriesId).toBeUndefined();
    expect(matchSeries(store().matches, old, Date.now())).toBeNull();
    // Реванш после старой партии начинает серию с нее.
    store().startDraft(old);
    expect(store().draft!.rematchOf).toBe('old');
  });
});
