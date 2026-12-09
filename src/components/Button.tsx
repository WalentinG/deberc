import { t, tn } from '../i18n';
import type { ButtonHTMLAttributes } from 'react';
import { Icon, type IconName } from './Icon';

type Props = ButtonHTMLAttributes<HTMLButtonElement>;

/** Главная кнопка экрана: «Записать», «+ Сдача», «Начать партию». */
export function PrimaryButton(props: Props) {
  return <button {...props} className="btn">{tn(props.children)}</button>;
}

/** Спокойная кнопка: мягкий фон акцента, текст акцентом («Продолжить»). */
export function SoftButton(props: Props) {
  return <button {...props} className="btn btn--soft">{tn(props.children)}</button>;
}

/** Вторая по важности кнопка. plain — текст обычным цветом, а не акцентным. */
export function SecondaryButton({ plain, ...props }: Props & { plain?: boolean }) {
  return <button {...props} className={plain ? 'btn btn--secondary btn--plain' : 'btn btn--secondary'}>{tn(props.children)}</button>;
}

/** Кнопка-ссылка без фона: «Отмена», «Сброс», «Все». */
export function LinkButton({ tone, small, ...props }: Props & { tone?: 'muted' | 'danger'; small?: boolean }) {
  const cls = ['link', small && 'link--small', tone && `link--${tone}`].filter(Boolean).join(' ');
  return <button {...props} className={cls}>{tn(props.children)}</button>;
}

/** Квадратная кнопка 44×44 с иконкой. label обязателен — его читает скринридер. */
export function IconButton({
  icon,
  label,
  accent,
  danger,
  muted,
  ...props
}: Props & { icon: IconName; label: string; accent?: boolean; danger?: boolean; muted?: boolean }) {
  const cls = ['icon-btn', accent && 'icon-btn--accent', danger && 'icon-btn--danger', muted && 'icon-btn--muted']
    .filter(Boolean)
    .join(' ');
  return (
    <button {...props} aria-label={t(label)} title={t(label)} className={cls}>
      <Icon name={icon} size={muted ? 18 : 22} />
    </button>
  );
}
