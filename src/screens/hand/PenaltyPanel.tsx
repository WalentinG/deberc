import { Stepper, Toggle } from '../../components/Controls';
import { Row } from '../../components/List';
import { SegmentedControl } from '../../components/SegmentedControl';
import type { Match, TeamId } from '../../domain/types';
import { tr } from '../../i18n';
import { TEAMS } from './handForm';
import type { HandFormApi } from './useHandForm';

/** Панель штрафа: кому, сколько, писать ли сдачу, пересдаёт ли тот же. */
export function PenaltyPanel({ match, f }: { match: Match; f: HandFormApi }) {
  const { teams } = match;
  const { penaltyTeam, penaltyPoints, penaltyWithScore, penaltyRedeal } = f.form;
  return (
    <div className="card panel">
      <SegmentedControl<TeamId>
        label={tr('Кому штраф')}
        value={penaltyTeam}
        options={TEAMS.map((t) => ({ value: t, label: tr(`Штраф ${teams[t].name}`) }))}
        onChange={(team) => f.patch({ penaltyTeam: team })}
      />
      <div className="row-flex" style={{ justifyContent: 'space-between' }}>
        <span>{tr('Сколько')}</span>
        <Stepper
          label={tr('Размер штрафа')}
          value={penaltyPoints}
          format={(n) => `−${n}`}
          step={50}
          min={50}
          max={1000}
          onChange={(points) => f.patch({ penaltyPoints: points })}
        />
      </div>
      <div className="panel__rows">
        <Row
          label={tr('Записать сдачу')}
          hint={penaltyWithScore ? tr('очки как обычно, плюс штраф') : tr('сдача не пишется — только штраф')}
          right={<Toggle label={tr('Записать сдачу')} on={penaltyWithScore} onChange={(on) => f.patch({ penaltyWithScore: on })} />}
        />
        <Row
          label={tr('Пересдаёт тот же')}
          hint={penaltyRedeal ? tr('следующую сдачу сдаёт тот же') : tr('нет — сдаёт следующий по кругу')}
          right={<Toggle label={tr('Пересдаёт тот же')} on={penaltyRedeal} onChange={(on) => f.patch({ penaltyRedeal: on })} />}
        />
      </div>
    </div>
  );
}
