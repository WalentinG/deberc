import { act, cleanup } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEALER_STYLES, LEDGER_ALIGNS, LEDGER_FONTS, LEDGER_FORMATS, resolveLedgerView, resolveScoreHeader } from '../components/ledgerView';
import { MARK_STYLES } from '../components/marks/icons';
import type { HandInput } from '../domain/types';
import { DEFAULT_STAKE } from '../domain/stake';
import { hands, rulesWith, stakeByMatch, stakeWith } from '../test/builders';
import { seedMatch, setSettings } from '../test/store';
import { button, currentScreen, freshApp, group, isOn, matchById, queryButton, renderApp, screen, store, within } from '../test/ui';

beforeEach(freshApp);

function openSheet(options: Parameters<typeof seedMatch>[0] = {}) {
  const matchId = seedMatch(options);
  const user = renderApp({ name: 'scoresheet', matchId });
  return { user, matchId, handsLeft: () => matchById(matchId)?.hands.length };
}
const MENU = 'Еще';
/** Действие записки: значок в капсуле вверху или пункт листа «⋯» (если лист открыт). */
const menuItem = (name: RegExp) => {
  const sheet = screen.queryByRole('dialog', { name: 'Действия' });
  const inSheet = sheet && within(sheet).queryByRole('button', { name });
  return (inSheet ?? within(screen.getByRole('group', { name: 'Действия' })).getByRole('button', { name })) as HTMLButtonElement;
};
const scoreCards = () => [...document.querySelectorAll('.score-card__total')].map((n) => n.textContent);

