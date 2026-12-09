import { waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACHIEVEMENTS, type AchievementDef } from '../domain/achievements';
import { setLang, t } from '../i18n';
import { setSettings } from '../test/store';
import { button, currentScreen, freshApp, renderApp, screen } from '../test/ui';

// Справка «Ачивки»: все ачивки из ACHIEVEMENTS — значок, название, за что, условие; мягкие и серии — своими группами.

beforeEach(freshApp);

const defs = ACHIEVEMENTS as readonly AchievementDef[];
const items = () => [...document.querySelectorAll<HTMLElement>('[data-achievement]')];
const groupIds = (title: string) =>
  [...screen.getByRole('region', { name: title }).querySelectorAll('[data-achievement]')].map((el) => el.getAttribute('data-achievement'));

describe('справка «Ачивки»', () => {
  it('вход — из Настроек → Справка', async () => {
    const user = renderApp({ name: 'settings' });
    await user.click(button(/^Ачивки/));
    expect(currentScreen()).toEqual({ name: 'helpAchievements' });
  });

  it('все ачивки на месте: значок, название, за что и условие; группы — за партию, за серию, мягкие', () => {
    renderApp({ name: 'helpAchievements' });
    expect(items().map((el) => el.getAttribute('data-achievement')).sort()).toEqual(defs.map((a) => a.id).sort());
    for (const a of defs) {
      const el = document.getElementById(`ach-${a.id}`)!;
      expect(el.querySelector('svg'), a.id).toBeTruthy();
      expect(el.textContent).toContain(a.title);
      expect(el.textContent).toContain(a.description);
      expect(el.textContent).toContain(a.condition);
    }
    expect(groupIds('За серию')).toEqual(['unstoppable']);
    expect(groupIds('Мягкие')).toEqual(['twoBolts', 'threeBolts']);
    // За партию — в порядке показа, без мягких и серии.
    expect(groupIds('За партию')).toEqual(defs.filter((a) => a.tone !== 'soft' && a.scope !== 'series').map((a) => a.id));
    // Пороги — из констант.
    expect(document.getElementById('ach-skiInstructor')!.textContent).toContain('2 лыжи и больше');
  });

  it('открыли из итогов — прокрутка к этой ачивке и подсветка', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderApp({ name: 'helpAchievements', focus: 'marathon' });
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    expect(scroll.mock.contexts[0]).toBe(document.getElementById('ach-marathon'));
    expect(document.getElementById('ach-marathon')!.className).toContain('ach-help__item--focus');
  });

  it('по-украински — всё переведено', () => {
    setSettings({ language: 'uk' });
    renderApp({ name: 'helpAchievements' });
    setLang('uk');
    for (const a of defs) {
      const el = document.getElementById(`ach-${a.id}`)!;
      expect(el.textContent, a.id).toContain(t(a.title));
      expect(el.textContent, a.id).toContain(t(a.description));
      expect(el.textContent, a.id).toContain(t(a.condition));
    }
    expect(screen.getByRole('region', { name: "М'які" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/[ыэъё]/);
  });
});
