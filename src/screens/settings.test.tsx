import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LEDGER_FONTS, LEDGER_FORMATS } from '../components/ledgerView';
import { MARK_STYLES } from '../components/marks/icons';
import { DEFAULT_PRESET } from '../domain/rules';
import { klabor, rulesWith } from '../test/builders';
import { setSettings } from '../test/store';
import { button, currentScreen, freshApp, group, isOn, renderApp, screen, store } from '../test/ui';
import { PREVIEW_TOKENS, THEMES } from '../themes/themes';
import { APP_VERSION } from '../version';

beforeEach(freshApp);

/** Строка списка настроек по названию (кнопка со значением справа). */
const row = (label: string) => button(new RegExp(`^${label}`));
const toggle = (label: string) => button(label);
const cssVar = (name: string) => document.documentElement.style.getPropertyValue(name);

describe('Настройки: меню', () => {
  it('показывает текущие значения', () => {
    renderApp({ name: 'settings' });
    expect(row('Правила по умолчанию').textContent).toContain('Клабор');
    expect(row('Играем до').textContent).toContain('1001');
    expect(row('Формат счёта').textContent).toContain('Прибавка над итогом');
    expect(row('Значки').textContent).toContain('Игривые');
    expect(row('Шрифт').textContent).toContain('Системный');
    expect(row('Оформление').textContent).toContain('Как в Telegram');
    expect(screen.getByText(`Deberts Notes · версия ${APP_VERSION}`)).toBeTruthy();
  });

  it.each(LEDGER_FORMATS.filter((f) => f.paper).map((f) => f.id))('бумажный формат %s: значки «словами», шрифт «рукописный»', (ledgerFormat) => {
    setSettings({ ledgerFormat, markStyle: 'fill', ledgerFont: 'mono' });
    renderApp({ name: 'settings' });
    expect(row('Значки').textContent).toContain('словами');
    expect(row('Шрифт').textContent).toContain('рукописный');
  });

  it.each([
    ['Вибрация при записи', 'haptics', true],
    ['Своя цифровая клавиатура', 'showKeypad', false],
    ['Спрашивать перед «Отменить»', 'confirmUndo', false],
  ] as const)('тумблер «%s» меняет настройку %s', async (label, key, initial) => {
    const user = renderApp({ name: 'settings' });
    expect(isOn(toggle(label))).toBe(initial);
    await user.click(toggle(label));
    expect(store().settings[key]).toBe(!initial);
    expect(isOn(toggle(label))).toBe(!initial);
    await user.click(toggle(label));
    expect(store().settings[key]).toBe(initial);
  });

  it.each([
    ['Формат счёта', 'ledgerFormat'],
    ['Значки', 'markStyle'],
    ['Шрифт', 'ledgerFont'],
    ['Оформление', 'appearance'],
    ['Что нового', 'changelog'],
  ])('строка «%s» открывает экран %s', async (label, name) => {
    const user = renderApp({ name: 'settings' });
    await user.click(row(label));
    expect(currentScreen()).toEqual({ name });
  });

  it('«Правила по умолчанию» открывают правила для новых партий', async () => {
    const user = renderApp({ name: 'settings' });
    await user.click(row('Правила по умолчанию'));
    expect(currentScreen()).toEqual({ name: 'rules', scope: 'defaults' });
    expect(screen.getByText('Правила по умолчанию')).toBeTruthy();
  });

  it('заглушки честно говорят «скоро»', async () => {
    const user = renderApp({ name: 'settings' });
    await user.click(row('Язык'));
    expect(window.alert).toHaveBeenCalledWith('Скоро: другие языки');
  });

  it('«Что нового»: пометка «новое» пропадает после открытия', async () => {
    const user = renderApp({ name: 'settings' });
    expect(row('Что нового').textContent).toContain('новое');
    await user.click(row('Что нового'));
    expect(store().settings.seenVersion).toBe(APP_VERSION);
    expect(screen.getByText('сейчас')).toBeTruthy();
    await user.click(button('Назад'));
    expect(row('Что нового').textContent).toContain(APP_VERSION);
  });
});

describe('Вид записки: формат', () => {
  it.each(LEDGER_FORMATS.map((f) => ({ id: f.id, title: f.title, paper: f.paper === true })))('выбор «$title» сохраняется и сразу виден в превью', async ({ id, title, paper }) => {
    const user = renderApp({ name: 'ledgerFormat' });
    await user.click(button(new RegExp(`^${title}`)));
    expect(store().settings.ledgerFormat).toBe(id);
    expect(isOn(button(new RegExp(`^${title}`)))).toBe(true);
    expect(document.querySelectorAll('[aria-pressed="true"].list-row')).toHaveLength(1);
    expect(document.querySelector(id === 'paper' ? '.preview-area .paper' : `.preview-area .ledger--${id}`)).not.toBeNull();
    const hint = paper ? `В формате «${title}» значки и шрифт не меняются: пометки словами, шрифт рукописный.` : 'Как писать очки в записке.';
    expect(screen.getByText(hint)).toBeTruthy();
  });

  it('превью переключается между светлой и тёмной темой, не меняя тему приложения', async () => {
    const user = renderApp({ name: 'ledgerFormat' });
    const area = document.querySelector('.preview-area') as HTMLElement;
    expect(area.style.getPropertyValue('--dn-bg')).toBe(PREVIEW_TOKENS.light.bg);
    await user.click(group('Тема превью').getByRole('button', { name: 'Тёмная' }));
    expect(area.style.getPropertyValue('--dn-bg')).toBe(PREVIEW_TOKENS.dark.bg);
    expect(store().themeId).toBe('telegram');
  });
});

