import { MarkInk } from '../../components/ComboChip';
import type { IconStyle, MarkKind } from '../../components/marks/icons';

/** Значок пометки как в записке; «Словами» и «Без пометок» (icons = null) — без значка. */
export const markIcon = (icons: IconStyle | null, kind: MarkKind) => (icons ? <MarkInk kind={kind} style={icons} size={15} /> : undefined);
