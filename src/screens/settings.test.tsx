import { cleanup } from '@testing-library/react';
import { act } from '@testing-library/react';
import { useStore } from '../store';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEALER_STYLES, LEDGER_ALIGNS, LEDGER_FONTS, LEDGER_FORMATS } from '../components/ledgerView';
import { MARK_STYLES } from '../components/marks/icons';
import { DEFAULT_PRESET } from '../domain/rules';
import { hands, klabor, rulesWith } from '../test/builders';
import type { Rules } from '../domain/types';
import { seedMatch, setSettings } from '../test/store';
import { button, currentScreen, freshApp, group, isOn, renderApp, screen, store, within } from '../test/ui';
import { currentTokens, PREVIEW_TOKENS, THEMES, themeTokens, themeVars } from '../themes/themes';
import { APP_VERSION } from '../version';
import { APP_LINK, AUTHOR_LINK } from '../links';
import { DISPUTES } from '../help/disputes';
import { HOUSE_RULES_NOTE, HOW_TO, RULES_REFERENCE } from '../help/content';

beforeEach(freshApp);

/** Строка списка настроек по названию (кнопка со значением справа). */
const row = (label: string) => button(new RegExp(`^${label}`));
const toggle = (label: string) => button(label);
const cssVar = (name: string) => document.documentElement.style.getPropertyValue(name);