describe('Вид записки: значки', () => {
  it.each(MARK_STYLES.map((m) => ({ id: m.id, title: m.title })))('выбор «$title» сохраняется', async ({ id, title }) => {
    setSettings({ markStyle: id === 'line' ? 'fill' : 'line' });
    const user = renderApp({ name: 'markStyle' });
    await user.click(button(new RegExp(`^${title}`)));
    expect(store().settings.markStyle).toBe(id);
    const icons = document.querySelectorAll('.preview-area .ledger .mark').length;
    expect(icons > 0).toBe(id !== 'words');
    // Легенда значков есть только у наборов значков.
    expect(document.querySelector('.style-option__legend') !== null).toBe(id !== 'words');
  });

  it.each(LEDGER_FORMATS.filter((f) => f.paper).map((f) => ({ id: f.id, title: f.title })))(
    'в формате «$title» значки не выбираются: варианты выключены, настройка не теряется',
    async ({ id, title }) => {
      setSettings({ ledgerFormat: id, markStyle: 'fill' });
      const user = renderApp({ name: 'markStyle' });
      expect(screen.getByText(new RegExp(`В формате «${title}» значки и шрифт не меняются`))).toBeTruthy();
      for (const m of MARK_STYLES) {
        const option = button(new RegExp(`^${m.title}`)) as HTMLButtonElement;
        expect(option.disabled).toBe(true);
        expect(isOn(option)).toBe(false);
        await user.click(option);
      }
      expect(store().settings.markStyle).toBe('fill');
      expect(document.querySelectorAll('.preview-area .mark')).toHaveLength(0);
    },
  );
});

describe('Вид записки: шрифт', () => {
  it.each(LEDGER_FONTS.map((f) => ({ id: f.id, title: f.title })))('выбор «$title» сохраняется и применяется к превью', async ({ id, title }) => {
    setSettings({ ledgerFont: id === 'inter' ? 'mono' : 'inter' });
    const user = renderApp({ name: 'ledgerFont' });
    const option = button(new RegExp(`^${title} · 1 001`));
    await user.click(option);
    expect(store().settings.ledgerFont).toBe(id);
    expect(isOn(option)).toBe(true);
    const family = LEDGER_FONTS.find((f) => f.id === id)!.family;
    expect((document.querySelector('.preview-area .ledger') as HTMLElement).style.fontFamily.replace(/"/g, "'")).toBe(family);
  });

  it('в бумажном формате шрифт не выбирается', async () => {
    setSettings({ ledgerFormat: 'symbols', ledgerFont: 'rubik' });
    const user = renderApp({ name: 'ledgerFont' });
    const option = button(/^Inter · 1 001/) as HTMLButtonElement;
    expect(option.disabled).toBe(true);
    await user.click(option);
    expect(store().settings.ledgerFont).toBe('rubik');
    expect((document.querySelector('.preview-area .ledger') as HTMLElement).style.fontFamily).toContain('Caveat');
  });
});

describe('Оформление: темы', () => {
  it('по умолчанию «Как в Telegram»: в браузере — светлая или тёмная по системе', () => {
    renderApp();
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.light.bg);
  });

  it('тёмная системная схема → тёмные токены', () => {
    const spy = vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q.includes('dark'), media: q }) as MediaQueryList);
    renderApp();
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.dark.bg);
    expect(cssVar('--dn-text')).toBe(PREVIEW_TOKENS.dark.text);
    spy.mockRestore();
  });

  it('выбор «Зелёное сукно» применяется сразу и сохраняется; можно вернуться обратно', async () => {
    const user = renderApp({ name: 'appearance' });
    const felt = THEMES.find((t) => t.id === 'felt')!;
    await user.click(button(/Зелёное сукно/));
    expect(store().themeId).toBe('felt');
    expect(isOn(button(/Зелёное сукно/))).toBe(true);
    expect(cssVar('--dn-bg')).toBe(felt.tokens!.bg);
    expect(cssVar('--dn-accent')).toBe(felt.tokens!.accent);
    expect(cssVar('--dn-accent-soft')).toBe(felt.tokens!.accentSoft);

    await user.click(button(/Как в Telegram/));
    expect(store().themeId).toBe('telegram');
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.light.bg);
  });

  it('темы «скоро» показаны, но не выбираются', async () => {
    const user = renderApp({ name: 'appearance' });
    const soon = THEMES.filter((t) => t.comingSoon);
    expect(soon.length).toBeGreaterThan(0);
    for (const theme of soon) {
      const card = button(new RegExp(theme.title)) as HTMLButtonElement;
      expect(card.disabled).toBe(true);
      await user.click(card);
    }
    expect(store().themeId).toBe('telegram');
  });

  it('сохранённая неготовая или неизвестная тема показывается как «Как в Telegram»', () => {
    store().setTheme('neon');
    renderApp();
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.light.bg);
  });
});

