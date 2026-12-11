import type { ReactNode } from 'react';
import { Chip } from './Chip';
import { MarkIcon } from './marks/Mark';
import { MARK_TONES, type IconStyle, type MarkKind } from './marks/icons';
import { COMBO_TITLES } from '../domain/combos';
import { COMBINATION_POINTS, type CombinationKind } from '../domain/types';
import { tr } from '../i18n';

/** Значок пометки того же цвета, что в записке (тон выбранного набора), но без подложки. */
export function MarkInk({ kind, style, size }: { kind: MarkKind; style: IconStyle; size: number }) {
  return (
    <span className={`mark-ink mark-ink--${MARK_TONES[style][kind]}`}>
      <MarkIcon kind={kind} style={style} size={size} />
    </span>
  );
}

/** Чип комбинации: короткий тег «Терц» (очки — в подписи для диктора и в сумме пары), выбрана — «Терц ×2» и «−». */
export function ComboChip(props: {
  kind: CombinationKind;
  count: number;
  blocked: boolean;
  icon?: ReactNode;
  onAdd: () => void;
  onRemove: () => void;
}) {
  const { kind, count, blocked, icon, onAdd, onRemove } = props;
  const points = COMBINATION_POINTS[kind];
  if (count === 0) {
    return (
      <Chip dimmed={blocked} icon={icon} label={`${tr(COMBO_TITLES[kind])} ${points}`} onClick={onAdd}>
        {tr(COMBO_TITLES[kind])}
      </Chip>
    );
  }
  return (
    <span className="chip-pair">
      <Chip on icon={icon} label={tr(`${COMBO_TITLES[kind]}: ${count}, добавить ещё`)} onClick={onAdd}>
        {tr(COMBO_TITLES[kind])}
        {count > 1 && ` ×${count}`}
      </Chip>
      <button className="chip-minus" aria-label={tr(`Убрать: ${COMBO_TITLES[kind]}`)} onClick={onRemove}>
        −
      </button>
    </span>
  );
}
