import { beforeEach, describe, expect, it } from 'vitest';
import type { HandInput } from '../domain/types';
import { hands, rulesWith, stakeByMatch, stakeWith } from '../test/builders';
import { seedMatch, setSettings } from '../test/store';
import { button, currentScreen, freshApp, renderApp, screen, store, within } from '../test/ui';

// Конец партии: статистика — по секции на пару (пометки — как в записке), ачивки пары — в её же секции; кубок,
// график партии; вид экрана.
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
/** Пометки пары: подписи «Терцы: ×3» в порядке показа. */
const marks = (team: string) => [...section(team).querySelectorAll('.end-mark')].map((n) => n.getAttribute('aria-label'));
const played = (team: string) => section(team).querySelector('[data-stat="played"] .stat-value')!.textContent;
/** «За слово 80», «Лучшая сдача 263 №4». */
const extra = (team: string) => [...section(team).querySelectorAll('.team-stats__extra > span')].map((n) => n.textContent);
/** Названия секций в порядке показа. */
const sections = () => [...document.querySelectorAll('.team-stats__name')].map((n) => n.textContent);

describe('Конец партии: статистика пар', () => {
  it('реальная партия: у каждой пары «сыграли игр», пометки «значок ×N» (нули не показываем), «за слово» лучшая и худшая сдача', () => {
    openEnd({ hands: realistic });
    expect(played('Мы')).toBe('3 из 4');
    expect(played('Вы')).toBe('1 из 4');
    expect(marks('Мы')).toEqual(['Терцы: ×3', 'Беллы: ×1', 'Штрафы: −100']);
    expect(marks('Вы')).toEqual(['Полтины: ×1', 'Беллы: ×1', 'Бэйты: ×3', 'Лыжи: ×1', 'Штрафы: −200']);
    // Худшую сдачу не показываем — только лучшую.
    expect(extra('Мы')).toEqual(['За слово 80', 'Лучшая сдача 263 №4']);
    expect(extra('Вы')).toEqual(['За слово 70', 'Лучшая сдача 172 №6']);
    // Плиток больше нет — пометки те же, что в записке (компонент Mark).
    expect(document.querySelector('.stat-tile')).toBeNull();
    expect(section('Мы').querySelector('[data-stat="terz"] .mark')).toBeTruthy();
    expect(section('Мы').querySelector('[data-stat="terz"] .stat-value')!.textContent).toBe('×3');
    expect(document.body.textContent).not.toContain('скоро');
  });

  it('спокойная партия: пометок нет совсем — ни нулевых бэйтов, ни пустой строки', () => {
    openEnd({ rules: rulesWith({ target: 301 }), hands: [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })] });
    expect(marks('Мы')).toEqual([]);
    expect(marks('Вы')).toEqual([]);
    expect(document.querySelector('.end-marks')).toBeNull();
    expect(played('Мы')).toBe('2 из 2');
    // Соперники ни разу не обошли — вместо худшей сдачи прочерк.
    expect(extra('Мы')).toEqual(['За слово 0', 'Лучшая сдача 162 №1']);
    // Пара без единой сдачи в плюс: вместо лучшей сдачи — прочерк.
    expect(played('Вы')).toBe('0 из 0');
    expect(extra('Вы')).toEqual(['За слово 0', 'Лучшая сдача —']);
  });

  it('бэйты — «×2»', () => {
    openEnd({ hands: [hands.bait(), hands.bait()] });
    expect(marks('Мы')).toEqual(['Бэйты: ×2']);
  });

  it('сотня — только у пары, у которой записана', () => {
    openEnd({ rules: rulesWith({ hundred: true }), hands: [hands.made({ combos: { A: ['hundred'], B: [] } })] });
    expect(marks('Мы')).toContain('Сотни: ×1');
    expect(marks('Вы')).toEqual([]);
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
    expect(document.querySelector('.end-score__team--win')).toBeNull();
    expect(played('Мы')).toBe('0 из 1');
    expect(marks('Мы')).toEqual(['Бэйты: ×1']);
    expect(played('Вы')).toBe('1 из 1');
    expect(marks('Вы')).toEqual(['Терцы: ×1', 'Беллы: ×1']);
    expect(extra('Вы')[0]).toBe('За слово 40');
    expect(screen.queryByRole('group', { name: /^Ачивки/ })).toBeNull();
  });

  it('ачивки пары — значками внутри её секции, один раз', async () => {
    const user = openEnd({ hands: realistic });
    const ours = within(section('Мы')).getByRole('group', { name: 'Ачивки — Мы' });
    // «Мы» забрали свой висяк из 3-й сдачи; у «Вы» — мягкие «Два болта подряд» (7-я и 8-я сдачи).
    expect(within(ours).getByRole('button', { name: 'Висельник' })).toBeTruthy();
    expect(within(section('Вы')).getByRole('group', { name: 'Ачивки — Вы' })).toBeTruthy();
    expect(within(section('Вы')).getByRole('button', { name: 'Два болта подряд' }).className).toContain('ach--soft');
    expect(within(section('Вы')).queryByRole('button', { name: 'Висельник' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Висельник' })).toHaveLength(1);
    // Пояснение открывается под значками той же пары.
    await user.click(button('Висельник'));
    expect(within(section('Мы')).getByText('Забрали висячие очки.')).toBeTruthy();
  });
});

describe('Конец партии: пометки — как в записке', () => {
  /** Что видно у пометки терцев «Мы»: значок (svg) или слово. */
  const terz = () => section('Мы').querySelector('[data-stat="terz"]')!;

  it.each(['playful', 'line', 'fill'] as const)('значки «%s» — тот же значок, что в записке', (markStyle) => {
    setSettings({ markStyle });
    openEnd({ hands: realistic });
    expect(terz().querySelector('.mark svg')).toBeTruthy();
    expect(terz().querySelector('.mark')!.getAttribute('aria-label')).toBe('терц');
    expect(terz().querySelector('.tag')).toBeNull();
  });

  it('«Словами» — словами, бэйты и лыжи красной рамкой', () => {
    setSettings({ markStyle: 'words' });
    openEnd({ hands: realistic });
    expect(terz().querySelector('.tag')!.textContent).toBe('терц');
    expect(terz().querySelector('svg')).toBeNull();
    expect(section('Вы').querySelector('[data-stat="bait"] .tag--danger')!.textContent).toBe('бэйт');
  });

  it('«Без пометок» — в статистике всё равно словами (иначе непонятно, что считали)', () => {
    setSettings({ markStyle: 'none' });
    openEnd({ hands: realistic });
    expect(terz().querySelector('.tag')!.textContent).toBe('терц');
    expect(marks('Вы')).toEqual(['Полтины: ×1', 'Беллы: ×1', 'Бэйты: ×3', 'Лыжи: ×1', 'Штрафы: −200']);
  });

  it('бумажный формат записки — пометки словами, как в записке', () => {
    setSettings({ ledgerFormat: 'paper', markStyle: 'playful' });
    openEnd({ hands: realistic });
    expect(terz().querySelector('.tag')!.textContent).toBe('терц');
  });

  it('пометки, скрытые в записке, на итогах всё равно видны', () => {
    setSettings({ markStyle: 'line', hiddenMarks: ['terz', 'fifty', 'bella', 'ski', 'penalty'] });
    openEnd({ hands: realistic });
    expect(marks('Мы')).toEqual(['Терцы: ×3', 'Беллы: ×1', 'Штрафы: −100']);
    expect(marks('Вы')).toEqual(['Полтины: ×1', 'Беллы: ×1', 'Бэйты: ×3', 'Лыжи: ×1', 'Штрафы: −200']);
  });
});

describe('Конец партии: удаление', () => {
  it('корзина вверху: спрашивает, после «Удалить» — обратно туда, откуда пришли (история), без записки этой партии', async () => {
    const matchId = seedMatch({ finished: true, hands: realistic });
    const user = renderApp({ name: 'history' }, { name: 'scoresheet', matchId }, { name: 'end', matchId });
    await user.click(button('Удалить партию'));
    expect(screen.getByRole('alertdialog', { name: 'Удалить партию?' })).toBeTruthy();
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Удалить' }));
    expect(store().matches).toHaveLength(0);
    expect(currentScreen()).toEqual({ name: 'history' });
  });
});

describe('Конец партии: венок и график', () => {
  const chart = () => screen.queryByRole('group', { name: 'График партии' });

  it('есть победитель — вместо кубка лавровый венок: внутри мелко «Победа», крупно имя; целиком — для чтения с экрана', () => {
    openEnd({ hands: realistic });
    const wreath = screen.getByTestId('end-wreath');
    expect(wreath.querySelector('svg.end-wreath__laurel')).toBeTruthy();
    expect(wreath.querySelector('.end-wreath__kicker')!.textContent).toBe('Победа');
    expect(wreath.querySelector('.end-wreath__name')!.textContent).toBe('«Мы»');
    expect(within(wreath).getByText('Победа «Мы»').className).toBe('sr-only');
    expect(screen.queryByRole('img', { name: 'Кубок' })).toBeNull();
    // Очки победителей — в венке, зелёным; проигравшие с очками — под венком.
    expect(screen.getByTestId('end-wreath-total').closest('[data-testid="end-wreath"]')).toBe(wreath);
    expect(wreath.compareDocumentPosition(screen.getByTestId('end-loser')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('длинное имя в венке — мельче, чтобы поместилось', () => {
    openEnd({ hands: realistic, names: { A: 'Вова·Петя', B: 'Киев' } });
    expect(document.querySelector('.end-wreath__name')!.className).toContain('end-wreath__name--s');
  });

  it('без победителя — без венка, просто «Партия завершена»', () => {
    openEnd({ hands: [hands.made()] });
    expect(screen.getByText('Партия завершена')).toBeTruthy();
    expect(screen.queryByTestId('end-wreath')).toBeNull();
  });

  it('график внизу, под статистикой: линии обеих пар, цель пунктиром, события сдач полосками, легенда', () => {
    openEnd({ hands: realistic });
    const g = chart()!;
    expect(section('Вы').compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(g.querySelectorAll('polyline')).toHaveLength(2);
    // Линия победителей — зелёная, вторая — приглушённая.
    expect(g.querySelector('[data-team="A"]')!.getAttribute('class')).toContain('end-chart__team--success');
    expect(g.querySelector('[data-team="B"]')!.getAttribute('class')).toContain('end-chart__team--hint');
    expect(g.querySelector('[data-chart="target"]')!.textContent).toBe('1001');
    // Бэйты, висяк, лыжа, штрафы — полосками (3-й бэйт «Вы» — ещё и штраф за бэйты); значков и комбинаций нет.
    const bands = [...g.querySelectorAll('[data-event]')];
    expect(bands.map((e) => [e.getAttribute('data-hand'), e.getAttribute('data-event'), e.getAttribute('data-owner')])).toEqual([
      ['2', 'bait', 'B'],
      ['3', 'hanging', 'A'],
      ['4', 'ski', 'B'],
      ['5', 'penalty', 'A'],
      ['7', 'bait', 'B'],
      ['8', 'bait', 'B'],
      ['8', 'penalty', 'B'],
    ]);
    expect(g.querySelectorAll('[data-event] svg')).toHaveLength(0);
    // Полоска — цветом токена, мягко; кант сверху — цветом линии пары.
    const bait = bands[0]!.querySelector('rect')!;
    expect(bait.style.fill).toBe('var(--dn-danger)');
    expect(Number(bait.style.fillOpacity)).toBeLessThan(0.3);
    expect(bands[0]!.querySelector('.end-chart__cap')!.getAttribute('class')).toContain('end-chart__team--hint');
    expect(bands[1]!.querySelector('.end-chart__cap')!.getAttribute('class')).toContain('end-chart__team--success');
    // Две части 8-й сдачи — рядом, поровну, на всю высоту.
    const [b8, p8] = [bands[5]!, bands[6]!].map((b) => b.querySelector('rect')!);
    expect(Number(p8!.getAttribute('x'))).toBeCloseTo(Number(b8!.getAttribute('x')) + Number(b8!.getAttribute('width')));
    expect(p8!.getAttribute('width')).toBe(b8!.getAttribute('width'));
    expect(p8!.getAttribute('height')).toBe(b8!.getAttribute('height'));
    // Легенда: пары и образцы полосок бывших событий.
    expect(g.querySelector('.end-chart__legend')!.textContent).toBe('МыВыбэйтлыжаштрафвисяк');
    expect([...g.querySelectorAll('[data-legend]')].map((k) => k.getAttribute('data-legend'))).toEqual(['bait', 'ski', 'penalty', 'hanging']);
    // Итоги у концов линий.
    expect([...g.querySelectorAll('.end-chart__end')].map((n) => n.textContent).sort()).toEqual(['1019', '127']);
  });

  it('в легенде — только события, которые были', () => {
    openEnd({ rules: rulesWith({ target: 301 }), hands: [hands.made({ cardsA: 162 }), hands.bait({ playing: 'B', cardsA: 120 }), hands.made({ cardsA: 162 })] });
    expect(chart()!.querySelectorAll('[data-event]')).toHaveLength(1);
    expect(chart()!.querySelector('.end-chart__legend')!.textContent).toBe('МыВыбэйт');
  });

  it('спокойная партия — график без событий и без легенды событий', () => {
    openEnd({ rules: rulesWith({ target: 301 }), hands: [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })] });
    expect(chart()!.querySelectorAll('[data-event]')).toHaveLength(0);
    expect(chart()!.querySelector('.end-chart__legend')!.textContent).toBe('МыВы');
  });

  it('без сдач — графика нет', () => {
    openEnd({ hands: [] });
    expect(chart()).toBeNull();
  });
});

describe('Конец партии: вид экрана', () => {
  it('внизу — одна кнопка «Реванш»; вверху — «Закрыть» и капсула «Поделиться» + «Записка» + «Удалить» без «⋯»', () => {
    openEnd({ hands: realistic });
    const footer = document.querySelector('.screen__footer')!;
    expect([...footer.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Реванш']);
    const top = document.querySelector('.topbar') as HTMLElement;
    expect(within(top).getByRole('button', { name: 'Закрыть' })).toBeTruthy();
    // Капсула значков: самые нужные действия видны сразу, «⋯» не нужно.
    const pill = within(top).getByRole('group', { name: 'Действия' });
    expect(within(pill).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Поделиться', 'Посмотреть записку', 'Удалить партию']);
    expect(within(pill).getAllByRole('button').every((b) => b.querySelector('svg') && b.textContent === '')).toBe(true);
    expect(screen.queryByRole('button', { name: /^Ещё/ })).toBeNull();
    expect(footer.contains(button('Посмотреть записку'))).toBe(false);
    expect(screen.getByText('Победа «Мы»').closest('.hero')).toBeTruthy();
    expect(screen.getByTestId('end-wreath-total').textContent).toBe('1019');
    expect(screen.queryByRole('button', { name: /Поделиться в чат|Поделиться картинкой/ })).toBeNull();
  });

  it('«Посмотреть записку» → записка этой партии; «Итоги партии» возвращает на итоги, «Закрыть» — туда, откуда пришли', async () => {
    const matchId = seedMatch({ finished: true, hands: realistic });
    const user = renderApp({ name: 'history' }, { name: 'end', matchId });
    await user.click(button('Посмотреть записку'));
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
    await user.click(button('Итоги партии'));
    expect(currentScreen()).toEqual({ name: 'end', matchId });
    await user.click(button('Закрыть'));
    expect(currentScreen()).toEqual({ name: 'history' });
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