describe('Правила', () => {
  const openRules = (scope: 'defaults' | 'draft' = 'defaults') => {
    if (scope === 'draft') {
      store().startDraft();
      return renderApp({ name: 'newMatch' }, { name: 'rules', scope });
    }
    return renderApp({ name: 'settings' }, { name: 'rules', scope });
  };

  it.each([
    ['Можно закрыть досрочно', 'allowClosing', true],
    ['Сотня — 5 подряд', 'hundred', false],
    ['Можно записать и сдачу', 'penaltyWithScore', false],
  ] as const)('тумблер «%s» (%s) сохраняется в правила по умолчанию', async (label, key, initial) => {
    const user = openRules();
    expect(isOn(toggle(label))).toBe(initial);
    await user.click(toggle(label));
    // До «Сохранить» правила не меняются.
    expect(store().defaultRules).toEqual(klabor);
    await user.click(button('Сохранить'));
    expect(store().defaultRules).toEqual({ ...klabor, [key]: !initial });
    expect(currentScreen()).toEqual({ name: 'settings' });
  });

  it.each([
    ['Штраф за бэйты', 'Больше', 'baitPenalty', 150],
    ['Штраф за бэйты', 'Меньше', 'baitPenalty', 50],
    ['На каком бэйте штраф', 'Меньше', 'baitPenaltyFrom', 2],
    ['Штраф за лыжу', 'Меньше', 'skiPenalty', 50],
    ['Штраф по умолчанию', 'Больше', 'manualPenalty', 150],
  ] as const)('степпер «%s» %s → %s = %i', async (label, direction, key, value) => {
    const user = openRules();
    await user.click(group(label).getByRole('button', { name: direction }));
    await user.click(button('Сохранить'));
    expect(store().defaultRules[key]).toBe(value);
  });

  it('изменили штраф — пресет становится «Свои»; выбор пресета возвращает его правила', async () => {
    const user = openRules();
    const presets = group('Пресет правил');
    expect(isOn(presets.getByRole('button', { name: 'Клабор' }))).toBe(true);
    await user.click(group('Штраф за лыжу').getByRole('button', { name: 'Меньше' }));
    // Пресет определяется по штрафам (цель не учитывается): клабор с лыжей −50 — это «Харьков».
    expect(isOn(presets.getByRole('button', { name: 'Харьков' }))).toBe(true);
    await user.click(group('Штраф за бэйты').getByRole('button', { name: 'Больше' }));
    expect(isOn(presets.getByRole('button', { name: 'Свои' }))).toBe(true);
    await user.click(presets.getByRole('button', { name: 'Харьков' }));
    await user.click(button('Сохранить'));
    expect(store().defaultRules).toMatchObject({ skiPenalty: 50, baitPenalty: 100, target: 501 });
  });

  it('«Играем до» перебирает 301 → 501 → 1001', async () => {
    const user = openRules();
    const target = () => row('Играем до').textContent;
    expect(target()).toContain('1001');
    await user.click(row('Играем до'));
    expect(target()).toContain('301');
    await user.click(row('Играем до'));
    expect(target()).toContain('501');
    await user.click(button('Сохранить'));
    expect(store().defaultRules.target).toBe(501);
  });

  it('«Сброс» возвращает клабор до 1001', async () => {
    store().setDefaultRules(rulesWith({ target: 301, hundred: true, skiPenalty: 0 }));
    const user = openRules();
    await user.click(button('Сброс'));
    await user.click(button('Сохранить'));
    expect(store().defaultRules).toEqual(DEFAULT_PRESET.rules);
  });

  it('«Назад» без «Сохранить» ничего не меняет', async () => {
    const user = openRules();
    await user.click(toggle('Сотня — 5 подряд'));
    await user.click(button('Назад'));
    expect(store().defaultRules).toEqual(klabor);
  });

  it('правила новой партии меняют только черновик, не умолчания', async () => {
    const user = openRules('draft');
    expect(screen.getByText('Правила игры')).toBeTruthy();
    await user.click(toggle('Сотня — 5 подряд'));
    await user.click(button('Сохранить'));
    expect(store().draft!.rules.hundred).toBe(true);
    expect(store().defaultRules).toEqual(klabor);
    expect(currentScreen()).toEqual({ name: 'newMatch' });
  });

  it('пункты «скоро» выключены', () => {
    openRules();
    for (const label of ['Каждый следующий тоже', 'Комбинации только со взяткой', 'Клабор / деберц = победа']) {
      expect((toggle(label) as HTMLButtonElement).disabled).toBe(true);
    }
    expect((group('Пресет правил').getByRole('button', { name: 'Классика' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
