import { useEffect } from 'react';

// Пока в поле ввода фокус (на телефоне — открыта клавиатура), нижние кнопки экрана не прилипают к низу
// (класс keyboard-open на <html>, см. styles.css), а само поле прокручивается в середину видимой части —
// иначе «Записать» над клавиатурой закрывает то, что вводишь.
// Убрать клавиатуру: «Готово»/Enter на клавиатуре или нажатие на пустое место экрана.
// В поле с data-enter="submit" (очки сдачи) «Готово» — сразу «Записать».
// В числовом поле прежнее значение при фокусе выделяется целиком — новая цифра его заменяет.

/** Поле, для которого телефон открывает клавиатуру (не наша цифровая: у неё inputMode="none"). */
const opensKeyboard = (el: EventTarget | null): el is HTMLElement =>
  el instanceof HTMLElement &&
  (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') &&
  el.getAttribute('inputmode') !== 'none' &&
  !['checkbox', 'radio', 'button'].includes((el as HTMLInputElement).type);

/** Числовое поле: при фокусе выделяем прежнее значение, чтобы ввод его заменял. */
const isNumeric = (el: HTMLElement) => {
  const mode = el.getAttribute('inputmode');
  return mode === 'numeric' || mode === 'decimal' || (el as HTMLInputElement).type === 'number';
};

/** Нажатие по чему-то, что само что-то делает или принимает ввод, — клавиатуру не трогаем. */
const isInteractive = (el: EventTarget | null) =>
  el instanceof Element && el.closest('input, textarea, select, button, a, label, [role="button"], [role="switch"]') !== null;

/** Через сколько после ухода из поля нижние кнопки снова прилипают к низу. */
export const CLOSE_DELAY = 350;

export function useKeyboardOpen(): void {
  useEffect(() => {
    const root = document.documentElement;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onFocusIn = (e: FocusEvent) => {
      if (!opensKeyboard(e.target)) return;
      root.classList.add('keyboard-open');
      const el = e.target;
      if (isNumeric(el) && el instanceof HTMLInputElement && el.value !== '') {
        // После фокуса — иначе телефон сам ставит курсор и снимает выделение.
        setTimeout(() => {
          try {
            if (document.activeElement === el) el.select();
          } catch {
            /* у некоторых типов полей выделения нет */
          }
        }, 0);
      }
      // Клавиатура выезжает не сразу — прокручиваем, когда экран уже уменьшился.
      clearTimeout(timer);
      // Прокручиваем, только если поле и правда спряталось за клавиатурой/краем, — иначе экран дёрнется
      // под пальцем в момент следующего нажатия.
      timer = setTimeout(() => {
        if (document.activeElement !== el) return;
        const r = el.getBoundingClientRect();
        const h = window.visualViewport?.height ?? window.innerHeight;
        if (r.height === 0 || r.top < 0 || r.bottom > h) el.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      }, 300);
    };
    // Возвращаем нижние кнопки не сразу: поле теряет фокус уже при нажатии на кнопку, и если экран
    // перестроится между «нажал» и «отпустил», нажатие уйдёт мимо (так терялся выбор марса после ввода цены).
    let closeTimer: ReturnType<typeof setTimeout> | undefined;
    const onFocusOut = (e: FocusEvent) => {
      clearTimeout(timer);
      if (opensKeyboard(e.relatedTarget)) return;
      clearTimeout(closeTimer);
      closeTimer = setTimeout(() => {
        if (!opensKeyboard(document.activeElement)) root.classList.remove('keyboard-open');
      }, CLOSE_DELAY);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || !opensKeyboard(e.target) || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
      const el = e.target as HTMLInputElement;
      // Очки сдачи: «Готово» — это сразу «Записать» (главная кнопка внизу экрана), если записать уже можно.
      if (el.dataset.enter === 'submit') {
        e.preventDefault();
        const main = el.closest('.screen')?.querySelector<HTMLButtonElement>('.screen__footer .btn:not(.btn--soft):not(.btn--secondary)');
        el.blur();
        if (main && !main.disabled) main.click();
        return;
      }
      // В форме (голосовой ввод) Enter отправляет форму — это сделает сам браузер; клавиатуру убираем в любом случае.
      if (!el.form) e.preventDefault();
      el.blur();
    };
    const onPointerDown = (e: PointerEvent) => {
      // Человек уже нажимает что-то другое — никаких отложенных прокруток под пальцем.
      clearTimeout(timer);
      const active = document.activeElement;
      if (!opensKeyboard(active) || isInteractive(e.target)) return;
      (active as HTMLElement).blur();
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
      clearTimeout(timer);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      root.classList.remove('keyboard-open');
    };
  }, []);
}
