import { Chip } from '../../components/Chip';
import type { IconStyle } from '../../components/marks/icons';
import type { Match } from '../../domain/types';
import { tr } from '../../i18n';
import { markIcon } from './markIcon';
import type { HandFormApi } from './useHandForm';

/** Особые случаи: «Бэйт» без подсчёта, «Лыжа», «Штраф». */
export function SpecialChips({ match, f, icons }: { match: Match; f: HandFormApi; icons: IconStyle | null }) {
  const { teams } = match;
  const { mode, playing } = f.form;
  return (
    <div className="row-flex wrap" style={{ gap: 8 }}>
      <Chip dashed danger on={mode === 'bait'} icon={markIcon(icons, 'bait')} onClick={() => f.toggleMode('bait')}>
        {mode === 'bait' ? tr(`Бэйт у ${teams[playing].name}`) : tr('Бэйт')}
      </Chip>
      <Chip dashed on={f.activeSki !== null} disabled={f.redealOnly} icon={markIcon(icons, 'ski')} onClick={f.cycleSki}>
        {f.activeSki === null ? tr('Лыжа') : tr(`Лыжа у ${teams[f.activeSki].name}`)}
      </Chip>
      <Chip dashed danger on={mode === 'penalty'} icon={markIcon(icons, 'penalty')} onClick={() => f.toggleMode('penalty')}>
        {tr('Штраф')}
      </Chip>
    </div>
  );
}
