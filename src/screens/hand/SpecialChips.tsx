import { Chip } from '../../components/Chip';
import type { IconStyle } from '../../components/marks/icons';
import type { Match } from '../../domain/types';
import { tr } from '../../i18n';
import { markIcon } from './markIcon';
import type { HandFormApi } from './useHandForm';

/** Особые случаи: «Бэйт» без подсчёта, «Лыжа», «Штраф». У кого лыжа и штраф — видно значком на карточке пары вверху. */
export function SpecialChips({ f, icons }: { match: Match; f: HandFormApi; icons: IconStyle | null }) {
  const { mode } = f.form;
  return (
    <div className="row-flex wrap" style={{ gap: 8 }}>
      <Chip dashed danger on={mode === 'bait'} icon={markIcon(icons, 'bait')} onClick={() => f.toggleMode('bait')}>
        {tr('Бэйт')}
      </Chip>
      <Chip dashed on={f.activeSki !== null} disabled={f.redealOnly} icon={markIcon(icons, 'ski')} onClick={f.cycleSki}>
        {tr('Лыжа')}
      </Chip>
      <Chip dashed danger on={mode === 'penalty'} icon={markIcon(icons, 'penalty')} onClick={f.cyclePenalty}>
        {tr('Штраф')}
      </Chip>
    </div>
  );
}
