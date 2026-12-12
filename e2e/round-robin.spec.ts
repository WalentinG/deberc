import { expect, test } from './support/app';

// «Круговая»: 4 игрока, пары меняются от партии к партии; расчёт — по игрокам.

test.describe('круговая', () => {
  test('создать круговую с расчётом → доиграть партию → предложенная пара → доиграть → закончить → таблица и «кто кому»', async ({ app }) => {
    const win = async (team: string) => {
      await app.playHand(team, 162, 'Нет, записать так');
      await app.playHand(team, 162, 'Нет, записать так');
      await app.expectEnd(`Победа «${team}»`);
    };

    await app.open();
    await app.home.newRoundRobin();
    await app.roundRobin.players(['Вася', 'Петя', 'Дима', 'Коля']);
    await app.newMatch.playTo(301);
    await app.newMatch.stake({ mode: 'За партию', price: 100, mars: 'без марса' });
    await app.roundRobin.start();
    await app.sheet.expectOpen();
    await expect(app.roundRobin.line).toHaveText('Круговая · партия 1');

    await test.step('первая партия: Вася·Петя против Дима·Коля — победа Вася·Петя', async () => {
      await win('Вася·Петя');
      await expect(app.endSettlement).toContainText('Дима·Коля → Вася·Петя: 100 грн');
      await expect(app.roundRobin.rematchButton).toHaveCount(0);
      // Предложена следующая пара (ещё не играли), первой и с пометкой.
      await expect(app.roundRobin.nextPairs).toHaveCount(3);
      await expect(app.roundRobin.nextPairs.first()).toContainText('Вася·Дима — Петя·Коля');
      await expect(app.roundRobin.nextPairs.first()).toContainText('предлагаем');
      await expect(app.roundRobin.nextPairs.nth(2)).toContainText('ещё раз теми же');
    });

    await test.step('предложенная пара: стол, потом новая партия с теми же правилами и расчётом', async () => {
      await app.roundRobin.nextPairs.first().click();
      // Стол для новых пар (порядок за столом в круговой — всегда), потом «Начать партию».
      await app.page.getByRole('button', { name: app.t('Начать партию') }).click();
      await app.sheet.expectOpen();
      await app.sheet.expectTitle('До 301 · Клабор');
      await expect(app.roundRobin.line).toHaveText('Круговая · партия 2');
      await expect(app.sheet.stakeLine).toContainText('100 грн за партию');
      await win('Петя·Коля');
    });

    await test.step('закончить круговую → таблица игроков и «кто кому»', async () => {
      await app.roundRobin.finishOnEnd();
      await app.roundRobin.openTable();
      await app.roundRobin.expectOpen('2 партии · закончена');
      expect(await app.roundRobin.table()).toEqual([
        '1 | Петя | 2–0 | +648 | 2 | +100 грн',
        '2 | Вася | 1–1 | 0 | 1 | 0 грн',
        '2 | Коля | 1–1 | 0 | 1 | 0 грн',
        '4 | Дима | 0–2 | −648 | — | −100 грн',
      ]);
      await expect(app.roundRobin.debts).toHaveText(['Дима → Петя: 100 грн']);
      await expect(app.roundRobin.rows).toHaveCount(2);
      expect(await app.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });

    await test.step('после перезапуска круговая на месте', async () => {
      await app.restart();
      await app.home.openHistory();
      await expect(app.roundRobin.historyHead).toContainText('Круговая · Вася, Петя, Дима, Коля');
    });
  });
});
