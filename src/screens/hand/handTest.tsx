// Помощники тестов экрана «Ввод сдачи» (тесты разделены по блокам экрана: *.test.tsx рядом).
import { fireEvent, render } from '@testing-library/react';
import { type HandInput, type Rules } from '../../domain/types';
import { klabor } from '../../test/builders';
import { App } from '../../App';
import { useStore } from '../../store';
import { openScreen, resetStore, seedMatch } from '../../test/store';
import { button, matchById, queryButton, renderApp, screen, within } from '../../test/ui';

// Экран «Ввод сдачи»: что видит и что может игрок при разных правилах и режимах.
// Сами очки считает домен — здесь проверяем, что экран правильно собирает ввод и показывает подсказки.


/**
 * Чистый стор для тестов ввода сдачи. Новый пользователь вводит «за слово» номером игры на своей клавиатуре —
 * а эти тесты проверяют и ввод комбинациями на клавиатуре телефона, поэтому начинают с него (остальное — как у нового).
 */
export function freshHand(): void {
  resetStore();
  useStore.setState((s) => ({ settings: { ...s.settings, wordInput: 'combos', showKeypad: false } }));
}

/** Открывает ввод новой сдачи в партии с заданными правилами и уже сыгранными сдачами. */
export function openHand(rules: Rules = klabor, played: Partial<HandInput>[] = []) {
  const matchId = seedMatch({ rules, hands: played });
  const user = renderApp({ name: 'scoresheet', matchId }, { name: 'hand', matchId });
  return { user, matchId, saved: () => matchById(matchId).hands.map((h) => h.input) };
}
/** То же, но возвращает и unmount — чтобы открыть несколько партий в одном тесте. */
export function renderHand(rules: Rules, played: Partial<HandInput>[]) {
  const matchId = seedMatch({ rules, hands: played });
  openScreen({ name: 'scoresheet', matchId });
  useStore.getState().go({ name: 'hand', matchId });
  return render(<App />);
}
/** Открывает исправление сдачи №n (с единицы). */
export function openEdit(played: Partial<HandInput>[], n: number, rules: Rules = klabor) {
  const matchId = seedMatch({ rules, hands: played });
  const handId = matchById(matchId).hands[n - 1]!.id;
  const user = renderApp({ name: 'scoresheet', matchId }, { name: 'hand', matchId, handId });
  return { user, matchId, saved: () => matchById(matchId).hands.map((h) => h.input) };
}

/**
 * Поле очков команды. Новая сдача открывается на очках НЕ игравших (их записывают чаще); тесты, которым нужны очки
 * другой пары, сначала переключаются на неё — как игрок нажатием на её карточку.
 */
export const points = (team = 'Мы') => {
  const field = screen.queryByLabelText(`Очки команды ${team}`);
  if (!field) fireEvent.focus(screen.getByLabelText(`Вводить очки команды ${team}`));
  return screen.getByLabelText(`Очки команды ${team}`) as HTMLInputElement;
};
/** Окно результата — всегда две строки: что произошло (или предупреждение) и что запишется / счёт после. */
export const title = () => document.querySelector('.result__title')!.textContent!.trim();
export const line = () => document.querySelector('.result__line')!.textContent!.trim();
export const result = () => `${title()} | ${line()}`;
/** Предупреждение ввода — заменяет первую строку окна результата (пусто, если его нет). */
export const hint = () => document.querySelector('.result__title.danger')?.textContent ?? '';
export const saveButton = () => (queryButton('Записать') ?? button('Сохранить')) as HTMLButtonElement;
/** Чипы «за слово» команды. */
/** Карточка пары вверху (счёт, «за слово +N»; нажатие — кто играл). */
export const top = (team: string) => within(screen.getByRole('group', { name: 'Кто играл' })).getByRole('button', { name: team });
export const word = (team: string) => within(document.querySelector(`.combo-team[data-team="${team}"]`) as HTMLElement);
export const chip = (name: string | RegExp) => button(name) as HTMLButtonElement;
/** Тумблеры в панели штрафа. */
export const toggle = (name: string) => screen.getByRole('button', { name, pressed: toggleOn(name) }) as HTMLButtonElement;
export const toggleOn = (name: string) =>
  (document.querySelector(`.toggle[aria-label="${name}"]`) as HTMLElement).getAttribute('aria-pressed') === 'true';
/** Карточки «Очки за сдачу» только для чтения (бэйт, лыжа): кто сколько получит. */
export const readOnlyPoints = () => ({
  Мы: screen.getByLabelText('Мы получат').querySelector('.entry-card__value')!.textContent,
  Вы: screen.getByLabelText('Вы получат').querySelector('.entry-card__value')!.textContent,
});
