import { useEffect } from 'react';

// Пока в поле ввода фокус (на телефоне — открыта клавиатура), нижние кнопки экрана не прилипают к низу
// (класс keyboard-open на <html>, см. styles.css), а само поле прокручивается в середину видимой части —
// иначе «Записать» над клавиатурой закрывает то, что вводишь.

/** Поле, для которого телефон открывает клавиатуру (не наша цифровая: у неё inputMode="none"). */
const opensKeyboard = (el: EventTarget | null): el is HTMLElement =>
  el instanceof HTMLElement &&
  (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') &&
  el.getAttribute('inputmode') !== 'none' &&
  !['checkbox', 'radio', 'button'].includes((el as HTMLInputElement).type);

export function useKeyboardOpen(): void {
  useEffect(() => {
    const root = document.documentElement;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onFocusIn = (e: FocusEvent) => {
      if (!opensKeyboard(e.target)) return;
      root.classList.add('keyboard-open');
      const el = e.target;
      // Клавиатура выезжает не сразу — прокручиваем, когда экран уже уменьшился.
      clearTimeout(timer);
      timer = setTimeout(() => el.scrollIntoView?.({ block: 'center', behavior: 'smooth' }), 300);
    };
    const onFocusOut = (e: FocusEvent) => {
      if (opensKeyboard(e.relatedTarget)) return;
      root.classList.remove('keyboard-open');
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      root.classList.remove('keyboard-open');
    };
  }, []);
}
