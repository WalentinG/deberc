import type { PlayedWith } from '../api';
import { t, tr } from '../i18n';
import { Avatar } from './Avatar';

/**
 * «С кем играл» — ряд аватарок с именами (прокрутка вбок). Тап кладёт человека в свободное место игрока.
 * Уже выбранные отмечены и не нажимаются. Пустой список — ничего не показываем.
 */
export function PeoplePicker({
  people,
  chosen,
  onPick,
  meId,
}: {
  people: PlayedWith[];
  chosen: readonly (number | null)[];
  onPick: (p: PlayedWith) => void;
  /** Я сам — подписан «Я». */
  meId?: number;
}) {
  if (people.length === 0) return null;
  return (
    <div className="people-picker" role="group" aria-label={t('С кем играл')}>
      {people.map((p) => {
        const on = chosen.includes(p.id);
        const name = p.id === meId ? tr('Я') : p.firstName;
        return (
          <button key={p.id} type="button" className="people-picker__item" aria-pressed={on} disabled={on} onClick={() => onPick(p)} aria-label={tr(`За стол: ${name}`)}>
            <Avatar profile={p} size={40} />
            <span className="people-picker__name">{name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Маленькая аватарка у поля игрока, выбранного по аватарке. */
export function SlotAvatar({ person }: { person: Pick<PlayedWith, 'firstName' | 'lastName' | 'photoUrl'> | undefined }) {
  return person ? <Avatar profile={person} size={22} /> : null;
}
