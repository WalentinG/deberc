import { waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { baitsCount, bellasCount, duration, handsCount, terzesCount, presetName, ruleChips, shortDate } from '../format';
import { detectLang, getLang, LANGS, setLang, t } from '../i18n';
import { UK } from '../i18n/uk';
import { DISPUTES } from '../help/disputes';
import type { Screen } from '../store';
import { hands, klabor, rulesWith, stakeByMatch, stakeWith } from '../test/builders';
import { seedMatch, seedRoundRobin, seedSeries, setSettings } from '../test/store';
import { button, currentScreen, freshApp, group, isOn, renderApp, screen, store } from '../test/ui';

// Язык интерфейса: переключатель в настройках и украинский перевод ключевых экранов.

beforeEach(freshApp);

/** Буквы, которых нет в украинском алфавите: если они на экране — строка осталась без перевода. */
const RUSSIAN_ONLY = /[ыэъёЫЭЪЁ]/;

/** Все, что видит и слышит (скринридер) пользователь на экране. */
function visibleStrings(): string[] {
  const attrs = [...document.querySelectorAll('[aria-label], [placeholder], [title]')].flatMap((el) =>
    ['aria-label', 'placeholder', 'title'].map((a) => el.getAttribute(a) ?? ''),
  );
  const texts = [...document.body.querySelectorAll('*')]
    .filter((el) => el.children.length === 0)
    .map((el) => el.textContent ?? '');
  return [...texts, ...attrs].map((s) => s.trim()).filter(Boolean);
}
const untranslated = () => [...new Set(visibleStrings().filter((s) => RUSSIAN_ONLY.test(s)))];

/** Партия с украинскими названиями команд (в названиях по умолчанию «Мы/Вы» есть «ы»). */
const seedUk = (options: Parameters<typeof seedMatch>[0] = {}) => seedMatch({ names: { A: 'Одеса', B: 'Київ' }, ...options });
const openUk = (at?: Screen, ...then: Screen[]) => {
  setSettings({ language: 'uk' });
  return renderApp(at, ...then);
};

describe('переключатель языка в настройках', () => {
  it('по умолчанию русский; «Українська» переключает интерфейс сразу и сохраняется', async () => {
    const user = renderApp({ name: 'settings' });
    const langs = group('Язык интерфейса');
    expect(LANGS.map((l) => l.title)).toEqual(['Русский', 'Українська']);
    // На кнопках коротко «RU | UA», а скринридер читает полные названия языков.
    expect(langs.getAllByRole('button').map((b) => [b.textContent, b.getAttribute('aria-label')])).toEqual([
      ['RU', 'Русский'],
      ['UA', 'Українська'],
    ]);
    expect(screen.getByText('Язык')).toBeTruthy();
    expect(isOn(langs.getByRole('button', { name: 'Русский' }))).toBe(true);
    expect(screen.getByText('Настройки')).toBeTruthy();

    await user.click(langs.getByRole('button', { name: 'Українська' }));
    expect(store().settings.language).toBe('uk');
    expect(getLang()).toBe('uk');
    expect(document.documentElement.lang).toBe('uk');
    expect(screen.getByText('Налаштування')).toBeTruthy();
    expect(screen.queryByText('Настройки')).toBeNull();
    expect(JSON.parse(localStorage.getItem('deberts-notes')!).state.settings.language).toBe('uk');
    // Экран при смене языка не закрывается.
    expect(currentScreen()).toEqual({ name: 'settings' });
  });

  it('обратно на русский', async () => {
    const user = openUk({ name: 'settings' });
    const russian = screen.getByRole('button', { name: 'Русский' });
    expect(isOn(screen.getByRole('button', { name: 'Українська' }))).toBe(true);
    // В украинском интерфейсе подписи кнопок и названия языков те же.
    expect(group('Мова інтерфейсу').getAllByRole('button').map((b) => [b.textContent, b.getAttribute('aria-label')])).toEqual([
      ['RU', 'Русский'],
      ['UA', 'Українська'],
    ]);
    await user.click(russian);
    expect(store().settings.language).toBe('ru');
    expect(screen.getByText('Настройки')).toBeTruthy();
    expect(document.documentElement.lang).toBe('ru');
  });

  it('язык не задан: берется из Telegram/браузера — украинский только для uk', () => {
    expect(detectLang('uk')).toBe('uk');
    expect(detectLang('uk-UA')).toBe('uk');
    expect(detectLang('ru')).toBe('ru');
    expect(detectLang('en-US')).toBe('ru');
    expect(detectLang(undefined)).toBe('ru');
    // В тестах язык браузера не украинский.
    renderApp();
    expect(getLang()).toBe('ru');
    expect(button('+ Новая партия')).toBeTruthy();
  });
});

describe('украинский интерфейс: ключевые экраны', () => {
  it('главная', () => {
    seedUk({ rules: rulesWith({ target: 301 }), hands: [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })], finished: true });
    seedUk({ hands: [hands.made(), hands.bait()] });
    openUk();
    expect(button('+ Нова партія')).toBeTruthy();
    expect(document.querySelector('.home-current')).toBeTruthy();
    expect(button('Продовжити')).toBeTruthy();
    expect(screen.getByText('Триває · роздача 3 · роздають Одеса')).toBeTruthy();
    expect(untranslated()).toEqual([]);
  });

  it('новая партия: команды по умолчанию «Ми» и «Ви»', async () => {
    const user = openUk();
    await user.click(button('+ Нова партія'));
    expect(screen.getByText('Нова партія')).toBeTruthy();
    expect(store().draft!.names).toEqual({ A: 'Ми', B: 'Ви' });
    expect(untranslated()).toEqual([]);
    await user.click(button('Почати партію'));
    expect(store().matches[0]!.teams.A.name).toBe('Ми');
    expect(currentScreen().name).toBe('scoresheet');
    expect(untranslated()).toEqual([]);
  });

  it('записка: шапка, сдачи, меню «⋯»', async () => {
    const matchId = seedUk({ hands: [hands.made({ combos: { A: ['terz'], B: [] }, bella: 'A' }), hands.bait(), hands.ski(), hands.hanging({ playing: 'B' }), hands.penalty()] });
    const user = openUk({ name: 'scoresheet', matchId });
    expect(button('+ Роздача')).toBeTruthy();
    expect(screen.getByText('Роздача 6 · роздають Одеса')).toBeTruthy();
    expect(button('Роздача 2, виправити')).toBeTruthy();
    expect(untranslated()).toEqual([]);

    await user.click(button(/^Ще/));
    expect(button(/^Скасувати останню роздачу/)).toBeTruthy();
    expect(button(/^Завершити партію/)).toBeTruthy();
    expect(button(/^Видалити партію/)).toBeTruthy();
    expect(untranslated()).toEqual([]);

    await user.click(button(/^Видалити партію/));
    expect(screen.getByRole('alertdialog', { name: 'Видалити партію?' })).toBeTruthy();
    expect(untranslated()).toEqual([]);
  });

  it.each(['paper', 'symbols', 'stacked'] as const)('записка «%s» со стрелкой «кто сдавал» / буквой на бумаге', (ledgerFormat) => {
    const matchId = seedUk({ hands: [hands.made(), hands.bait()] });
    setSettings({ ledgerFormat, dealerStyle: ledgerFormat === 'stacked' ? 'arrow' : 'icon' });
    openUk({ name: 'scoresheet', matchId });
    expect(untranslated()).toEqual([]);
    // Подпись стрелки для скринридера и буква на бумаге — тоже по-украински.
    if (ledgerFormat === 'stacked') expect(document.querySelector('.dealer-arrow')!.getAttribute('aria-label')).toBe(UK['сдавали']);
    if (ledgerFormat === 'paper') expect(document.querySelector('.paper')!.textContent).toContain(` ${UK['с']}`);
  });

  it.each(['words', 'none', 'playful'] as const)('записка со значками «%s» и пометкой «кто сдавал» — пометки тоже переведены', (markStyle) => {
    const matchId = seedUk({ hands: [hands.made({ combos: { A: ['terz'], B: [] }, bella: 'A' }), hands.bait(), hands.ski(), hands.penalty()] });
    setSettings({ markStyle, ledgerFormat: 'classic', dealerStyle: 'icon', ledgerAlign: 'mirror' });
    openUk({ name: 'scoresheet', matchId });
    expect(untranslated()).toEqual([]);
  });

  it('ввод сдачи: все режимы', async () => {
    const matchId = seedUk({ rules: rulesWith({ hundred: true, penaltyWithScore: true }), hands: [hands.made()] });
    const user = openUk({ name: 'scoresheet', matchId }, { name: 'hand', matchId });
    expect(screen.getByText('Роздача 2')).toBeTruthy();
    expect(screen.getByText('Гра 162')).toBeTruthy();
    expect(button('Записати')).toBeTruthy();
    expect(untranslated()).toEqual([]);

    const chipOf = (name: RegExp) => [...document.querySelectorAll<HTMLElement>('.chip--dashed')].find((c) => name.test(c.textContent!))!;
    await user.type(document.querySelector('.entry-input')!, '100');
    expect(untranslated()).toEqual([]); // сыграли
    await user.clear(document.querySelector('.entry-input')!);
    await user.type(document.querySelector('.entry-input')!, '50');
    expect(untranslated()).toEqual([]); // бэйт по очкам
    await user.clear(document.querySelector('.entry-input')!);
    await user.type(document.querySelector('.entry-input')!, '81');
    expect(untranslated()).toEqual([]); // висяк
    await user.type(document.querySelector('.entry-input')!, '9');
    expect(untranslated()).toEqual([]); // подсказка о лимите

    await user.click(chipOf(/^Бейт/));
    expect(untranslated()).toEqual([]);
    await user.click(chipOf(/^Лижа/));
    expect(untranslated()).toEqual([]);
    await user.click(chipOf(/^Штраф/));
    expect(untranslated()).toEqual([]);
    await user.click(document.querySelector('.toggle[aria-label="Записати роздачу"]')!);
    await user.click(document.querySelector('.toggle[aria-label="Перероздає той самий"]')!);
    expect(untranslated()).toEqual([]);
  });

  it('ввод сдачи: вопрос «похоже на лыжу»', async () => {
    const matchId = seedUk();
    const user = openUk({ name: 'scoresheet', matchId }, { name: 'hand', matchId });
    await user.type(document.querySelector('.entry-input')!, '162');
    await user.click(button('Записати'));
    expect(screen.getByRole('alertdialog', { name: 'Лижа у «Київ»?' })).toBeTruthy();
    expect(untranslated()).toEqual([]);
  });

  it('ввод сдачи: подсказки о комбинациях', async () => {
    setSettings({ wordInput: 'combos' });
    const matchId = seedUk({ rules: rulesWith({ hundred: true }) });
    const user = openUk({ name: 'scoresheet', matchId }, { name: 'hand', matchId });
    const teamChips = (i: number) => [...document.querySelectorAll('.combo-team')][i]!.querySelectorAll<HTMLElement>('.chip');
    await user.click(teamChips(0)[0]!);
    await user.click(teamChips(1)[0]!); // комбинации уже у соперников
    expect(untranslated()).toEqual([]);
    for (let i = 0; i < 4; i++) await user.click(teamChips(0)[0]!); // больше четырех
    expect(untranslated()).toEqual([]);
    expect(document.querySelector('.result__title.danger')?.textContent ?? '').not.toBe('');
  });

  it.each([
    ['настройки', { name: 'settings' }],
    ['вид записки', { name: 'viewSettings' }],
    ['правила', { name: 'rules', scope: 'defaults' }],
    ['формат счета', { name: 'ledgerFormat' }],
    ['значки', { name: 'markStyle' }],
    ['шрифт', { name: 'ledgerFont' }],
    ['кто сдавал', { name: 'dealerStyle' }],
    ['порядок сдач', { name: 'handOrder' }],
    ['оформление', { name: 'appearance' }],
    ['история (пустая)', { name: 'history' }],
    ['справка: как вести записку', { name: 'helpHowTo' }],
    ['справка: правила', { name: 'helpRules' }],
    ['справка: спорные сдачи', { name: 'helpDisputes' }],
    ['профиль (не вошли)', { name: 'profile' }],
    ['приглашение (вне Telegram)', { name: 'invite', code: 'Ab3dEf9hIjKl' }],
    ['общий доступ (нет связи)', { name: 'share', entity: 'roundRobin', id: 'rr1' }],
  ] as [string, Screen][])('%s', (_name, at) => {
    openUk(at);
    expect(untranslated()).toEqual([]);
  });

  it('помощник для спорных сдач: вопросы и раскрытые ответы — по-украински', async () => {
    const user = openUk({ name: 'settings' });
    await user.click(button(/^Помічник для спірних роздач/));
    expect(screen.getByText('Спірні роздачі')).toBeTruthy();
    for (const d of DISPUTES) {
      await user.click(button(d.question.uk));
      expect(screen.getByText(d.answer.uk)).toBeTruthy();
      if (d.inApp) expect(screen.getByText('У застосунку')).toBeTruthy();
      expect(untranslated()).toEqual([]);
    }
  });

  it.each(['playful', 'words', 'none'] as const)('записка законченной партии: пометка победы (%s) переведена', (markStyle) => {
    const matchId = seedUk({ rules: rulesWith({ target: 301 }), hands: [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })], finished: true });
    setSettings({ markStyle });
    openUk({ name: 'scoresheet', matchId });
    expect(untranslated()).toEqual([]);
    const win = markStyle === 'playful' ? document.querySelector(`[aria-label="${UK['победа']}"]`) : [...document.querySelectorAll('.tag')].find((t) => t.textContent === UK['победа']);
    expect(win).toBeTruthy();
  });

  it('новая партия с начальным счетом и записка с ним', async () => {
    const user = openUk();
    await user.click(button('+ Нова партія'));
    await user.click(button(UK['Начальный счет']!));
    expect(untranslated()).toEqual([]);
    await user.type(screen.getByLabelText('Початковий рахунок «Ми»'), '900');
    await user.click(button('Почати партію'));
    expect(document.querySelector('.ledger__row--start')!.textContent).toContain(UK['начало']);
    expect(untranslated()).toEqual([]);
  });

  it('шапка законченной партии: «перемога» и «програли»', () => {
    const matchId = seedUk({ start: { A: 900, B: 400 }, hands: [hands.made({ cardsA: 120 })], finished: true });
    openUk({ name: 'scoresheet', matchId });
    expect(document.querySelector('.score-card__won')!.textContent).toContain(UK['победа']);
    expect(document.body.textContent).toContain(UK['проиграли']);
    expect(untranslated()).toEqual([]);
  });

  it('конец партии: статистика по парам и ачивки', async () => {
    // Все строки статистики, включая необязательные: сотни, лыжи, штрафы, штраф за бэйт, номер лучшей сдачи.
    const theirBait = hands.bait({ playing: 'B', cardsA: 100 });
    const matchId = seedUk({
      rules: rulesWith({ hundred: true }),
      start: { A: 438, B: 700 },
      hands: [hands.ski({ combos: { A: ['terz', 'hundred'], B: [] }, bella: 'A' }), theirBait, theirBait, theirBait],
      finished: true,
    });
    const user = openUk({ name: 'end', matchId });
    expect(screen.getByText('Перемога «Одеса»')).toBeTruthy();
    const ours = screen.getByRole('group', { name: 'Статистика — Одеса' });
    expect([...ours.querySelectorAll('.stat-label')].map((n) => n.textContent)).toEqual(['Зіграли ігор']);
    expect([...ours.querySelectorAll('.end-mark')].map((n) => n.getAttribute('aria-label'))).toEqual(['Терци: ×1', 'Сотні: ×1', 'Бели: ×1']);
    const theirs = screen.getByRole('group', { name: 'Статистика — Київ' });
    expect([...theirs.querySelectorAll('.end-mark')].map((n) => n.getAttribute('aria-label')!.split(':')[0])).toEqual(['Бейти', 'Лижі', 'Штрафи']);
    // График партії: підписи й легенда — українською.
    expect(screen.getByRole('group', { name: 'Графік партії' }).querySelector('.end-chart__legend')!.textContent).toContain('бейт');
    expect(document.querySelector('.end-wreath__kicker')!.textContent).toBe('Перемога');
    expect(ours.querySelector('.team-stats__extra')!.textContent).toContain('За слово');
    expect(ours.querySelector('.team-stats__extra')!.textContent).toContain('Найкраща роздача');
    expect(ours.textContent).toContain('1 з 1');
    expect(button('Переглянути записку')).toBeTruthy();
    expect(button('Поділитися')).toBeTruthy();
    await user.click(button('Сотник'));
    expect(screen.getByText('Оголосили сотню.')).toBeTruthy();
    expect(button('Усі ачивки ›')).toBeTruthy();
    expect(untranslated()).toEqual([]);
  });

  it('расчет: новая партия, записка с меню «⋯», экран расчета и итоги', async () => {
    const user = openUk();
    await user.click(button('+ Нова партія'));
    await user.click(button('Розрахунок'));
    expect(group('За скільки очок').getAllByRole('button').map((b) => b.textContent)).toEqual(['за 1 очко', 'за 10 очок', 'за 100 очок']);
    await user.click(group('Марс').getByRole('button', { name: 'марс + сума' }));
    expect(screen.getByLabelText('Доплата за марс')).toBeTruthy();
    expect(screen.getByTestId('stake-example').textContent).toBe('Наприклад: 1001 : 700 → 30 грн · 1001 : 400 → 160 грн (марс +100 грн)');
    expect(untranslated()).toEqual([]);
    await user.clear(screen.getByLabelText('Ставка'));
    expect(screen.getByRole('alert').textContent).toBe('Вкажіть ставку — більше нуля');
    await user.type(screen.getByLabelText('Ставка'), '1');
    await user.click(button('Почати партію'));
    expect(screen.getByTestId('stake-line').textContent).toBe('Розрахунок: 1 грн за 10 очок · марс +100 грн');
    await user.click(button('Ще'));
    await user.click(button(/^Налаштування партії/));
    expect(currentScreen().name).toBe('matchSettings');
    expect(button('Зберегти')).toBeTruthy();
    expect(untranslated()).toEqual([]);
  });

  it('расчет «за партию»: новая партия, записка и итоги', async () => {
    const user = openUk();
    await user.click(button('+ Нова партія'));
    await user.click(button('Розрахунок'));
    expect(group('Спосіб розрахунку').getAllByRole('button').map((b) => b.textContent)).toEqual(['За очки', 'За партію']);
    await user.click(group('Спосіб розрахунку').getByRole('button', { name: 'За партію' }));
    expect(screen.getByTestId('stake-example').textContent).toBe('Програли — 100 грн, з марсом — 200 грн');
    expect(untranslated()).toEqual([]);
    await user.clear(screen.getByLabelText('Ціна партії'));
    expect(screen.getByRole('alert').textContent).toBe('Вкажіть ціну партії — більше нуля');
    await user.type(screen.getByLabelText('Ціна партії'), '100');
    await user.click(button('Почати партію'));
    expect(screen.getByTestId('stake-line').textContent).toBe('Розрахунок: 100 грн за партію · марс ×2');
    expect(untranslated()).toEqual([]);
  });

  it('расчет «за партию» на экране итогов', () => {
    const big = hands.made({ cardsA: 162 });
    const matchId = seedUk({ rules: rulesWith({ target: 301 }), hands: [big, big], finished: true, stake: stakeByMatch() });
    openUk({ name: 'end', matchId });
    expect([...screen.getByRole('group', { name: 'Розрахунок' }).children].map((n) => n.textContent)).toEqual([
      'Розрахунок',
      'Київ → Одеса: 200 грн',
      'за партію 100 грн · марс ×2 = 200 грн',
      'по 100 грн з гравця',
    ]);
    expect(untranslated()).toEqual([]);
  });

  it('расчет на экране итогов', () => {
    const big = hands.made({ cardsA: 162 });
    const matchId = seedUk({ rules: rulesWith({ target: 301 }), hands: [big, big], finished: true, stake: stakeWith() });
    openUk({ name: 'end', matchId });
    expect([...screen.getByRole('group', { name: 'Розрахунок' }).children].map((n) => n.textContent)).toEqual([
      'Розрахунок',
      'Київ → Одеса: 64 грн',
      'різниця 324 · 1 грн за 10 очок = 32 грн · марс ×2',
      'по 32 грн з гравця',
    ]);
    expect(untranslated()).toEqual([]);
  });

  it('история с партиями', () => {
    seedUk({ rules: rulesWith({ target: 301 }), hands: [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })], finished: true });
    seedUk({ hands: [hands.made()] });
    openUk({ name: 'history' });
    expect(untranslated()).toEqual([]);
  });

  it('серия: экран серии со значком «Закончить» и подтверждением, записка, итоги, главная, история, новая партия', async () => {
    const big = hands.made({ cardsA: 162 });
    const names = { A: 'Одеса', B: 'Київ' };
    const game = (over: Parameters<typeof seedMatch>[0] = {}) => ({ names, rules: rulesWith({ target: 301 }), hands: [big, big], finished: true, stake: stakeByMatch({ mars: 'none' }), ...over });
    setSettings({ seriesEnabled: true });
    const { ids, seriesId } = seedSeries([game(), game(), game({ hands: [big], finished: false })]);
    const user = openUk({ name: 'series', seriesId });
    expect(screen.getByText('Серія')).toBeTruthy();
    expect(screen.getByText('3 партії · триває')).toBeTruthy();
    expect(screen.getByText('Київ → Одеса: 200 грн')).toBeTruthy();
    expect(screen.getByText('по 100 грн з гравця')).toBeTruthy();
    expect(untranslated()).toEqual([]);
    await user.click(button('Закінчити серію'));
    expect(screen.getByText('Закінчити серію?')).toBeTruthy();
    expect(untranslated()).toEqual([]);
    await user.click(button('Скасувати'));

    for (const at of [{ name: 'scoresheet', matchId: ids[2]! }, { name: 'end', matchId: ids[1]! }, { name: 'home' }, { name: 'history' }] as Screen[]) {
      store().reset(at);
      await waitFor(() =>
        expect(screen.queryAllByTestId('series-line').length + screen.queryAllByRole('group', { name: 'Серія' }).length).toBeGreaterThan(0),
      );
      expect(untranslated()).toEqual([]);
    }
    store().goHome();
    expect((await screen.findByTestId('series-line')).textContent).toBe('Серія · партія 3 · 2 : 0');
    expect(screen.getByText('Нещодавні партії')).toBeTruthy();

    store().reset({ name: 'seriesSettings' });
    expect(await screen.findByRole('button', { name: 'Реванш продовжує серію' })).toBeTruthy();
    expect(untranslated()).toEqual([]);

    store().startDraft(store().matches.find((m) => m.id === ids[1]));
    store().reset({ name: 'newMatch' });
    expect(await screen.findByRole('button', { name: 'почати нову серію' })).toBeTruthy();
    expect(untranslated()).toEqual([]);
  });
});

