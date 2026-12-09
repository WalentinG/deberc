import { beforeEach, describe, expect, it } from 'vitest';
import type { HandInput } from '../domain/types';
import { hands, rulesWith, stakeByMatch, stakeWith } from '../test/builders';
import { seedMatch } from '../test/store';
import { button, freshApp, renderApp, screen, within } from '../test/ui';

// Конец партии: статистика — по секции на пару, ачивки пары — в её же секции.
// Победитель, счёт, кнопки и сами ачивки — в matches.test.tsx.

beforeEach(freshApp);

/**
 * Та же партия, что в domain/stats.test.ts: до 1001, «Мы» победили 1019 : 127.
 *  1. Мы сыграли с терцем            120 : 62
 *  2. Вы — бэйт (Б1)                 282 : 62
 *  3. Мы — висяк, 81 висит           282 : 143
 *  4. Мы сыграли, лыжа у Вы, белла   545 : 43
 *  5. штраф Мы −100, пересдача       445 : 43
 *  6. Вы сыграли с полтиной          485 : 215
 *  7. Вы — бэйт кнопкой, белла (Б2)  667 : 215
 *  8. Вы — бэйт (Б3, штраф −100)     829 : 115
 *  9. Мы сыграли с двумя терцами    1019 : 127
 */
const realistic: Partial<HandInput>[] = [
  hands.made({ combos: { A: ['terz'], B: [] } }),
  hands.bait({ playing: 'B', cardsA: 100 }),
  hands.hanging(),
  hands.ski({ bella: 'A' }),
  hands.penalty(),
  hands.made({ playing: 'B', cardsA: 40, combos: { A: [], B: ['fifty'] } }),
  hands.forcedBait({ playing: 'B', bella: 'B' }),
  hands.bait({ playing: 'B', cardsA: 100 }),
  hands.made({ cardsA: 150, combos: { A: ['terz', 'terz'], B: [] } }),
];

const openEnd = (options: Parameters<typeof seedMatch>[0]) => {
  const matchId = seedMatch({ finished: true, ...options });
  return renderApp({ name: 'end', matchId });
};

const section = (team: string) => screen.getByRole('group', { name: `Статистика — ${team}` });
/** Строки секции пары: [подпись, значение]. */
const rows = (team: string) =>
  [...section(team).querySelectorAll('.team-stats__row')].map((row) => [
    row.querySelector('dt')!.textContent,
    row.querySelector('dd')!.textContent,
  ]);
/** Названия секций в порядке показа. */
const sections = () => [...document.querySelectorAll('.team-stats__name')].map((n) => n.textContent);

