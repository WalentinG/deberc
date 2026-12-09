import { useEffect } from 'react';

// Пока в поле ввода фокус (на телефоне — открыта клавиатура), нижние кнопки остаются прямо над клавиатурой —
// «Записать» нажимается сразу, без лишнего движения. Чтобы кнопка не закрывала поле, само поле поднимается
// над ней (класс keyboard-open на <html> даёт экрану запас снизу для прокрутки, см. styles.css).
// «Готово»/Enter в поле с data-enter="submit" (очки сдачи) — сразу «Записать»; в остальных — убрать клавиатуру.
// Нажатие на пустое место экрана тоже убирает клавиатуру.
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

/** Через сколько после ухода из поля убираем запас снизу. */
export const CLOSE_DELAY = 350;
/** Зазор между полем и нижними кнопками. */
const GAP = 12;

/**
 * Поднять поле над нижними кнопками (они над клавиатурой) и не дать ему уехать под верх экрана.
 * Видимая высота — из visualViewport (без клавиатуры), низ — верх нижних кнопок, если они видны.
 */
export function liftAboveFooter(el: HTMLElement): void {
  const r = el.getBoundingClientRect();
  if (r.height === 0) return;
  const vv = window.visualViewport;
  const viewTop = vv?.offsetTop ?? 0;
  let limit = viewTop + (vv?.height ?? window.innerHeight);
  const footer = el.closest('.screen')?.querySelector<HTMLElement>('.screen__footer');
  if (footer) {
    const f = footer.getBoundingClientRect();
    if (f.height > 0 && f.top < limit) limit = f.top;
  }
  const inset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dn-inset-top')) || 0;
  let delta = 0;
  if (r.bottom > limit - GAP) delta = r.bottom - (limit - GAP);
  else if (r.top < viewTop + inset + GAP) delta = r.top - (viewTop + inset + GAP);
  if (delta !== 0) window.scrollBy({ top: delta, behavior: 'smooth' });
}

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
        if (document.activeElement === el) liftAboveFooter(el);
      }, 300);
    };
    // Клавиатура доехала или сменила высоту (подсказки, смена раскладки) — ещё раз проверяем, что поле видно.
    const onViewportResize = () => {
      const el = document.activeElement;
      if (opensKeyboard(el)) liftAboveFooter(el);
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
    window.visualViewport?.addEventListener('resize', onViewportResize);
    return () => {
      window.visualViewport?.removeEventListener('resize', onViewportResize);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
      clearTimeout(timer);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      root.classList.remove('keyboard-open');
    };
  }, []);
}