describe('записка: шапка и счет', () => {
  it('пустая партия: цель, правила, кто сдает, «+ Сдача»', async () => {
    const { user, matchId } = openSheet({ rules: rulesWith({ target: 501, skiPenalty: 50 }), firstDealer: 'B' });
    // «До 501 · Харьков» вверху больше нет — это в «Настройках партии».
    expect(screen.queryByText('До 501 · Харьков')).toBeNull();
    expect(screen.getByText('Сдача 1 · сдают Вы')).toBeTruthy();
    expect(scoreCards()).toEqual(['0', '0']);
    expect(screen.getAllByText('еще 501')).toHaveLength(2);
    // «Кто сдает следующим» по умолчанию включено: вместо «Пока ни одной сдачи» — строка первой сдачи с колодой у «Вы».
    expect(screen.queryByText('Пока ни одной сдачи')).toBeNull();
    expect(document.querySelector('.ledger__row--next .lcol--B .ledger__deck')).toBeTruthy();
    await user.click(button('+ Сдача'));
    expect(currentScreen()).toEqual({ name: 'hand', matchId });
  });

  it('счет, остаток до победы, точки бэйтов и очередь сдачи', () => {
    openSheet({ hands: [hands.made(), hands.bait(), hands.bait()] });
    expect(scoreCards()).toEqual(['100', '386']);
    expect(screen.getByText('еще 901')).toBeTruthy();
    expect(screen.getByText('еще 615')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Бэйтов: 2 из 3' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Бэйтов: 0 из 3' })).toBeTruthy();
    expect(screen.getByText('Сдача 4 · сдают Вы')).toBeTruthy();
    // Лидер — с цветной полосой, отстающий приглушен.
    expect(document.querySelectorAll('.score-card--lead')).toHaveLength(1);
    expect(document.querySelectorAll('.score-card--trail')).toHaveLength(1);
  });

  it('на полосе под счетом — что дала последняя сдача; без сдач и в оконченной партии кусков нет', () => {
    const deltas = () => [...document.querySelectorAll('.score-card')].map((c) => c.querySelector('.progress__delta')?.getAttribute('data-delta') ?? null);
    openSheet({ hands: [hands.made(), hands.bait()] }); // бэйт «Мы»: все ушло «Вы»
    expect(deltas()).toEqual([null, 'up']);
    cleanup();
    openSheet();
    expect(deltas()).toEqual([null, null]);
  });

  it('точки бэйтов считаются от правила «с какого бэйта штраф»', () => {
    openSheet({ rules: rulesWith({ baitPenaltyFrom: 2 }), hands: [hands.bait(), hands.bait(), hands.bait()] });
    expect(screen.getByRole('img', { name: 'Бэйтов: 3 из 2' })).toBeTruthy();
    expect(scoreCards()).toEqual(['-200', '486']);
  });

  it.each([
    // После штрафа-пересдачи: 'same' (по умолчанию) — пересдает тот же, 'next' — следующий.
    { name: 'по умолчанию пересдает тот же', rules: {}, dealer: 'Вы' },
    { name: 'penaltyRedeal same', rules: { penaltyRedeal: 'same' as const }, dealer: 'Вы' },
    { name: 'penaltyRedeal next', rules: { penaltyRedeal: 'next' as const }, dealer: 'Мы' },
  ])('очередь сдачи после штрафа-пересдачи: $name → сдают $dealer', ({ rules, dealer }) => {
    // Сдают: Мы (сдача 1), Вы (сдача 2 — штраф, пересдача), дальше — по правилу.
    openSheet({ rules: rulesWith(rules), hands: [hands.made(), hands.penalty()] });
    expect(screen.getByText(`Сдача 3 · сдают ${dealer}`)).toBeTruthy();
  });

  it('штраф вместе со сдачей очередь не задерживает', () => {
    openSheet({ rules: rulesWith({ penaltyWithScore: true }), hands: [hands.made(), hands.made({ penalty: { team: 'A', points: 100, withScore: true } })] });
    expect(screen.getByText('Сдача 3 · сдают Мы')).toBeTruthy();
  });

  it('партия с начальным счетом: шапка и остаток до победы считаются от него', () => {
    openSheet({ start: { A: 900, B: 400 }, hands: [hands.made({ cardsA: 90 })] });
    expect(scoreCards()).toEqual(['990', '472']);
    expect(screen.getByText('еще 11')).toBeTruthy();
    expect(screen.getByText('еще 529')).toBeTruthy();
    expect(screen.getByText('Сдача 2 · сдают Вы')).toBeTruthy();
  });

  it('есть победитель: в шапке у победителей кубок и «победа», у соперников «проиграли», вместо «до победы»', () => {
    openSheet({ start: { A: 900, B: 400 }, hands: [hands.made({ cardsA: 120 })], finished: true });
    const cards = [...document.querySelectorAll('.score-card')];
    expect(cards[0]!.querySelector('.score-card__won')!.textContent).toContain('победа');
    expect(cards[0]!.querySelector('.score-card__won svg')).not.toBeNull();
    expect(cards[1]!.querySelector('.score-card__lost')!.textContent).toContain('проиграли');
    expect(cards[1]!.querySelector('.score-card__lost svg')).not.toBeNull();
    expect(document.querySelector('.score-header')!.textContent).not.toMatch(/еще \d/);
    // Цветная полоса — у того, кто впереди; после победы — у победителей.
    expect(document.querySelectorAll('.score-card--lead')).toHaveLength(1);
    expect(cards[0]!.classList.contains('score-card--lead')).toBe(true);
  });

  it('«до победы» под счетом показано всегда, пока партия идет', () => {
    openSheet({ start: { A: 757, B: 0 }, hands: [] });
    expect(scoreCards()).toEqual(['757', '0']);
    expect(screen.queryAllByText('еще 244')).toHaveLength(1);
  });

  it('история свернута — счет крупно на весь экран; развернули — обычная шапка', async () => {
    const { user } = openSheet({ hands: [hands.made()] });
    expect(document.querySelector('.score-header--big')).toBeNull();
    expect(document.querySelector('.legend')).not.toBeNull();
    await user.click(button('Свернуть'));
    expect(document.querySelector('.score-header--big')).not.toBeNull();
    // Подсказка по цветам уходит вместе с историей.
    expect(document.querySelector('.legend')).toBeNull();
    expect(button('Все сдачи · 1').getAttribute('aria-expanded')).toBe('false');
    await user.click(button('Все сдачи · 1'));
    expect(document.querySelector('.score-header--big')).toBeNull();
  });

  it.each([
    { scoreHeader: 'off', cards: 0, bigOpen: false, bigCollapsed: false },
    { scoreHeader: 'compact', cards: 2, bigOpen: false, bigCollapsed: false },
    { scoreHeader: 'auto', cards: 2, bigOpen: false, bigCollapsed: true },
    { scoreHeader: 'big', cards: 2, bigOpen: true, bigCollapsed: true },
  ] as const)('«Счет вверху» = $scoreHeader: карточек $cards, крупно при развернутой $bigOpen / свернутой $bigCollapsed', async (c) => {
    setSettings({ scoreHeader: c.scoreHeader });
    const { user } = openSheet({ hands: [hands.made(), hands.made()] });
    const big = () => document.querySelector('.score-header--big') !== null;
    expect(scoreCards()).toHaveLength(c.cards);
    expect(big()).toBe(c.bigOpen);
    const cls = document.querySelector('.score-header')?.className;
    await user.click(button('Свернуть'));
    expect(scoreCards()).toHaveLength(c.cards);
    expect(big()).toBe(c.bigCollapsed);
    // «Крупный» и «Обычный» выглядят одинаково при свернутой и развернутой истории — шапка не дергается.
    if (c.scoreHeader === 'big' || c.scoreHeader === 'compact') expect(document.querySelector('.score-header')!.className).toBe(cls);
    if (c.scoreHeader === 'big') expect(cls).not.toContain('score-header--fill');
  });

  it('старый тумблер «Счет вверху»: выключен — счета нет; новый выбор важнее старого', () => {
    expect(resolveScoreHeader({})).toBe('auto');
    expect(resolveScoreHeader({ showScoreHeader: true })).toBe('auto');
    expect(resolveScoreHeader({ showScoreHeader: false })).toBe('off');
    expect(resolveScoreHeader({ showScoreHeader: false, scoreHeader: 'big' })).toBe('big');
    expect(resolveScoreHeader({ scoreHeader: 'huge' as never })).toBe('auto');
  });

  it('счет вверху скрыт и история свернута — последняя сдача показана крупно', async () => {
    setSettings({ showScoreHeader: false });
    const { user } = openSheet({ hands: [hands.made(), hands.made()] });
    // Счета вверху нет — последняя сдача крупно и в развернутой истории: ее итог и есть текущий счет.
    const bigRows = () => [...document.querySelectorAll('.ledger__row--big')];
    expect(document.querySelectorAll('.ledger__row:not(.ledger__row--head):not(.ledger__row--next)')).toHaveLength(2);
    expect(bigRows()).toHaveLength(1);
    expect(bigRows()[0]!.classList.contains('ledger__row--last')).toBe(true);
    await user.click(button('Свернуть'));
    expect(document.querySelector('.ledger--only-last')).not.toBeNull();
    expect(bigRows()).toHaveLength(1);
  });

  it('счет вверху показан — крупной строки в записке нет', () => {
    openSheet({ hands: [hands.made(), hands.made()] });
    expect(document.querySelector('.ledger__row--big')).toBeNull();
  });

  it('партию завершили досрочно, без победителя: «до победы» не пишем', () => {
    openSheet({ hands: [hands.made()], finished: true });
    expect(document.querySelector('.score-header')!.textContent).not.toMatch(/еще \d/);
  });

  it('висяк виден под счетом, пока не решился', () => {
    openSheet({ hands: [hands.hanging()] });
    expect(screen.getByText('Висяк: 81 у «Мы» — решится в следующей сдаче')).toBeTruthy();
  });

  it('нажатие на сдачу открывает ее исправление', async () => {
    const { user, matchId } = openSheet({ hands: [hands.made(), hands.bait()] });
    await user.click(button('Сдача 2, исправить'));
    expect(currentScreen()).toEqual({ name: 'hand', matchId, handId: matchById(matchId).hands[1]!.id });
  });

  it('неизвестная партия — заглушка', () => {
    renderApp({ name: 'scoresheet', matchId: 'нет' });
    expect(screen.getByText('Партия не найдена')).toBeTruthy();
  });
});