describe('Настройки: меню', () => {
  it('все настройки записки — в одной секции «Вид записки», в том порядке, как это видно на записке сверху вниз', () => {
    renderApp({ name: 'settings' });
    const section = (title: string) => {
      const card = screen.getByText(title).nextElementSibling!;
      return [...card.querySelectorAll('.list-row__text')].map((n) => n.firstChild!.textContent);
    };
    // Ввод сдачи — отдельной секцией одним пунктом (экран с примером), записка — своей.
    expect(section('Ввод сдачи')).toEqual(['За слово и счёт над «Записать»']);
    expect(section('Вид записки')).toEqual(['Счёт вверху', 'Порядок сдач', 'Формат счёта', 'Расположение цифр', 'Кто сдавал', 'Значки', 'Шрифт']);
    expect(screen.queryByText('Пометки в записке')).toBeNull();
  });

  it('показывает текущие значения', () => {
    renderApp({ name: 'settings' });
    expect(row('Правила по умолчанию').textContent).toContain('Клабор');
    // Цель партии выбирается только в «Новой партии» — в настройках её нет.
    expect(screen.queryByText('Играем до')).toBeNull();
    expect(row('Формат счёта').textContent).toContain('Прибавка над итогом');
    expect(row('Значки').textContent).toContain('Линейные');
    expect(row('Шрифт').textContent).toContain('Системный');
    expect(row('Расположение цифр').textContent).toContain('По центру');
    expect(row('Кто сдавал').textContent).toContain('Номером сбоку');
    expect(row('Оформление').textContent).toContain('Новогодняя');
    // В CI к версии дописывается коммит: «версия 0.19.4 (cd1f055)».
    expect(screen.getByText((text) => text.startsWith(`Klabor · версия ${APP_VERSION}`))).toBeTruthy();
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
    ['Голосовой ввод', 'voiceInput', false],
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

  it('в браузере (не Telegram) нет полноэкранного режима; инструкция «На экран «Домой»» есть — без кнопки «Добавить»', async () => {
    const user = renderApp({ name: 'settings' });
    expect(screen.queryByRole('button', { name: 'Полноэкранный режим' })).toBeNull();
    await user.click(screen.getByText('Значок на экране «Домой»'));
    expect(screen.queryByRole('button', { name: 'Добавить' })).toBeNull();
    expect(document.querySelectorAll('.home-guide__img')).toHaveLength(4);
  });

  it('«Экран не гаснет в партии»: без поддержки устройства — неактивен с подсказкой', () => {
    renderApp({ name: 'settings' });
    const t = toggle('Экран не гаснет в партии');
    expect(isOn(t)).toBe(false);
    expect((t as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('не поддерживается на этом устройстве')).toBeTruthy();
  });

  it('«Экран не гаснет в партии»: по умолчанию выключено; включили — экран держится только в записке незаконченной партии', async () => {
    const request = vi.fn(async () => ({ release: vi.fn(async () => {}) }));
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    try {
      const matchId = seedMatch({ hands: [hands.made()] });
      const user = renderApp({ name: 'settings' });
      expect(isOn(toggle('Экран не гаснет в партии'))).toBe(false);
      await user.click(toggle('Экран не гаснет в партии'));
      expect(store().settings.keepAwake).toBe(true);
      expect(request).not.toHaveBeenCalled();
      act(() => store().go({ name: 'scoresheet', matchId }));
      await vi.waitFor(() => expect(request).toHaveBeenCalledWith('screen'));
    } finally {
      delete (navigator as unknown as { wakeLock?: unknown }).wakeLock;
    }
  });

  it.each([
    ['Формат счёта', 'ledgerFormat'],
    ['Значки', 'markStyle'],
    ['Шрифт', 'ledgerFont'],
    ['Расположение цифр', 'ledgerFormat'],
    ['Кто сдавал', 'dealerStyle'],
    ['Порядок сдач', 'handOrder'],
    ['Оформление', 'appearance'],
    ['Что нового', 'changelog'],
  ])('строка «%s» открывает экран %s', async (label, name) => {
    const user = renderApp({ name: 'settings' });
    await user.click(row(label));
    expect(currentScreen()).toEqual({ name });
  });

  it('«Счёт вверху» — отдельный экран с превью: четыре варианта, по умолчанию «Авто», выбор сохраняется и виден в превью', async () => {
    const user = renderApp({ name: 'settings' });
    expect(row('Счёт вверху').textContent).toContain('Авто');
    await user.click(row('Счёт вверху'));
    expect(currentScreen()).toEqual({ name: 'scoreHeader' });
    const options = () => [...document.querySelectorAll<HTMLButtonElement>('button.list-row')];
    expect(options().map((b) => b.querySelector('.list-row__text')!.firstChild!.textContent)).toEqual(['Не показывать', 'Обычный', 'Авто', 'Крупный']);
    expect(options().map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true', 'false']);
    const preview = () => document.querySelector('.preview-area')!;
    // Авто и обычный: шапка в ряд, без записки.
    expect(preview().querySelectorAll('.score-card')).toHaveLength(2);
    expect(preview().querySelector('.score-header--big')).toBeNull();
    expect(preview().querySelector('.ledger')).toBeNull();

    await user.click(options()[3]!);
    expect(store().settings.scoreHeader).toBe('big');
    expect(preview().querySelector('.score-header--big')).not.toBeNull();

    await user.click(options()[0]!);
    expect(store().settings.scoreHeader).toBe('off');
    // Без счёта вверху в превью — последняя сдача, крупно.
    expect(preview().querySelectorAll('.score-card')).toHaveLength(0);
    expect(preview().querySelectorAll('.ledger__row--big')).toHaveLength(1);
  });

  it.each(['ledgerFont', 'markStyle'] as const)('бумажный формат: список на экране %s выключен целиком', (name) => {
    setSettings({ ledgerFormat: 'paper' });
    renderApp({ name });
    const options = [...document.querySelectorAll<HTMLButtonElement>('.card.list button.list-row')];
    expect(options.length).toBeGreaterThan(2);
    expect(options.every((b) => b.disabled)).toBe(true);
  });

  it('старый выключенный тумблер «Счёт вверху» показан как «Не показывать»', () => {
    setSettings({ showScoreHeader: false });
    renderApp({ name: 'settings' });
    expect(row('Счёт вверху').textContent).toContain('Не показывать');
  });

  it('«Правила по умолчанию» открывают правила для новых партий', async () => {
    const user = renderApp({ name: 'settings' });
    await user.click(row('Правила по умолчанию'));
    expect(currentScreen()).toEqual({ name: 'rules', scope: 'defaults' });
    expect(screen.getByText('Правила по умолчанию')).toBeTruthy();
  });

  it('секция «Справка»: четыре справочных экрана и «Написать автору»', () => {
    renderApp({ name: 'settings' });
    const card = screen.getByText('Справка').nextElementSibling!;
    expect([...card.querySelectorAll('.list-row__text')].map((n) => n.firstChild!.textContent)).toEqual([
      'Как вести записку',
      'Правила деберца и клабора',
      'Помощник для спорных сдач',
      'Ачивки',
      'Написать автору',
    ]);
    expect(document.body.textContent).not.toMatch(/скоро/i);
  });

  it.each([
    ['Как вести записку', 'helpHowTo', 'Записать сдачу'],
    ['Правила деберца и клабора', 'helpRules', 'Очки карт'],
    ['Помощник для спорных сдач', 'helpDisputes', 'Очков поровну. Что писать и кто сдаёт?'],
  ])('«%s» открывает экран %s, «Назад» возвращает в настройки', async (label, name, text) => {
    const user = renderApp({ name: 'settings' });
    await user.click(row(label));
    expect(currentScreen()).toEqual({ name });
    expect(screen.getByText(text)).toBeTruthy();
    expect(window.alert).not.toHaveBeenCalled();
    await user.click(button('Назад'));
    expect(currentScreen()).toEqual({ name: 'settings' });
  });

  it('«Написать автору» открывает ссылку для связи (в браузере — в новой вкладке)', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const user = renderApp({ name: 'settings' });
    await user.click(row('Написать автору'));
    expect(open).toHaveBeenCalledWith(AUTHOR_LINK, '_blank', 'noopener');
    expect(AUTHOR_LINK).toMatch(/^https:\/\//);
    expect(currentScreen()).toEqual({ name: 'settings' });
    open.mockRestore();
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
    expect(store().themeId).toBe('newyear');
  });

  it('превью открывается в текущей схеме приложения: выбрана «Тёмная» — и превью тёмное', () => {
    setSettings({ colorScheme: 'dark' });
    renderApp({ name: 'ledgerFormat' });
    expect(isOn(group('Тема превью').getByRole('button', { name: 'Тёмная' }))).toBe(true);
    expect((document.querySelector('.preview-area') as HTMLElement).style.getPropertyValue('--dn-bg')).toBe(PREVIEW_TOKENS.dark.bg);
  });
});

describe('Вид записки: расположение цифр', () => {
  it.each(LEDGER_ALIGNS.map((a) => ({ id: a.id, title: a.title })))('«$title» сохраняется, сразу видно в превью и в строке настроек', async ({ id, title }) => {
    setSettings({ ledgerAlign: id === 'left' ? 'center' : 'left' });
    const user = renderApp({ name: 'settings' }, { name: 'ledgerFormat' });
    const control = group('Расположение цифр');
    await user.click(control.getByRole('button', { name: title }));
    expect(store().settings.ledgerAlign).toBe(id);
    expect(isOn(control.getByRole('button', { name: title }))).toBe(true);
    expect(document.querySelector('.preview-area .ledger')!.className).toContain(`ledger--align-${id}`);
    await user.click(button('Назад'));
    expect(row('Расположение цифр').textContent).toContain(title);
  });

  it.each(LEDGER_FORMATS.filter((f) => !f.strip).map((f) => f.id))('расположение действует в формате %s', (ledgerFormat) => {
    setSettings({ ledgerFormat, ledgerAlign: 'mirror' });
    renderApp({ name: 'ledgerFormat' });
    expect(document.querySelector('.preview-area')!.querySelector('.ledger, .paper')!.className).toContain('ledger--align-mirror');
  });
});

describe('Вид записки: кто сдавал', () => {
  const preview = () => document.querySelector('.preview-area')!;
  const shown = () => ({
    icon: preview().querySelectorAll('.mark[aria-label="сдавали"]').length,
    tint: preview().querySelectorAll('.lcol--dealer').length,
    arrow: preview().querySelectorAll('.dealer-arrow').length,
    outline: preview().querySelectorAll('.lcol--outline').length,
    // «Номером сбоку»: номер сдачи стоит со стороны сдававших — слева или в правой колонке.
    number: preview().querySelector('.ledger--num-side') && !preview().querySelector('.ledger__deck--num') ? [...preview().querySelectorAll('.ledger__row:not(.ledger__row--head):not(.ledger__row--next) .ledger__num')].filter((n) => n.textContent !== '').length : 0,
    // «Картами у номера»: значок карт у номера со стороны сдававших.
    deck: preview().querySelectorAll('.ledger__deck--num').length,
  });

  it.each(DEALER_STYLES.map((d) => ({ id: d.id, title: d.title })))('выбор «$title» сохраняется, виден в превью и в строке настроек', async ({ id, title }) => {
    setSettings({ dealerStyle: id === 'off' ? 'icon' : 'off' });
    const user = renderApp({ name: 'settings' }, { name: 'dealerStyle' });
    expect(screen.getByText('Как отмечать в записке пару, которая сдавала.')).toBeTruthy();
    await user.click(button(new RegExp(`^${title}`)));
    expect(store().settings.dealerStyle).toBe(id);
    expect(isOn(button(new RegExp(`^${title}`)))).toBe(true);
    // В превью три сдачи — три пометки выбранным способом и никаких других.
    expect(shown()).toEqual({ icon: 0, tint: 0, arrow: 0, outline: 0, number: 0, deck: 0, ...(id === 'off' ? {} : { [id]: 3 }) });
    await user.click(button('Назад'));
    expect(row('Кто сдавал').textContent).toContain(title);
  });

  it('старая настройка «показывать, кто сдавал» (тумблер до 0.14) открывается как «Значком»', () => {
    setSettings({ showDealer: true, dealerStyle: undefined });
    renderApp({ name: 'dealerStyle' });
    expect(isOn(button(/^Значком/))).toBe(true);
    expect(shown().icon).toBe(3);
  });
});

describe('Вид записки: порядок сдач', () => {
  const preview = () => document.querySelector('.preview-area')!;
  /** Номера сдач в превью сверху вниз («Номером сбоку» — номер в левой или правой колонке). */
  const previewOrder = () =>
    [...preview().querySelectorAll('.ledger__row:not(.ledger__row--head):not(.ledger__row--next)')].map((r) =>
      [...r.querySelectorAll('.ledger__num')].map((n) => n.textContent).join('').replace(/[‹›]/g, ''),
    );
  const newest = () => [...preview().querySelectorAll('.ledger__row--last')].map((r) => [...r.querySelectorAll('.ledger__num')].map((n) => n.textContent).join('').replace(/[‹›]/g, ''));

  it('в настройках — строка со значением, по умолчанию «Новые снизу»; старый тумблер убран', () => {
    renderApp({ name: 'settings' });
    expect(row('Порядок сдач').textContent).toContain('Новые снизу');
    expect(screen.queryByRole('button', { name: 'Новые сдачи сверху' })).toBeNull();
  });

  it('сохранённое «новые сверху» показано в строке как «Новые сверху»', () => {
    setSettings({ newestFirst: true });
    renderApp({ name: 'settings' });
    expect(row('Порядок сдач').textContent).toContain('Новые сверху');
  });

  it.each(DEALER_STYLES.map((d) => d.id))('превью: номера сдач видны, новая сдача выделена (кто сдавал: %s)', (dealerStyle) => {
    setSettings({ dealerStyle });
    renderApp({ name: 'handOrder' });
    expect(previewOrder()).toEqual(['1', '2', '3']);
    expect(newest()).toEqual(['3']);
  });

  it('переключатель «Новые снизу / Новые сверху» с подписями меняет порядок в превью и настройку', async () => {
    const user = renderApp({ name: 'settings' });
    await user.click(row('Порядок сдач'));
    expect(currentScreen()).toEqual({ name: 'handOrder' });
    expect(screen.getByText('Порядок сдач')).toBeTruthy();
    const order = group('Порядок сдач');
    expect(order.getAllByRole('button').map((b) => b.textContent)).toEqual(['Новые снизу', 'Новые сверху']);
    expect(isOn(order.getByRole('button', { name: 'Новые снизу' }))).toBe(true);
    expect(screen.getByText('как на бумаге: сверху вниз')).toBeTruthy();
    expect(screen.getByText('последняя сдача сразу под счётом')).toBeTruthy();
    expect(previewOrder()).toEqual(['1', '2', '3']);

    await user.click(order.getByRole('button', { name: 'Новые сверху' }));
    expect(store().settings.newestFirst).toBe(true);
    expect(isOn(order.getByRole('button', { name: 'Новые сверху' }))).toBe(true);
    expect(previewOrder()).toEqual(['3', '2', '1']);
    expect(newest()).toEqual(['3']);
    // Выделена сразу верхняя строка — туда встаёт новая сдача.
    expect(preview().querySelector('.ledger__row:not(.ledger__row--head):not(.ledger__row--next)')!.classList).toContain('ledger__row--last');

    await user.click(button('Назад'));
    expect(row('Порядок сдач').textContent).toContain('Новые сверху');
    await user.click(row('Порядок сдач'));
    await user.click(group('Порядок сдач').getByRole('button', { name: 'Новые снизу' }));
    expect(store().settings.newestFirst).toBe(false);
    expect(previewOrder()).toEqual(['1', '2', '3']);
  });
});

describe('Вид записки: значки', () => {
  it.each(MARK_STYLES.map((m) => ({ id: m.id, title: m.title })))('выбор «$title» сохраняется', async ({ id, title }) => {
    setSettings({ markStyle: id === 'line' ? 'fill' : 'line' });
    const user = renderApp({ name: 'markStyle' });
    await user.click(button(new RegExp(`^${title}`)));
    expect(store().settings.markStyle).toBe(id);
    const hasIcons = id !== 'words' && id !== 'none';
    const icons = document.querySelectorAll('.preview-area .ledger .mark').length;
    expect(icons > 0).toBe(hasIcons);
    // Легенда значков есть только у наборов значков.
    expect(document.querySelector('.style-option__legend') !== null).toBe(hasIcons);
    // «Б1» в превью есть всегда: значком, словом или единственной пометкой в «Без пометок».
    const tags = [...document.querySelectorAll('.preview-area .ledger .tag')].map((t) => t.textContent);
    if (id === 'none') expect(tags).toEqual(['Б1']);
    // В превью, как и в записке, сдачи по умолчанию идут по порядку (новые снизу).
    if (id === 'words') expect(tags).toEqual(['2×терц', 'белла', 'Б1', 'полтина', 'лыжа']);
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
    setSettings({ ledgerFont: id === 'rubik' ? 'mono' : 'rubik' });
    const user = renderApp({ name: 'ledgerFont' });
    const option = button(new RegExp(`^${title} · 1 001`));
    await user.click(option);
    expect(store().settings.ledgerFont).toBe(id);
    expect(isOn(option)).toBe(true);
    const family = LEDGER_FONTS.find((f) => f.id === id)!.family;
    expect((document.querySelector('.preview-area .ledger') as HTMLElement).style.fontFamily.replace(/"/g, "'")).toBe(family);
  });

  it('шрифты показаны по группам, в порядке списка; Inter больше нет, есть Oswald', () => {
    renderApp({ name: 'ledgerFont' });
    const groups = [...document.querySelectorAll('.list-group')].map((g) => g.textContent);
    expect(groups).toEqual([...new Set(LEDGER_FONTS.map((f) => f.group))]);
    expect(groups).toEqual(['Обычные', 'Узкие', 'Табло', 'Рукописные']);
    // Под заголовком группы идут именно её шрифты.
    const list = [...document.querySelectorAll('.card.list:not(.ledger) > *')].map((n) => (n.classList.contains('list-group') ? `# ${n.textContent}` : n.textContent!.split(' · ')[0]));
    expect(list).toEqual(LEDGER_FONTS.flatMap((f, i) => (LEDGER_FONTS[i - 1]?.group !== f.group ? [`# ${f.group}`, f.title] : [f.title])));
    expect(list).toContain('Oswald');
    expect(list).not.toContain('Inter');
  });

  it('сохранённый раньше шрифт Inter (его убрали) открывается системным', () => {
    setSettings({ ledgerFont: 'inter' as never });
    renderApp({ name: 'ledgerFont' });
    expect(isOn(button(/^Системный · 1 001/))).toBe(true);
    expect((document.querySelector('.preview-area .ledger') as HTMLElement).style.fontFamily).toContain('apple-system');
  });

  it('в бумажном формате шрифт не выбирается', async () => {
    setSettings({ ledgerFormat: 'symbols', ledgerFont: 'rubik' });
    const user = renderApp({ name: 'ledgerFont' });
    const option = button(/^Oswald · 1 001/) as HTMLButtonElement;
    expect(option.disabled).toBe(true);
    await user.click(option);
    expect(store().settings.ledgerFont).toBe('rubik');
    expect((document.querySelector('.preview-area .ledger, .preview-area .sym') as HTMLElement).style.fontFamily).toContain('Caveat');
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

  it('«Новогодняя» выбирается: цвета Telegram с праздничными акцентами, класс и декор; можно вернуться обратно', async () => {
    const user = renderApp({ name: 'appearance' });
    const newYear = THEMES.find((t) => t.id === 'newyear')!;
    const expected = themeTokens(newYear, undefined, 'light');
    await user.click(button(/Новогодняя/));
    expect(store().themeId).toBe('newyear');
    expect(isOn(button(/Новогодняя/))).toBe(true);
    // Фон и текст — как в Telegram, акцент — свой (мягкий красный).
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.light.bg);
    expect(cssVar('--dn-text')).toBe(PREVIEW_TOKENS.light.text);
    expect(cssVar('--dn-accent')).toBe(expected.accent);
    expect(expected.accent).not.toBe(PREVIEW_TOKENS.light.accent);
    expect(cssVar('--dn-decor-red')).not.toBe('');
    expect(document.documentElement.classList.contains('theme-newyear')).toBe(true);
    // Снег — слой, который не перехватывает тапы (pointer-events — в CSS .snow).
    expect(document.querySelectorAll('.snow .snow__flake').length).toBeGreaterThan(20);

    await user.click(button(/Как в Telegram/));
    expect(store().themeId).toBe('telegram');
    expect(cssVar('--dn-accent')).toBe(PREVIEW_TOKENS.light.accent);
    expect(cssVar('--dn-decor-red')).toBe('');
    expect(document.documentElement.classList.contains('theme-newyear')).toBe(false);
    expect(document.querySelector('.snow')).toBeNull();
  });

  it('«Новогодняя» в тёмной схеме — тёмные цвета Telegram и свои тёмные акценты', () => {
    const spy = vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q.includes('dark'), media: q }) as MediaQueryList);
    store().setTheme('newyear');
    renderApp();
    const newYear = THEMES.find((t) => t.id === 'newyear')!;
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.dark.bg);
    expect(cssVar('--dn-accent')).toBe(themeTokens(newYear, undefined, 'dark').accent);
    spy.mockRestore();
  });

  it('превью тем: «Новогодняя» — с шапочкой и своим акцентом; порядок «Как в Telegram», «Новогодняя»', () => {
    renderApp({ name: 'appearance' });
    const preview = document.querySelector('[data-testid="theme-preview-newyear"]') as HTMLElement;
    expect(preview.classList.contains('theme-card__preview--newyear')).toBe(true);
    expect(preview.querySelector('.decor-hat--preview')).not.toBeNull();
    const newYear = THEMES.find((t) => t.id === 'newyear')!;
    expect(preview.style.getPropertyValue('--dn-accent')).toBe(themeTokens(newYear, undefined, 'light').accent);
    expect(document.querySelector('[data-testid="theme-preview-telegram"] .decor-hat')).toBeNull();
    const names = [...document.querySelectorAll('.theme-card__name')].map((n) => n.textContent);
    expect(names[0]).toMatch(/Как в Telegram/);
    expect(names[1]).toMatch(/Новогодняя/);
    expect(names.some((n) => /Зелёное сукно/.test(n ?? ''))).toBe(false);
  });

  it('сохранённая удалённая тема «Зелёное сукно» — «Как в Telegram», в «Оформлении» выбрана она', async () => {
    localStorage.setItem('deberts-notes', JSON.stringify({ state: { themeId: 'felt' }, version: 1 }));
    await useStore.persist.rehydrate();
    renderApp({ name: 'appearance' });
    expect(store().themeId).toBe('telegram');
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.light.bg);
    expect(isOn(button(/Как в Telegram/))).toBe(true);
  });

  it('в «Оформлении» нет тем «скоро» — только те, что можно выбрать', () => {
    renderApp({ name: 'appearance' });
    expect(screen.queryByText('скоро')).toBeNull();
  });

  it('сохранённая неготовая или неизвестная тема показывается как «Как в Telegram»', () => {
    store().setTheme('neon');
    renderApp();
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.light.bg);
  });
});

describe('Оформление: Светлая / Тёмная / Авто', () => {
  const darkSystem = () => vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q.includes('dark'), media: q }) as MediaQueryList);
  const previewBg = (id: string) => (document.querySelector(`[data-testid="theme-preview-${id}"]`) as HTMLElement).style.getPropertyValue('--dn-bg');
  const previewScheme = (id: string) => document.querySelector(`[data-testid="theme-preview-${id}"]`)!.getAttribute('data-scheme');

  it('переключатель над темами: Светлая · Тёмная · Авто, по умолчанию «Авто»; старой строки-заглушки нет', () => {
    renderApp({ name: 'appearance' });
    const seg = screen.getByRole('group', { name: 'Светлая или тёмная' });
    expect([...seg.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Светлая', 'Тёмная', 'Авто']);
    expect(isOn(button('Авто'))).toBe(true);
    expect(seg.compareDocumentPosition(document.querySelector('.theme-grid')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText('Светлый/тёмный как в Telegram')).toBeNull();
    expect(screen.getByText(/«Авто» — светлая или тёмная, как на устройстве/)).toBeTruthy();
  });

  it('«Тёмная» в светлой системе — тёмные цвета сразу, превью тоже тёмные; «Авто» — снова как в системе', async () => {
    const user = renderApp({ name: 'appearance' });
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.light.bg);
    await user.click(button('Тёмная'));
    expect(store().settings.colorScheme).toBe('dark');
    expect(isOn(button('Тёмная'))).toBe(true);
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.dark.bg);
    expect(cssVar('--dn-text')).toBe(PREVIEW_TOKENS.dark.text);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    for (const theme of THEMES) {
      expect(previewScheme(theme.id)).toBe('dark');
      expect(previewBg(theme.id)).toBe(themeTokens(theme, undefined, 'dark').bg);
    }
    await user.click(button('Авто'));
    expect(store().settings.colorScheme).toBe('auto');
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.light.bg);
    expect(previewScheme('telegram')).toBe('light');
  });

  it('«Светлая» в тёмной системе — светлые цвета; «Новогодняя» — со светлыми акцентами и декором', async () => {
    const spy = darkSystem();
    const user = renderApp({ name: 'appearance' });
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.dark.bg);
    await user.click(button('Светлая'));
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.light.bg);
    await user.click(button(/Новогодняя/));
    const newYear = THEMES.find((t) => t.id === 'newyear')!;
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.light.bg);
    expect(cssVar('--dn-accent')).toBe(themeTokens(newYear, undefined, 'light').accent);
    expect(cssVar('--dn-decor-snow')).toBe(themeVars(newYear, 'light')['--dn-decor-snow']);
    spy.mockRestore();
  });

  it('сохранённый режим применяется при запуске; картинка «Поделиться» берёт цвета выбранной схемы', () => {
    setSettings({ colorScheme: 'dark' });
    useStore.getState().setTheme('telegram');
    renderApp();
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.dark.bg);
    expect(currentTokens()).toEqual(PREVIEW_TOKENS.dark);
  });

  it('неизвестное значение режима — как «Авто»', () => {
    setSettings({ colorScheme: 'sepia' as never });
    renderApp({ name: 'appearance' });
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.light.bg);
    expect(isOn(button('Авто'))).toBe(true);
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
    ['Сотня — 5 подряд', 'hundred', false],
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
    // Пресет задаёт только штрафы: цель партии остаётся прежней.
    expect(store().defaultRules).toMatchObject({ skiPenalty: 50, baitPenalty: 100, target: 1001 });
  });

  it('выбор пресета не сбрасывает цель и переключатели (сотня, штраф + сдача, кто пересдаёт)', async () => {
    const mine = rulesWith({ target: 301, hundred: true, penaltyWithScore: true, manualPenalty: 150, penaltyRedeal: 'next', baitPenalty: 50 });
    store().setDefaultRules(mine);
    const user = openRules();
    const presets = group('Пресет правил');
    expect(isOn(presets.getByRole('button', { name: 'Свои' }))).toBe(true);
    await user.click(presets.getByRole('button', { name: 'Харьков' }));
    await user.click(button('Сохранить'));
    expect(store().defaultRules).toEqual({ ...mine, baitPenalty: 100, skiPenalty: 50 });

    await user.click(row('Правила по умолчанию'));
    await user.click(group('Пресет правил').getByRole('button', { name: 'Клабор' }));
    await user.click(button('Сохранить'));
    expect(store().defaultRules).toEqual({ ...mine, baitPenalty: 100, skiPenalty: 100 });
  });

  it('досрочного закрытия «Партия!» в правилах нет; старые правила с этим полем открываются без ошибок', async () => {
    store().setDefaultRules({ ...klabor, allowClosing: false } as Rules);
    const user = openRules();
    expect(screen.queryByText('Можно закрыть досрочно')).toBeNull();
    expect(screen.queryByText(/Партия!/)).toBeNull();
    await user.click(toggle('Сотня — 5 подряд'));
    await user.click(button('Сохранить'));
    expect(store().defaultRules.hundred).toBe(true);
  });

  it('цели партии на экране правил нет — она выбирается в «Новой партии»; сохранение правил её не трогает', async () => {
    store().setDefaultRules(rulesWith({ target: 501 }));
    const user = openRules();
    expect(screen.queryByText('Играем до')).toBeNull();
    await user.click(toggle('Сотня — 5 подряд'));
    await user.click(group('Пресет правил').getByRole('button', { name: 'Харьков' }));
    await user.click(button('Сохранить'));
    expect(store().defaultRules).toEqual(rulesWith({ target: 501, hundred: true, skiPenalty: 50 }));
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

  it('«Можно записать и сдачу» и «кто пересдаёт» — не в правилах, а в самой сдаче', () => {
    openRules();
    expect(screen.queryByText('Можно записать и сдачу')).toBeNull();
    expect(screen.queryByText('После штрафа пересдаёт')).toBeNull();
    expect(screen.getByText('По умолчанию')).toBeTruthy();
  });

  it('пункты «скоро» выключены', () => {
    openRules();
    for (const label of ['Каждый следующий тоже', 'Комбинации только со взяткой', 'Клабор / деберц = победа']) {
      expect((toggle(label) as HTMLButtonElement).disabled).toBe(true);
    }
    expect((group('Пресет правил').getByRole('button', { name: 'Классика' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Где хранятся данные', () => {
  it('в браузере — «на этом устройстве»; в Telegram с облаком — «в облаке Telegram»; облако молчит — честно говорим', () => {
    renderApp({ name: 'settings' });
    expect(screen.getByText('Партии и настройки сохраняются на этом устройстве')).toBeTruthy();
    act(() => useStore.setState({ cloud: 'ok' }));
    expect(screen.getByText('Партии и настройки сохраняются в облаке Telegram')).toBeTruthy();
    act(() => useStore.setState({ cloud: 'error' }));
    expect(screen.getByText(/на этом устройстве — облако Telegram пока недоступно/)).toBeTruthy();
  });

  it('по-украински', () => {
    setSettings({ language: 'uk' });
    useStore.setState({ cloud: 'ok' });
    renderApp({ name: 'settings' });
    expect(screen.getByText('Партії та налаштування зберігаються в хмарі Telegram')).toBeTruthy();
  });
});

describe('Справка', () => {
  it('«Как вести записку»: все разделы; внизу — вход в помощник', async () => {
    const user = renderApp({ name: 'settings' }, { name: 'helpHowTo' });
    for (const section of HOW_TO) {
      expect(screen.getByText(section.title.ru)).toBeTruthy();
      for (const item of section.items) expect(screen.getByText(item.ru)).toBeTruthy();
    }
    await user.click(row('Помощник для спорных сдач'));
    expect(currentScreen()).toEqual({ name: 'helpDisputes' });
  });

  it('«Правила»: все разделы, оговорка про домашние правила и переход к настройке правил', async () => {
    const user = renderApp({ name: 'settings' }, { name: 'helpRules' });
    for (const section of RULES_REFERENCE) {
      expect(screen.getByText(section.title.ru)).toBeTruthy();
      for (const item of section.items) expect(screen.getByText(item.ru)).toBeTruthy();
    }
    expect(screen.getAllByText(HOUSE_RULES_NOTE.ru)).toHaveLength(1);
    await user.click(row('Правила по умолчанию'));
    expect(currentScreen()).toEqual({ name: 'rules', scope: 'defaults' });
  });

  describe('помощник для спорных сдач', () => {
    const question = (id: string) => button(DISPUTES.find((d) => d.id === id)!.question.ru);
    const isOpen = (id: string) => question(id).getAttribute('aria-expanded') === 'true';

    it('список вопросов; ответы скрыты, пока не нажали', () => {
      renderApp({ name: 'settings' }, { name: 'helpDisputes' });
      expect(screen.getByText('Спорные сдачи')).toBeTruthy();
      for (const d of DISPUTES) {
        expect(isOpen(d.id)).toBe(false);
        expect(screen.queryByText(d.answer.ru)).toBeNull();
      }
      expect(screen.getAllByText(HOUSE_RULES_NOTE.ru)).toHaveLength(1);
    });

    it('нажатие показывает ответ и «В приложении»; повторное — прячет; открыт только один', async () => {
      const user = renderApp({ name: 'settings' }, { name: 'helpDisputes' });
      const renounce = DISPUTES.find((d) => d.id === 'renounce')!;
      await user.click(question('renounce'));
      expect(isOpen('renounce')).toBe(true);
      expect(screen.getByText(renounce.answer.ru)).toBeTruthy();
      expect(screen.getByText('В приложении')).toBeTruthy();
      expect(screen.getByText(renounce.inApp!.ru).textContent).toContain('Кнопка «Штраф»');

      await user.click(question('ski'));
      expect(isOpen('ski')).toBe(true);
      expect(isOpen('renounce')).toBe(false);
      expect(screen.queryByText(renounce.answer.ru)).toBeNull();

      await user.click(question('ski'));
      expect(isOpen('ski')).toBe(false);
      expect(screen.queryByText('В приложении')).toBeNull();
    });

    it('каждый вопрос открывается', async () => {
      const user = renderApp({ name: 'settings' }, { name: 'helpDisputes' });
      for (const d of DISPUTES) {
        await user.click(question(d.id));
        expect(screen.getByText(d.answer.ru)).toBeTruthy();
      }
    });
  });
});

describe('Значки: какие пометки показывать', () => {
  const toggleOf = (label: string) => button(label);

  it('по умолчанию все включены; выключили беллу — сохранилось и пропало из превью; включили обратно', async () => {
    const user = renderApp({ name: 'markStyle' });
    const previewHas = (name: string) => [...document.querySelectorAll('.preview-area .ledger [role="img"]')].some((n) => n.getAttribute('aria-label')?.includes(name));
    expect(isOn(toggleOf('белла'))).toBe(true);
    expect(previewHas('белла')).toBe(true);
    await user.click(toggleOf('белла'));
    expect(store().settings.hiddenMarks).toEqual(['bella']);
    expect(previewHas('белла')).toBe(false);
    expect(previewHas('терц')).toBe(true);
    await user.click(toggleOf('терц'));
    expect(store().settings.hiddenMarks).toEqual(['terz', 'bella']);
    await user.click(toggleOf('белла'));
    expect(store().settings.hiddenMarks).toEqual(['terz']);
  });

  it('бэйт выключить нельзя — такого тумблера нет; «сотня» есть только когда она включена в правилах', () => {
    renderApp({ name: 'markStyle' });
    expect(screen.queryByRole('button', { name: 'бэйт' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'сотня' })).toBeNull();
    // Победа и «проиграли» видны всегда — выключателей для них нет.
    expect(screen.queryByRole('button', { name: 'победа' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'проиграли' })).toBeNull();
    // У каждого выключателя нарисован значок пометки.
    const rows = [...document.querySelectorAll('.marks-visibility .marks-visibility__label')];
    expect(rows.map((r) => r.textContent)).toEqual(['терц', 'полтина', 'белла', 'лыжа', 'штраф']);
    expect(rows.every((r) => r.querySelector('svg') !== null)).toBe(true);
  });

  it.each([{ ledgerFormat: 'paper' as const }, { markStyle: 'none' as const }])('%o: тумблеры выключены, выбор не теряется', (s) => {
    setSettings({ ...s, hiddenMarks: ['bella'] });
    renderApp({ name: 'markStyle' });
    expect(toggleOf('терц')).toHaveProperty('disabled', true);
    expect(store().settings.hiddenMarks).toEqual(['bella']);
  });
});

describe('Настройки: сбросить к исходным', () => {
  it('спрашивает подтверждение; «Сбросить» возвращает вид, тему и правила, но не трогает партии, язык и расчёт', async () => {
    setSettings({ colorScheme: 'dark', ledgerFormat: 'paper', scoreHeader: 'big', hiddenMarks: ['bella'], haptics: false, language: 'ru', lastStake: { amount: 5, perPoints: 10, mars: 'none', marsBonus: 0, currency: 'грн' } });
    act(() => {
      useStore.getState().setTheme('telegram');
      useStore.getState().setDefaultRules(rulesWith({ target: 501 }));
    });
    const user = renderApp({ name: 'settings' });
    const matchesBefore = store().matches;

    await user.click(button('Сбросить настройки'));
    // Пока не подтвердили — ничего не меняется.
    expect(store().settings.scoreHeader).toBe('big');
    await user.click(button('Сбросить'));

    const s = store();
    expect(s.settings.ledgerFormat).not.toBe('paper');
    expect(s.settings.scoreHeader).toBeUndefined();
    expect(s.settings.hiddenMarks).toBeUndefined();
    expect(s.settings.haptics).toBe(true);
    expect(s.themeId).toBe('newyear'); // тема по умолчанию — «Новогодняя»
    expect(s.settings.colorScheme).toBe('auto');
    expect(cssVar('--dn-bg')).toBe(PREVIEW_TOKENS.light.bg);
    expect(s.defaultRules).toEqual(DEFAULT_PRESET.rules);
    expect(s.settings.language).toBe('ru');
    expect(s.settings.lastStake?.amount).toBe(5);
    expect(s.matches).toBe(matchesBefore);
    expect(row('Счёт вверху').textContent).toContain('Авто');
  });
});

describe('QR-код приложения', () => {
  it('Настройки → «QR-код приложения»: QR со ссылкой на мини-приложение; «Поделиться ссылкой» — как «Поделиться приложением»', async () => {
    const share = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    try {
      const user = renderApp({ name: 'settings' });
      await user.click(screen.getByText('QR-код приложения'));
      expect(currentScreen()).toEqual({ name: 'appQr' });
      const qr = screen.getByRole('img', { name: 'QR-код ссылки на приложение' });
      expect(qr.getAttribute('data-qr-text')).toBe(APP_LINK);
      expect(screen.getByText(APP_LINK)).toBeTruthy();
      await user.click(button('Поделиться ссылкой'));
      expect(share).toHaveBeenCalledTimes(1);
      expect((share.mock.calls[0] as unknown as [{ text: string }])[0].text).toContain(APP_LINK);
    } finally {
      delete (navigator as { share?: unknown }).share;
    }
  });
});

describe('Кто сдавал → «Кто сдаёт следующим»', () => {
  it('по умолчанию включено; тумблер выключает строку следующей сдачи — сразу видно в примере', async () => {
    const user = renderApp({ name: 'dealerStyle' });
    const toggle = document.querySelector('.toggle[aria-label="Кто сдаёт следующим"]') as HTMLElement;
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('.preview-area .ledger__row--next .ledger__deck')).toBeTruthy();
    await user.click(toggle);
    expect(store().settings.showNextDealer).toBe(false);
    expect(document.querySelector('.preview-area .ledger__row--next')).toBeNull();
  });
});

describe('Ввод сдачи → «За слово и счёт над «Записать»»', () => {
  it('«Счёт над «Записать»» — тумблер на том же экране; в примере появляется карточка счёта', async () => {
    const user = renderApp({ name: 'wordInput' });
    expect(screen.queryByTestId('hand-next-score')).toBeNull();
    await user.click(toggle('Счёт над «Записать»'));
    expect(store().settings.handScore).toBe(true);
    expect(within(screen.getByTestId('word-preview')).getByTestId('hand-next-score').textContent).toContain('сыграли');
    cleanup();
    renderApp({ name: 'settings' });
    expect(row('За слово и счёт').textContent).toContain('Комбинациями · со счётом');
  });

  it('внутри выбор «Комбинациями / Номером игры» и живой пример ввода с раскрытием «•••»', async () => {
    const user = renderApp({ name: 'settings' });
    expect(row('За слово и счёт').textContent).toContain('Комбинациями');
    await user.click(row('За слово и счёт'));
    expect(currentScreen()).toEqual({ name: 'wordInput' });
    // По умолчанию — комбинациями: как в сдаче — две колонки, у каждой пары терц, полтина, белла.
    const preview = () => within(screen.getByTestId('word-preview'));
    const board = () => preview().getByRole('group', { name: 'Кто играл' });
    expect(within(board()).getAllByRole('button', { name: 'Терц 20' })).toHaveLength(2);
    expect(within(board()).getAllByRole('button', { name: 'Белла 20' })).toHaveLength(2);
    await user.click(within(board()).getAllByRole('button', { name: 'Терц 20' })[1]!);
    expect(preview().getByText('Игра 182')).toBeTruthy();
    expect(board().querySelectorAll('.combo-team--col')[1]!.textContent).toContain('+20');
    await user.click(group('Как вводить за слово').getByRole('button', { name: 'Номером игры' }));
    expect(store().settings.wordInput).toBe('game');
    // Номером игры — шапка с командами без чипов.
    expect(within(board()).queryByRole('button', { name: 'Терц 20' })).toBeNull();
    const games = preview().getByRole('group', { name: 'Игра' });
    expect([...games.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['162', '182', '202', '212', '232', '•••']);
    await user.click(preview().getByRole('button', { name: 'Другие игры' }));
    await user.click(within(preview().getByRole('group', { name: 'Другие игры' })).getByRole('button', { name: '272' }));
    expect(preview().getByText('Игра 272')).toBeTruthy();
    expect(preview().getByRole('button', { name: 'Игра 272, другие игры' }).textContent).toBe('272');
  });
});
