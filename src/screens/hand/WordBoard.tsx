import { Chip } from '../../components/Chip';
import { ComboChip } from '../../components/ComboChip';
import type { IconStyle } from '../../components/marks/icons';
import { availableCombos, canAddCombo, countCombo } from '../../domain/combos';
import type { Match } from '../../domain/types';
import { tr } from '../../i18n';
import { TEAMS } from './handForm';
import { markIcon } from './markIcon';
import type { HandFormApi } from './useHandForm';

/** «За слово» комбинациями: терцы, полтины, сотни и белла — по колонке на пару. */
export function WordBoard({ match, f, icons }: { match: Match; f: HandFormApi; icons: IconStyle | null }) {
  const { teams, rules } = match;
  const { combos, bella } = f.form;
  return (
    <div className="word-board">
      {TEAMS.map((t) => (
        <div key={t} className="combo-team combo-team--col" data-team={teams[t].name}>
          <div className="combo-team__chips">
            {availableCombos(rules).map((k) => (
              <ComboChip
                key={k}
                kind={k}
                icon={markIcon(icons, k)}
                count={countCombo(combos[t], k)}
                blocked={!canAddCombo(combos, t, k, rules).ok}
                onAdd={() => f.addCombo(t, k)}
                onRemove={() => f.removeCombo(t, k)}
              />
            ))}
            <Chip
              on={bella === t}
              disabled={f.activeSki === t}
              label={f.activeSki === t ? tr('Белла 20 — у пары с лыжей беллы не бывает') : tr('Белла 20')}
              icon={markIcon(icons, 'bella')}
              onClick={() => f.toggleBella(t)}
            >
              {tr('Белла')}
            </Chip>
          </div>
        </div>
      ))}
    </div>
  );
}
