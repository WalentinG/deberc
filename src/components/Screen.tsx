import { tn } from '../i18n';
import { tr } from '../i18n';
import type { ReactNode } from 'react';
import { useStore } from '../store';
import { isInTelegram } from '../telegram';
import { Icon } from './Icon';

/** Каркас экрана: содержимое столбиком, нижние кнопки (footer) прижаты к низу. */
export function Screen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="screen">
      {children}
      <div className="screen__grow" />
      <div className="screen__footer">{footer}</div>
    </div>
  );
}

interface TopBarProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Что слева. По умолчанию — стрелка «Назад». */
  left?: ReactNode;
  right?: ReactNode;
  /** Заголовок поменьше — когда есть подзаголовок (как в записке). */
  small?: boolean;
  /** Шапка прилипает к верху при прокрутке (ввод сдачи: «Записать» всегда на виду). */
  sticky?: boolean;
}

export function TopBar({ title, subtitle, left, right, small, sticky }: TopBarProps) {
  return (
    <div className={sticky ? 'topbar topbar--sticky' : 'topbar'}>
      <div className="topbar__side">{left === undefined ? <BackArrow /> : left}</div>
      <div className="topbar__center">
        <div className={small ? 'topbar__title topbar__title--small' : 'topbar__title'}>{tn(title)}</div>
        {subtitle && <div className="topbar__subtitle">{tn(subtitle)}</div>}
      </div>
      <div className="topbar__side topbar__side--right">{right}</div>
    </div>
  );
}

/** В Telegram есть системная кнопка «Назад» (см. useBackButton в App), поэтому свою показываем только в браузере. */
function BackArrow() {
  const back = useStore((s) => s.back);
  if (isInTelegram) return null;
  return (
    <button className="icon-btn icon-btn--accent" aria-label={tr("Назад")} onClick={back}>
      <Icon name="back" stroke={2.5} />
    </button>
  );
}
