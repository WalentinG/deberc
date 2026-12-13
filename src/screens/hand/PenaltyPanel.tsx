import { Stepper, Toggle } from '../../components/Controls';
import { Row } from '../../components/List';
import { tr } from '../../i18n';
import type { HandFormApi } from './useHandForm';

/** Панель штрафа (кому — нажатиями на «Штраф», значок на карточке пары): сколько, писать ли сдачу, пересдает ли тот же. */
export function PenaltyPanel({ f }: { f: HandFormApi }) {
  const { penaltyPoints, penaltyWithScore, penaltyRedeal } = f.form;
  return (
    <div className="card panel">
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
          label={tr('Пересдает тот же')}
          hint={penaltyRedeal ? tr('следующую сдачу сдает тот же') : tr('нет — сдает следующий по кругу')}
          right={<Toggle label={tr('Пересдает тот же')} on={penaltyRedeal} onChange={(on) => f.patch({ penaltyRedeal: on })} />}
        />
      </div>
    </div>
  );
}