describe('украинский интерфейс: круговая', () => {
  it('новая круговая, итоги с выбором пары, экран круговой, расчет только для чтения, главная, история', async () => {
    const players = ['Олег', 'Петро', 'Іван', 'Юрій'];
    const big = (team: 'A' | 'B') => hands.made({ playing: team, cardsA: team === 'A' ? 162 : 0 });
    const { ids, id } = seedRoundRobin(players, [{ layout: 0, hands: [big('A'), big('A')], finished: true }, { layout: 1, hands: [big('B')] }], {
      rules: rulesWith({ target: 301 }),
      stake: stakeByMatch({ mars: 'none' }),
    });
    store().startRoundRobinDraft();
    const user = openUk({ name: 'newRoundRobin' });
    expect(screen.getByText('Нова кругова')).toBeTruthy();
    await user.click(button('Розрахунок'));
    expect(untranslated()).toEqual([]);

    for (const at of [
      { name: 'end', matchId: ids[0]! },
      { name: 'roundRobin', id },
      { name: 'stake', matchId: ids[1]! },
      { name: 'scoresheet', matchId: ids[1]! },
      { name: 'home' },
      { name: 'history' },
    ] as Screen[]) {
      store().reset(at);
      await waitFor(() => expect(currentScreen()).toEqual(at));
      expect(untranslated()).toEqual([]);
    }
    store().reset({ name: 'roundRobin', id });
    await user.click(await screen.findByRole('button', { name: 'Закінчити кругову' }));
    expect(screen.getByText('Закінчити кругову?')).toBeTruthy();
    expect(untranslated()).toEqual([]);
  });
});

