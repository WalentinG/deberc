import type { Page } from '@playwright/test';
import { expect, test } from './support/app';

// Анонимная статистика в настоящем браузере. Сборка e2e — без ключей (VITE_POSTHOG_KEY / VITE_GA_ID пусты):
// события собирает заглушка — массив window.__KLABOR_ANALYTICS__, который тест кладёт до загрузки приложения.

const SINK = '__KLABOR_ANALYTICS__';
interface Recorded {
  type: string;
  name: string;
  props: Record<string, unknown>;
}

const withSink = (page: Page) => page.addInitScript((key) => ((window as unknown as Record<string, unknown>)[key] = []), SINK);
const recorded = (page: Page) => page.evaluate((key) => (window as unknown as Record<string, Recorded[]>)[key] ?? [], SINK) as Promise<Recorded[]>;
const names = async (page: Page) => (await recorded(page)).filter((r) => r.type !== 'user' && r.type !== 'identify').map((r) => r.name);

/** Идут ли элементы `expected` в `list` по порядку (между ними может быть что угодно). */
const inOrder = (list: string[], expected: string[]) => {
  let i = 0;
  for (const name of list) if (name === expected[i]) i++;
  return i === expected.length;
};

test.describe('анонимная статистика', () => {
  test('партия собирает ожидаемую последовательность событий — без имён команд', async ({ app, page }) => {
    await withSink(page);
    await app.open();
    await app.startMatch(async (a) => {
      await a.newMatch.teamName(1, 'Зорро');
      await a.newMatch.teamName(2, 'Бэтмен');
    });
    await app.sheet.addHand();
    await app.hand.points(100);
    await app.hand.save();
    await app.sheet.finish();

    const list = await names(page);
    const expected = ['app_open', 'screen_view', 'match_draft_opened', 'screen_view', 'match_created', 'screen_view', 'hand_recorded', 'ui_action', 'dialog_answered', 'match_finished'];
    expect(inOrder(list, expected), list.join(', ')).toBe(true);

    const events = await recorded(page);
    expect(events.find((e) => e.name === 'match_created')?.props).toMatchObject({ kind: 'new', preset: 'klabor', target: 1001, series: 'none' });
    expect(events.find((e) => e.name === 'hand_recorded')?.props).toMatchObject({ mode: 'normal', outcome: 'made', input: 'system', hand_no: 1 });
    expect(events.find((e) => e.name === 'match_finished')?.props).toMatchObject({ hands: 1, early: true });
    expect(events.find((e) => e.name === 'app_open')?.props).toMatchObject({ source: 'browser', has_backend: false });
    // Свойства пользователя — снимок настроек.
    expect(events.find((e) => e.type === 'user')?.props).toMatchObject({ s_ledger_format: expect.any(String), s_analytics: true });
    expect(JSON.stringify(events)).not.toMatch(/Зорро|Бэтмен/);
  });

  test('выключили «Отправлять анонимную статистику» — событий больше нет, и после перезапуска тоже', async ({ app, page }) => {
    await withSink(page);
    await app.open();
    await app.home.openSettings();
    const toggle = page.getByRole('button', { name: 'Отправлять анонимную статистику' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    const before = (await recorded(page)).length;
    await app.back();
    await app.startMatch();
    expect((await recorded(page)).length).toBe(before);
    await app.restart();
    expect(await recorded(page)).toEqual([]);
  });

  test('без ключей — ни одного запроса к PostHog и Google Analytics', async ({ app, page }) => {
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await app.open();
    await app.startMatch();
    await app.sheet.addHand();
    await app.hand.points(100);
    await app.hand.save();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(requests.filter((u) => /posthog|googletagmanager|google-analytics|analytics\.google/.test(u))).toEqual([]);
    expect(await page.locator('script[data-analytics]').count()).toBe(0);
  });
});