describe('действия вверху: капсула и «⋯»', () => {
  it('«Отменить» и «Настройки партии» — значками, «Поделиться», общие «Настройки» и редкие действия — в «⋯»', async () => {
    const { user } = openSheet({ hands: [hands.made()] });
    const bar = within(screen.getByRole('group', { name: 'Действия' }));
    expect(bar.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Отменить последнюю сдачу', 'Настройки партии', 'Еще']);
    expect(menuItem(/Отменить последнюю сдачу/).textContent).toContain('сдача 1');
    expect(queryButton(/Удалить партию/)).toBeNull();
    await user.click(button(MENU));
    const sheet = within(screen.getByRole('dialog', { name: 'Действия' }));
    expect(sheet.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Поделитьсятекущий счет и сдачи',
      'Завершить партиюпобедителя еще нет',
      'Настройкивид записки, значки, оформление',
      'Удалить партию',
      'Закрыть',
    ]);
    expect(menuItem(/Удалить партию/).className).toContain('danger');
    await user.click(button('Закрыть'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('⋯ → «Настройки» открывает общие настройки, «Назад» — обратно в записку', async () => {
    const { user } = openSheet({ hands: [hands.made()] });
    await user.click(button(MENU));
    await user.click(menuItem(/^Настройки\s*вид/));
    expect(currentScreen().name).toBe('settings');
    await user.click(button('Назад'));
    expect(currentScreen().name).toBe('scoresheet');
  });

  it('без сдач отменять нечего', () => {
    openSheet();
    expect(menuItem(/Отменить последнюю сдачу/).disabled).toBe(true);
    expect(menuItem(/Отменить последнюю сдачу/).textContent).toContain('сдач пока нет');
  });

  it('отмена последней сдачи — сразу, если подтверждение выключено', async () => {
    const { user, handsLeft } = openSheet({ hands: [hands.made(), hands.bait()] });
    await user.click(menuItem(/Отменить последнюю сдачу/));
    expect(handsLeft()).toBe(1);
    expect(scoreCards()).toEqual(['100', '62']);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('настройка «Спрашивать перед Отменить»: сначала вопрос, «Отмена» ничего не трогает', async () => {
    setSettings({ confirmUndo: true });
    const { user, handsLeft } = openSheet({ hands: [hands.made(), hands.bait()] });
    await user.click(menuItem(/Отменить последнюю сдачу/));
    const dialog = within(screen.getByRole('alertdialog', { name: 'Отменить сдачу 2?' }));
    expect(handsLeft()).toBe(2);
    await user.click(dialog.getByRole('button', { name: 'Отмена' }));
    expect(handsLeft()).toBe(2);

    await user.click(menuItem(/Отменить последнюю сдачу/));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Отменить сдачу' }));
    expect(handsLeft()).toBe(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('удаление партии: вопрос со счетом, после подтверждения — на главную', async () => {
    const { user, matchId } = openSheet({ hands: [hands.made()] });
    await user.click(button(MENU));
    await user.click(menuItem(/Удалить партию/));
    const dialog = screen.getByRole('alertdialog', { name: 'Удалить партию?' });
    expect(dialog.textContent).toContain('Мы 100 : 62 Вы. Это нельзя отменить.');

    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(matchById(matchId)).toBeTruthy();
    expect(currentScreen().name).toBe('scoresheet');

    await user.click(button(MENU));
    await user.click(menuItem(/Удалить партию/));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Удалить' }));
    expect(store().matches).toEqual([]);
    expect(currentScreen()).toEqual({ name: 'home' });
  });

  it('пустую партию удаляют без пугающего текста', async () => {
    const { user } = openSheet();
    await user.click(button(MENU));
    await user.click(menuItem(/Удалить партию/));
    expect(screen.getByRole('alertdialog').textContent).toContain('Партия пустая.');
  });
});

describe('конец партии', () => {
  const won: Partial<HandInput>[] = [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })];

  it('есть победитель, а партия не завершена: внизу «Завершить партию» вместо «+ Сдача»', async () => {
    const { user, matchId } = openSheet({ rules: rulesWith({ target: 301 }), hands: won });
    expect(screen.getByText('победа «Мы»')).toBeTruthy();
    expect(queryButton('+ Сдача')).toBeNull();
    await user.click(button('Завершить партию'));
    expect(matchById(matchId).finishedAt).not.toBeNull();
    expect(currentScreen()).toEqual({ name: 'end', matchId });
    expect(screen.getByText('Победа «Мы»')).toBeTruthy();
  });

  it('то же из меню «⋯» — с подтверждением', async () => {
    const { user, matchId } = openSheet({ rules: rulesWith({ target: 301 }), hands: won });
    await user.click(button(MENU));
    expect(menuItem(/Завершить партию/).textContent).toContain('победа «Мы»');
    await user.click(menuItem(/Завершить партию/));
    const dialog = screen.getByRole('alertdialog', { name: 'Завершить партию?' });
    expect(dialog.textContent).toContain('Победа «Мы».');
    // Завершение — не опасное действие: обычная мягкая кнопка.
    expect(within(dialog).getByRole('button', { name: 'Завершить' }).className).toBe('btn');
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(matchById(matchId).finishedAt).toBeNull();

    await user.click(button(MENU));
    await user.click(menuItem(/Завершить партию/));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Завершить' }));
    expect(matchById(matchId).finishedAt).not.toBeNull();
    expect(currentScreen()).toEqual({ name: 'end', matchId });
  });

  it('без победителя партию тоже можно завершить — досрочно, с предупреждением', async () => {
    const { user, matchId } = openSheet({ hands: [hands.made()] });
    await user.click(button(MENU));
    expect(menuItem(/Завершить партию/).textContent).toContain('победителя еще нет');
    await user.click(menuItem(/Завершить партию/));
    expect(screen.getByRole('alertdialog').textContent).toContain('Победителя пока нет — партия закончится досрочно.');
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Завершить' }));
    expect(matchById(matchId).finishedAt).not.toBeNull();
    expect(screen.getByText('Партия завершена')).toBeTruthy();
  });

  it('отмена сдачи возвращает партию в игру', async () => {
    const { user } = openSheet({ rules: rulesWith({ target: 301 }), hands: won });
    await user.click(menuItem(/Отменить последнюю сдачу/));
    expect(button('+ Сдача')).toBeTruthy();
    expect(screen.getByText('Сдача 2 · сдают Вы')).toBeTruthy();
  });

  it('законченная партия: сдачи не открываются, завершать нечего, но последнюю сдачу можно отменить', async () => {
    const { user, matchId } = openSheet({ rules: rulesWith({ target: 301 }), hands: won, finished: true });
    expect(screen.getByText('партия окончена')).toBeTruthy();
    expect(queryButton(/Сдача 1, исправить/)).toBeNull();
    await user.click(button(MENU));
    expect(menuItem(/Отменить последнюю сдачу/).disabled).toBe(false);
    expect(menuItem(/Завершить партию/).disabled).toBe(true);
    await user.click(button('Закрыть'));
    await user.click(button('Итоги партии'));
    expect(currentScreen()).toEqual({ name: 'end', matchId });
  });

  it('у победителей на последней сдаче — пометка победы; после отмены сдачи ее нет', async () => {
    setSettings({ markStyle: 'words' });
    const { user } = openSheet({ rules: rulesWith({ target: 301 }), hands: won, finished: true });
    const wins = () => [...document.querySelectorAll('.ledger .tag')].filter((t) => t.textContent === 'победа').length;
    expect(wins()).toBe(1);
    await user.click(menuItem(/Отменить последнюю сдачу/));
    expect(wins()).toBe(0);
  });

  it('отмена победной сдачи открывает завершенную партию заново', async () => {
    const { user, matchId, handsLeft } = openSheet({ rules: rulesWith({ target: 301 }), hands: won, finished: true });
    await user.click(menuItem(/Отменить последнюю сдачу/));
    expect(handsLeft()).toBe(1);
    expect(matchById(matchId).finishedAt).toBeNull();
    expect(screen.getByText('Сдача 2 · сдают Вы')).toBeTruthy();
    expect(button('+ Сдача')).toBeTruthy();
    // Сдачи снова можно исправлять.
    expect(button('Сдача 1, исправить')).toBeTruthy();
  });
});

describe('порядок сдач и «кто сдавал» из настроек', () => {
  const sample: Partial<HandInput>[] = [hands.made(), hands.bait(), hands.ski()];
  /** Номера сдач сверху вниз, как их видит игрок (в «Как на бумаге» — по первому столбику). */
  const order = () =>
    [...document.querySelector('.paper__col, .ledger')!.querySelectorAll('button[aria-label]:not(.ledger__row--next)')].map((b) => b.getAttribute('aria-label')!.match(/\d+/)![0]);

  it.each(
    LEDGER_FORMATS.filter((f) => !f.strip).flatMap((f) =>
      [undefined, true, false].flatMap((newestFirst) => [undefined, ...DEALER_STYLES.map((d) => d.id)].map((dealerStyle) => ({ format: f.id, newestFirst, dealerStyle }))),
    ),
  )('формат $format, новые сверху: $newestFirst, кто сдавал: $dealerStyle', ({ format, newestFirst, dealerStyle }) => {
    setSettings({ ledgerFormat: format, markStyle: 'words', newestFirst, dealerStyle });
    openSheet({ hands: sample });
    // По умолчанию (старые сохранения без этих полей): по порядку, новые снизу; сдававшие не отмечены.
    expect(order()).toEqual((newestFirst ?? false) ? ['3', '2', '1'] : ['1', '2', '3']);
    const ledger = document.querySelector('.ledger, .paper')!;
    const style = dealerStyle ?? 'off';
    const count = (selector: string) => ledger.querySelectorAll(selector).length;
    if (format === 'paper') {
      // На бумаге: фон и обводка — на строке итога («обвели ручкой»), остальные способы — буква «с» у прибавки.
      const letters = [...ledger.querySelectorAll('.paper__delta')].filter((d) => / с$/.test(d.textContent!)).length;
      expect({ tint: count('.paper__line--tint'), outline: count('.paper__line--outline'), letters }).toEqual({
        tint: style === 'tint' ? 3 : 0,
        outline: style === 'outline' ? 3 : 0,
        letters: ['icon', 'arrow', 'number', 'deck'].includes(style) ? 3 : 0,
      });
    } else {
      const shown = {
        icon: [...ledger.querySelectorAll('.tag, .lcell__word.muted')].filter((n) => ['сдавали', 'С'].includes(n.textContent!)).length,
        tint: count('.lcol--dealer'),
        outline: count('.lcol--outline'),
        arrow: count('.dealer-arrow'),
        number: ledger.classList.contains('ledger--num-side') && style !== 'deck' ? [...ledger.querySelectorAll('.ledger__row:not(.ledger__row--head):not(.ledger__row--next) .ledger__num')].filter((n) => n.textContent !== '').length : 0,
        deck: ledger.querySelectorAll('.ledger__deck--num').length,
      };
      expect(shown).toEqual({ icon: 0, tint: 0, outline: 0, arrow: 0, number: 0, deck: 0, ...(style === 'off' ? {} : { [style]: 3 }) });
    }
    expect(scoreCards()).toEqual(['262', '124']);
    expect(screen.getByText('Сдача 4 · сдают Вы')).toBeTruthy();
  });

  it.each(LEDGER_FORMATS.filter((f) => !f.strip).flatMap((f) => [undefined, ...LEDGER_ALIGNS.map((a) => a.id)].map((ledgerAlign) => ({ format: f.id, ledgerAlign }))))(
    'формат $format, расположение цифр: $ledgerAlign',
    ({ format, ledgerAlign }) => {
      setSettings({ ledgerFormat: format, ledgerAlign });
      openSheet({ hands: sample });
      expect(document.querySelector('.ledger, .paper')!.className).toContain(`ledger--align-${ledgerAlign ?? 'left'}`);
      expect(scoreCards()).toEqual(['262', '124']);
    },
  );

  it.each([
    { newestFirst: undefined, at: 'снизу (по умолчанию)' },
    { newestFirst: false, at: 'снизу' },
    { newestFirst: true, at: 'сверху' },
  ])('новая сдача появляется $at и подсвечена', ({ newestFirst }) => {
    setSettings({ newestFirst });
    openSheet({ hands: sample });
    const rows = [...document.querySelectorAll('.ledger__row:not(.ledger__row--head):not(.ledger__row--next)')];
    const newest = newestFirst ? rows[0]! : rows[rows.length - 1]!;
    expect(newest.className).toContain('ledger__row--last');
    expect(newest.firstElementChild!.textContent).toBe('3');
    expect(document.querySelectorAll('.ledger__row--last')).toHaveLength(1);
  });
});

describe('вид записки из настроек: формат × значки × шрифт', () => {
  const sample: Partial<HandInput>[] = [hands.made({ combos: { A: ['terz'], B: [] } }), hands.bait(), hands.ski()];

  it.each(LEDGER_FORMATS.filter((f) => !f.strip).flatMap((f) => MARK_STYLES.map((m) => ({ format: f.id, marks: m.id }))))(
    'формат $format, значки $marks',
    ({ format, marks }) => {
      setSettings({ ledgerFormat: format, markStyle: marks, ledgerFont: 'mono' });
      openSheet({ hands: sample });
      const view = resolveLedgerView(store().settings);
      const ledger = document.querySelector(format === 'paper' ? '.paper' : `.ledger--${format}`) as HTMLElement;
      expect(ledger).not.toBeNull();
      // Счет в шапке не зависит от вида записки.
      expect(scoreCards()).toEqual(['282', '124']);
      expect(ledger.style.fontFamily).toContain(view.paper ? 'Caveat' : 'JetBrains Mono');
      const icons = ledger.querySelectorAll('.mark').length;
      expect(icons > 0).toBe(!view.paper && marks !== 'words' && marks !== 'none');
      // «Б1» видно при любых значках — хотя бы подписью.
      if (view.paper || marks === 'words' || marks === 'none') expect(ledger.textContent).toContain('Б1');
      // Сдачу можно открыть в любом формате.
      expect(screen.getAllByRole('button', { name: 'Сдача 3, исправить' }).length).toBeGreaterThan(0);
    },
  );

  it.each(LEDGER_FONTS.map((f) => ({ id: f.id, family: f.family, google: f.google })))('шрифт $id применяется к записке', ({ id, family, google }) => {
    setSettings({ ledgerFont: id });
    openSheet({ hands: sample });
    const ledger = document.querySelector('.ledger') as HTMLElement;
    expect(ledger.style.fontFamily.replace(/['"]/g, '')).toBe(family.replace(/'/g, ''));
    // Шрифты Google подключаются ссылкой; системный ничего не грузит.
    expect(document.getElementById(`font-${id}`) !== null).toBe(google !== null);
  });
});

describe('записка: расчет (игра на интерес)', () => {
  const line = () => screen.queryByTestId('stake-line')?.textContent;
  /** Расчет теперь — в «Настройках партии» (значок вверху записки). */
  const openStakeMenu = async (_user?: ReturnType<typeof renderApp>) => menuItem(/^Настройки партии/);

  it('без расчета строки нет', () => {
    openSheet();
    expect(line()).toBeUndefined();
  });

  it('с расчетом — одна неяркая строка под счетом', () => {
    openSheet({ stake: stakeWith({ amount: 5, perPoints: 100, mars: 'bonus', marsBonus: 150 }) });
    expect(line()).toBe('Расчет: 5 грн за 100 очков · марс +150 грн');
    expect(screen.getByTestId('stake-line').className).toContain('muted');
  });

  it('«Настройки партии» → расчет: договорились уже за столом — включили и сохранили', async () => {
    const { user, matchId } = openSheet({ hands: [hands.made()] });
    await user.click(await openStakeMenu(user));
    expect(currentScreen()).toEqual({ name: 'matchSettings', matchId });
    expect(matchById(matchId).stake).toBeUndefined();
    await user.click(button('Расчет'));
    // Пока не нажали «Сохранить», в партии ничего не меняется.
    expect(matchById(matchId).stake).toBeUndefined();
    await user.click(button('Сохранить'));
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
    expect(matchById(matchId).stake).toEqual(DEFAULT_STAKE);
    expect(line()).toBe('Расчет: 1 грн за 10 очков · марс ×2');
    expect(store().settings.lastStake).toEqual(DEFAULT_STAKE);
  });

  it('«Настройки партии» → расчет: изменить условия и убрать расчет совсем', async () => {
    const { user, matchId } = openSheet({ stake: stakeWith() });
    await user.click(await openStakeMenu(user));
    await user.click(within(screen.getByRole('group', { name: 'Марс' })).getByRole('button', { name: 'без марса' }));
    await user.click(button('Сохранить'));
    expect(matchById(matchId).stake).toEqual(stakeWith({ mars: 'none' }));
    expect(line()).toBe('Расчет: 1 грн за 10 очков · без марса');

    await user.click(await openStakeMenu(user));
    await user.click(button('Расчет'));
    await user.click(button('Сохранить'));
    expect(matchById(matchId).stake).toBeNull();
    expect(line()).toBeUndefined();
  });

  it('«Настройки партии» → расчет: сменить способ на «за партию» посреди партии — и обратно', async () => {
    const { user, matchId } = openSheet({ stake: stakeWith() });
    await user.click(await openStakeMenu(user));
    const mode = () => within(screen.getByRole('group', { name: 'Способ расчета' }));
    await user.click(mode().getByRole('button', { name: 'За партию' }));
    expect(screen.getByTestId('stake-example').textContent).toBe('Проиграли — 100 грн, с марсом — 200 грн');
    // Пока не сохранили — в партии старый расчет.
    expect(matchById(matchId).stake).toEqual(stakeWith());
    await user.click(button('Сохранить'));
    expect(matchById(matchId).stake).toEqual(stakeByMatch());
    expect(line()).toBe('Расчет: 100 грн за партию · марс ×2');
    expect(store().settings.lastStake).toEqual(stakeByMatch());

    await user.click(await openStakeMenu(user));
    await user.click(mode().getByRole('button', { name: 'За очки' }));
    await user.click(button('Сохранить'));
    expect(line()).toBe('Расчет: 1 грн за 10 очков · марс ×2');
    expect(store().settings.lastStake!.mode).toBe('points');
  });

  it('«Настройки партии» → расчет: без цены партии сохранить нельзя', async () => {
    const { user, matchId } = openSheet({ stake: stakeByMatch() });
    await user.click(await openStakeMenu(user));
    await user.clear(screen.getByLabelText('Цена партии'));
    expect(button('Сохранить')).toHaveProperty('disabled', true);
    await user.click(button('Назад'));
    expect(matchById(matchId).stake).toEqual(stakeByMatch());
  });

  it('«Настройки партии» → расчет: без ставки сохранить нельзя; «Назад» ничего не меняет', async () => {
    const { user, matchId } = openSheet({ stake: stakeWith() });
    await user.click(await openStakeMenu(user));
    await user.clear(screen.getByLabelText('Ставка'));
    expect(button('Сохранить')).toHaveProperty('disabled', true);
    await user.click(button('Назад'));
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
    expect(matchById(matchId).stake).toEqual(stakeWith());
  });

  it('валюта — выбор из трех: грн (по умолчанию), коп, $; выбранная — в строке расчета', async () => {
    const { user, matchId } = openSheet({ stake: stakeWith() });
    await user.click(await openStakeMenu(user));
    const cur = group('Валюта');
    expect(cur.getAllByRole('button').map((b) => b.textContent)).toEqual(['грн', 'коп', '$']);
    expect(isOn(cur.getByRole('button', { name: 'грн' }))).toBe(true);
    await user.click(cur.getByRole('button', { name: 'коп' }));
    await user.click(button('Сохранить'));
    expect(matchById(matchId).stake).toMatchObject({ currency: 'коп' });
    expect(line()).toContain('1 коп за 10 очков');
  });

  it('в оконченной партии расчет можно поменять — итог пересчитается', async () => {
    const { user, matchId } = openSheet({ rules: rulesWith({ target: 301 }), hands: [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })], finished: true, stake: stakeWith() });
    await user.click(await openStakeMenu(user));
    await user.click(within(screen.getByRole('group', { name: 'Марс' })).getByRole('button', { name: 'без марса' }));
    expect(screen.getByRole('status', { name: 'После сохранения' }).textContent).toContain('→');
    await user.click(button('Сохранить'));
    expect(matchById(matchId).stake).toEqual(stakeWith({ mars: 'none' }));
    expect(matchById(matchId).finishedAt).not.toBeNull();
  });
});

describe('записка: свернуть историю и скрыть счет вверху', () => {
  const rows = () => document.querySelectorAll('.ledger__row:not(.ledger__row--head):not(.ledger__row--next)').length;
  const three = () => [hands.made({ cardsA: 100 }), hands.made({ cardsA: 120 }), hands.made({ cardsA: 90 })];

  it('по умолчанию: счет вверху и все сдачи; «Свернуть» прячет записку и запоминается', async () => {
    const { user } = openSheet({ hands: three() });
    expect(scoreCards()).toHaveLength(2);
    expect(screen.getByTestId('next-deal').textContent).toBe('Сдача 4 · сдают Вы');
    expect(rows()).toBe(3);
    await user.click(button('Свернуть'));
    expect(document.querySelector('.ledger')).toBeNull();
    expect(store().settings.ledgerCollapsed).toBe(true);
    await user.click(button('Все сдачи · 3'));
    expect(rows()).toBe(3);
  });

  it('счет вверху скрыт: развернуто — все сдачи, свернуто — только последняя', async () => {
    setSettings({ showScoreHeader: false });
    const { user } = openSheet({ hands: three() });
    expect(scoreCards()).toHaveLength(0);
    expect(rows()).toBe(3);
    await user.click(button('Свернуть'));
    expect(rows()).toBe(1);
    expect(document.querySelector('.ledger__row--last')!.textContent).toContain('3');
  });

  it('у победителей в шапке — большой кубок', () => {
    openSheet({ start: { A: 900, B: 400 }, hands: [hands.made({ cardsA: 120 })], finished: true });
    const cards = [...document.querySelectorAll('.score-card')];
    expect(cards[0]!.querySelector('.score-card__trophy svg')!.getAttribute('width')).toBe('52');
    expect(cards[1]!.querySelector('.score-card__trophy')).toBeNull();
  });
});

describe('записка: скрытые пометки', () => {
  const withMarks = () => [hands.made({ combos: { A: ['terz', 'terz'], B: [] }, bella: 'A' }), hands.bait()];
  const marks = () => [...document.querySelectorAll('.ledger [role="img"]')].map((n) => n.getAttribute('aria-label'));

  it('по умолчанию видны все; скрыли беллу и терцы — остальные пометки и счет на месте', () => {
    openSheet({ hands: withMarks() });
    const all = marks();
    expect(all.some((m) => m?.includes('белла'))).toBe(true);
    expect(all.some((m) => m?.includes('терц'))).toBe(true);
    const score = scoreCards();

    cleanup();
    setSettings({ hiddenMarks: ['bella', 'terz'] });
    openSheet({ hands: withMarks() });
    expect(marks().some((m) => m?.includes('белла') || m?.includes('терц'))).toBe(false);
    expect(marks().some((m) => m?.includes('бэйт'))).toBe(true);
    expect(scoreCards()).toEqual(score);
  });
});

describe('«Кто сдает следующим» (строка следующей сдачи с колодой)', () => {
  const sample: Partial<HandInput>[] = [hands.made(), hands.bait(), hands.made()];
  it('включено: внизу записки — строка «4» с колодой на стороне сдающих, без имени; нажатие — ввод новой сдачи', async () => {
    setSettings({ showNextDealer: true });
    const { user, matchId } = openSheet({ hands: sample });
    const next = document.querySelector('.ledger__row--next')!;
    expect(next.textContent).toBe('4');
    const dealer = next.getAttribute('data-dealer') as 'A' | 'B';
    expect(next.querySelector(`.lcol--${dealer} .ledger__deck`)).toBeTruthy();
    expect(next.querySelector(`.lcol--${dealer === 'A' ? 'B' : 'A'} .ledger__deck`)).toBeNull();
    // Сторона — та же, что «сдают …» в подзаголовке.
    expect(screen.getByText(`Сдача 4 · сдают ${dealer === 'A' ? 'Мы' : 'Вы'}`)).toBeTruthy();
    // Последняя записанная сдача — над ней.
    expect(next.previousElementSibling!.className).toContain('ledger__row--last');
    await user.click(button('Сдача 4 — записать'));
    expect(currentScreen()).toEqual({ name: 'hand', matchId });
  });

  it('новые сверху — строка следующей сдачи первой, над последней', () => {
    setSettings({ showNextDealer: true, newestFirst: true });
    openSheet({ hands: sample });
    const rows = document.querySelectorAll('.ledger__row:not(.ledger__row--head)');
    expect(rows[0]!.className).toContain('ledger__row--next');
    expect(rows[1]!.className).toContain('ledger__row--last');
  });

  it('пустая партия: вместо «Пока ни одной сдачи» — строка «1» с колодой у первых сдающих', () => {
    setSettings({ showNextDealer: true });
    openSheet({ firstDealer: 'B' });
    expect(screen.queryByText('Пока ни одной сдачи')).toBeNull();
    const next = document.querySelector('.ledger__row--next')!;
    expect(next.textContent).toBe('1');
    expect(next.querySelector('.lcol--B .ledger__deck')).toBeTruthy();
  });

  it('законченная партия — строки нет', () => {
    setSettings({ showNextDealer: true });
    openSheet({ hands: sample, finished: true });
    expect(document.querySelector('.ledger__row--next')).toBeNull();
  });
});

describe('«Настройки партии»: правила по ходу дела — записка пересчитывается', () => {
  it('поменяли штраф за бэйты в правилах — превью «было → станет», после «Сохранить» счет пересчитан', async () => {
    const { user, matchId } = openSheet({ hands: [hands.bait(), hands.bait(), hands.bait()] });
    const before = scoreCards();
    await user.click(menuItem(/^Настройки партии/));
    expect(button('Сохранить')).toHaveProperty('disabled', true);
    await user.click(button('Изменить правила'));
    expect(currentScreen()).toEqual({ name: 'rules', scope: 'match' });
    await user.click(group('Штраф за бэйты').getByRole('button', { name: 'Меньше' }));
    await user.click(button('Сохранить'));
    // Обратно в настройках партии: в партии пока ничего не поменялось, превью показывает новый счет.
    expect(currentScreen()).toEqual({ name: 'matchSettings', matchId });
    expect(matchById(matchId).rules.baitPenalty).toBe(100);
    expect(screen.getByRole('status', { name: 'После сохранения' }).textContent).toContain('→');
    await user.click(button('Сохранить'));
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
    expect(matchById(matchId).rules.baitPenalty).toBe(50);
    expect(scoreCards()).not.toEqual(before);
  });

  it('законченная партия: подняли цель — предупреждение, после сохранения партия снова идет', async () => {
    const { user, matchId } = openSheet({ rules: rulesWith({ target: 301 }), hands: [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })], finished: true });
    await user.click(menuItem(/^Настройки партии/));
    await user.click(group('Играем до').getByRole('button', { name: '1001' }));
    expect(screen.getByText('Победителя по новым правилам нет — партия продолжится.')).toBeTruthy();
    await user.click(button('Сохранить'));
    expect(matchById(matchId).rules.target).toBe(1001);
    expect(matchById(matchId).finishedAt).toBeNull();
    expect(button('+ Сдача')).toBeTruthy();
  });
});

describe('«Вернуть сдачу» после «Отменить»', () => {
  const icons = () => within(screen.getByRole('group', { name: 'Действия' })).getAllByRole('button').map((b) => b.getAttribute('aria-label'));

  it('после отмены вместо «Настроек партии» — стрелка вперед; вернула сдачу — снова «Настройки партии»', async () => {
    const { user, handsLeft } = openSheet({ hands: [hands.made({ cardsA: 100 }), hands.bait()] });
    expect(icons()).toEqual(['Отменить последнюю сдачу', 'Настройки партии', 'Еще']);
    await user.click(menuItem(/Отменить последнюю сдачу/));
    expect(handsLeft()).toBe(1);
    expect(icons()).toEqual(['Отменить последнюю сдачу', 'Вернуть сдачу', 'Еще']);
    await user.click(menuItem(/Вернуть сдачу/));
    expect(handsLeft()).toBe(2);
    expect(store().matches[0]!.hands[1]!.input).toMatchObject({ playing: 'A', cardsA: 50 });
    expect(icons()).toEqual(['Отменить последнюю сдачу', 'Настройки партии', 'Еще']);
  });

  it('отменили две подряд — возвращаются по очереди', async () => {
    const { user, handsLeft } = openSheet({ hands: [hands.made({ cardsA: 100 }), hands.made({ cardsA: 120 }), hands.bait()] });
    await user.click(menuItem(/Отменить последнюю сдачу/));
    await user.click(menuItem(/Отменить последнюю сдачу/));
    expect(handsLeft()).toBe(1);
    await user.click(menuItem(/Вернуть сдачу/));
    expect(store().matches[0]!.hands.map((h) => h.input.cardsA)).toEqual([100, 120]);
    await user.click(menuItem(/Вернуть сдачу/));
    expect(store().matches[0]!.hands.map((h) => h.input.cardsA)).toEqual([100, 120, 50]);
    expect(queryButton('Вернуть сдачу')).toBeNull();
  });

  it('любая другая правка — вернуть уже нечего', async () => {
    const { user, matchId } = openSheet({ hands: [hands.made(), hands.bait()] });
    await user.click(menuItem(/Отменить последнюю сдачу/));
    act(() => store().addHand(matchId, matchById(matchId).hands[0]!.input));
    expect(queryButton('Вернуть сдачу')).toBeNull();
    expect(icons()).toContain('Настройки партии');
  });

  it('отменили победную сдачу и вернули — партия снова законченная', async () => {
    const { user, matchId } = openSheet({ rules: rulesWith({ target: 301 }), hands: [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })], finished: true });
    const finishedAt = matchById(matchId).finishedAt;
    await user.click(menuItem(/Отменить последнюю сдачу/));
    expect(matchById(matchId).finishedAt).toBeNull();
    await user.click(menuItem(/Вернуть сдачу/));
    expect(matchById(matchId).finishedAt).toBe(finishedAt);
  });
});