describe('форматирование и словарь', () => {
  it('числа и даты по-украински', () => {
    setLang('uk');
    expect([1, 2, 5, 21].map(handsCount)).toEqual(['1 роздача', '2 роздачі', '5 роздач', '21 роздача']);
    expect([1, 2, 5].map(baitsCount)).toEqual(['1 бейт', '2 бейти', '5 бейтів']);
    expect([1, 2, 5].map(terzesCount)).toEqual(['1 терц', '2 терци', '5 терців']);
    expect([1, 2, 5].map(bellasCount)).toEqual(['1 бела', '2 бели', '5 бел']);
    const now = new Date(2026, 11, 9, 12).getTime();
    expect(shortDate(now, now)).toBe('Сьогодні');
    expect(shortDate(new Date(2026, 11, 5, 12).getTime(), now)).toBe('5 гру');
    expect(duration(72 * 60_000)).toBe('1 год 12 хв');
    expect(presetName(rulesWith({ baitPenalty: 50 }))).toBe('Свої');
    expect(ruleChips(klabor).some((c) => RUSSIAN_ONLY.test(c))).toBe(false);
  });

  it('в переводах те же переменные {0}, {1}…, что и в ключах, и нет русских букв', () => {
    const vars = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort().join();
    for (const [key, value] of Object.entries(UK)) {
      expect(vars(value), key).toBe(vars(key));
      expect(RUSSIAN_ONLY.test(value), `${key} → ${value}`).toBe(false);
    }
  });

  it('без перевода строка остается русской, а не пропадает', () => {
    setLang('uk');
    expect(t('строка, которой нет в словаре')).toBe('строка, которой нет в словаре');
  });
});