describe('Конец партии: статистика', () => {
  it('реальная партия: у каждой пары своя секция со всеми строками', () => {
    openEnd({ hands: realistic });
    expect(rows('Мы')).toEqual([
      ['Бэйты', '0'],
      ['Сыграли игр', '3 из 4'],
      ['Терцы', '3'],
      ['Полтины', '0'],
      ['Беллы', '1'],
      ['За слово', '80'],
      ['Лыжи', '0'],
      ['Штрафы', '−100'],
      ['Лучшая сдача', '263 №4'],
    ]);
    expect(rows('Вы')).toEqual([
      ['Бэйты', '3 · штраф ×1'],
      ['Сыграли игр', '1 из 4'],
      ['Терцы', '0'],
      ['Полтины', '1'],
      ['Беллы', '1'],
      ['За слово', '70'],
      ['Лыжи', '1'],
      ['Штрафы', '−200'],
      ['Лучшая сдача', '172 №6'],
    ]);
    // Заглушек не осталось.
    expect(document.body.textContent).not.toContain('скоро');
    expect(screen.queryByText(/Сыграли \/ бэйтов/)).toBeNull();
  });

  it('спокойная партия: главные строки с нулями, необязательных (сотни, лыжи, штрафы) нет', () => {
    openEnd({ rules: rulesWith({ target: 301 }), hands: [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })] });
    expect(rows('Мы')).toEqual([
      ['Бэйты', '0'],
      ['Сыграли игр', '2 из 2'],
      ['Терцы', '0'],
      ['Полтины', '0'],
      ['Беллы', '0'],
      ['За слово', '0'],
      ['Лучшая сдача', '162 №1'],
    ]);
    // Пара без единой сдачи в плюс: те же строки, вместо лучшей сдачи — прочерк.
    expect(rows('Вы')).toEqual([
      ['Бэйты', '0'],
      ['Сыграли игр', '0 из 0'],
      ['Терцы', '0'],
      ['Полтины', '0'],
      ['Беллы', '0'],
      ['За слово', '0'],
      ['Лучшая сдача', '—'],
    ]);
  });

  it('бэйты без штрафа — просто число', () => {
    openEnd({ hands: [hands.bait(), hands.bait()] });
    expect(rows('Мы')[0]).toEqual(['Бэйты', '2']);
  });

  it('«Сотни»: строка есть, когда сотня включена в правилах или уже записана', () => {
    const labels = (team: string) => rows(team).map(([label]) => label);
    openEnd({ rules: rulesWith({ hundred: true }), hands: [hands.made()] });
    expect(rows('Мы')[4]).toEqual(['Сотни', '0']);
    expect(labels('Вы')).toContain('Сотни');
  });

  it('«Сотни» записана — строка у обеих пар, даже если правило потом выключили', () => {
    openEnd({ rules: rulesWith({ hundred: true }), hands: [hands.made({ combos: { A: ['hundred'], B: [] } })] });
    expect(rows('Мы')[4]).toEqual(['Сотни', '1']);
    expect(rows('Вы')[4]).toEqual(['Сотни', '0']);
  });

  it('победители — первой секцией и выделены; проигравшие — второй', () => {
    const theirs = hands.made({ playing: 'B', cardsA: 0 });
    openEnd({ rules: rulesWith({ target: 301 }), hands: [theirs, theirs] });
    expect(screen.getByText('Победа «Вы»')).toBeTruthy();
    expect(sections()).toEqual(['Вы', 'Мы']);
    expect(section('Вы').querySelector('.team-stats__name')!.className).toContain('success');
    expect(section('Мы').querySelector('.team-stats__name')!.className).not.toContain('success');
  });

  it('завершили досрочно, без победителя: статистика есть, никто не выделен', () => {
    openEnd({ hands: [hands.bait({ bella: 'B' }), hands.made({ playing: 'B', cardsA: 60, combos: { A: [], B: ['terz'] } })] });
    expect(screen.getByText('Партия завершена')).toBeTruthy();
    expect(sections()).toEqual(['Мы', 'Вы']);
    expect(document.querySelector('.team-stats .success')).toBeNull();
    expect(rows('Мы').slice(0, 2)).toEqual([
      ['Бэйты', '1'],
      ['Сыграли игр', '0 из 1'],
    ]);
    expect(rows('Вы').slice(1, 6)).toEqual([
      ['Сыграли игр', '1 из 1'],
      ['Терцы', '1'],
      ['Полтины', '0'],
      ['Беллы', '1'],
      ['За слово', '40'],
    ]);
    expect(screen.queryByRole('group', { name: /^Ачивки/ })).toBeNull();
  });

  it('ачивки пары — внутри её секции, один раз', async () => {
    const user = openEnd({ hands: realistic });
    const ours = within(section('Мы')).getByRole('group', { name: 'Ачивки — Мы' });
    expect(within(ours).getByRole('button', { name: 'Лыжники' })).toBeTruthy();
    expect(within(section('Вы')).getByRole('group', { name: 'Ачивки — Вы' })).toBeTruthy();
    expect(within(section('Вы')).queryByRole('button', { name: 'Лыжники' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Лыжники' })).toHaveLength(1);
    // Пояснение открывается под значками той же пары.
    await user.click(button('Лыжники'));
    expect(within(section('Мы')).getByText('Отправили соперников на лыжу.')).toBeTruthy();
  });
});

describe('Конец партии: расчёт', () => {
  // До 301: две сдачи по 162 — 324 : 0, марс.
  const big = hands.made({ cardsA: 162 });
  const openStaked = (options: Parameters<typeof seedMatch>[0] = {}) =>
    openEnd({ rules: rulesWith({ target: 301 }), hands: [big, big], stake: stakeWith(), ...options });
  const block = () => screen.queryByRole('group', { name: 'Расчёт' });
  /** Строки блока: заголовок, «кто кому», из чего сложилось, сколько с игрока. */
  const lines = () => [...block()!.children].map((n) => n.textContent);

  it('играли без расчёта — блока нет', () => {
    openStaked({ stake: undefined });
    expect(screen.getByText('Победа «Мы»')).toBeTruthy();
    expect(block()).toBeNull();
  });

  it('кто кому сколько, из чего сложилось и сколько с игрока; блок — сразу под счётом, перед статистикой', () => {
    openStaked();
    expect(lines()).toEqual(['Расчёт', 'Вы → Мы: 64 грн', 'разница 324 · 1 грн за 10 очков = 32 грн · марс ×2', 'по 32 грн с игрока']);
    expect(block()!.compareDocumentPosition(section('Мы')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector('.hero')!.compareDocumentPosition(block()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('победили «Вы» — платят «Мы»', () => {
    const theirs = hands.made({ playing: 'B', cardsA: 0 });
    openStaked({ hands: [theirs, theirs], stake: stakeWith({ perPoints: 1, mars: 'none' }) });
    expect(lines()).toEqual(['Расчёт', 'Мы → Вы: 324 грн', 'разница 324 · 1 грн за очко = 324 грн', 'по 162 грн с игрока']);
  });

  it('марс «+ сумма»: доплата видна в строке', () => {
    openStaked({ stake: stakeWith({ mars: 'bonus', marsBonus: 150 }) });
    expect(lines().slice(1)).toEqual(['Вы → Мы: 182 грн', 'разница 324 · 1 грн за 10 очков = 32 грн · марс +150 грн', 'по 91 грн с игрока']);
  });

  it('без марса доплаты нет; нечётная сумма делится с половинкой', () => {
    // 325 : 200 — разница 125 → 12,5 → 13 грн.
    openStaked({ start: { A: 1, B: 200 } });
    expect(lines().slice(1)).toEqual(['Вы → Мы: 13 грн', 'разница 125 · 1 грн за 10 очков = 13 грн', 'по 6,5 грн с игрока']);
  });

  it('за партию: цена партии, марс ×2 и что получилось; по половине с игрока', () => {
    openStaked({ stake: stakeByMatch() });
    expect(lines()).toEqual(['Расчёт', 'Вы → Мы: 200 грн', 'за партию 100 грн · марс ×2 = 200 грн', 'по 100 грн с игрока']);
  });

  it('за партию без марса: только цена партии', () => {
    // 324 : 200 — не марс.
    openStaked({ stake: stakeByMatch(), start: { A: 0, B: 200 } });
    expect(lines()).toEqual(['Расчёт', 'Вы → Мы: 100 грн', 'за партию 100 грн', 'по 50 грн с игрока']);
  });

  it('за партию, без победителя — рассчитываться не за что', () => {
    openStaked({ stake: stakeByMatch(), hands: [hands.made()] });
    expect(lines()).toEqual(['Расчёт', 'Победителя нет — рассчитываться не за что', '100 грн за партию · марс ×2']);
  });

  it('партию завершили без победителя — рассчитываться не за что', () => {
    openStaked({ hands: [hands.made()] });
    expect(screen.getByText('Партия завершена')).toBeTruthy();
    expect(lines()).toEqual(['Расчёт', 'Победителя нет — рассчитываться не за что', '1 грн за 10 очков · марс ×2']);
  });
});
