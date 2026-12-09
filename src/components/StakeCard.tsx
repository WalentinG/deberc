import { tr } from '../i18n';
import { isStakeValid, STAKE_PER_POINTS, stakeExamples } from '../domain/stake';
import type { Stake } from '../domain/types';
import { money, pointsCount, stakeMars } from '../format';
import { Toggle } from './Controls';
import { SegmentedControl } from './SegmentedControl';

interface Props {
  /** Текущий расчёт; null — выключен (карточка свёрнута в одну строку). */
  stake: Stake | null;
  onChange: (stake: Stake | null) => void;
  /** Что подставить при включении: последний расчёт, с которым играли. */
  initial: Stake;
  /** Цель партии — для примера «1001 : 700 → 30 грн». */
  target: number;
}

const digits = (text: string, max: number) => Number(text.replace(/\D/g, '').slice(0, max));

/** «Расчёт» — игра на интерес: ставка, за сколько очков, марс. Суммы считает domain/stake.ts. */
export function StakeCard({ stake, onChange, initial, target }: Props) {
  const patch = (over: Partial<Stake>) => stake && onChange({ ...stake, ...over });
  const examples = stakeExamples(stake, target);

  return (
    <div className="card card--pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span className="row-flex between">
        <span>
          {tr('Расчёт')}
          <span className="muted small" style={{ display: 'block' }}>
            {tr('Игра на интерес: кто кому сколько должен')}
          </span>
        </span>
        <Toggle label={tr('Расчёт')} on={!!stake} onChange={(on) => onChange(on ? { ...initial } : null)} />
      </span>
      {stake && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <label className="label field">
              {tr('Ставка')}
              <input
                className={stake.amount > 0 ? 'input input--strong' : 'input input--strong input--error'}
                aria-invalid={!(stake.amount > 0)}
                type="text"
                inputMode="numeric"
                placeholder="1"
                value={stake.amount || ''}
                onChange={(e) => patch({ amount: digits(e.target.value, 5) })}
              />
            </label>
            <label className="label field">
              {tr('Валюта')}
              <input
                className="input"
                type="text"
                maxLength={6}
                value={stake.currency}
                onChange={(e) => patch({ currency: e.target.value })}
                onBlur={() => patch({ currency: stake.currency.trim() })}
              />
            </label>
          </div>
          <SegmentedControl<number>
            label={tr('За сколько очков')}
            value={stake.perPoints}
            options={STAKE_PER_POINTS.map((n) => ({ value: n, label: `${tr('за')} ${pointsCount(n)}` }))}
            onChange={(perPoints) => patch({ perPoints })}
          />
          <SegmentedControl<Stake['mars']>
            label={tr('Марс')}
            value={stake.mars}
            options={[
              { value: 'none', label: tr('без марса') },
              { value: 'double', label: `${tr('марс')} ×2` },
              { value: 'bonus', label: `${tr('марс')} + ${tr('сумма')}` },
            ]}
            onChange={(mars) => patch({ mars })}
          />
          {stake.mars === 'bonus' && (
            <label className="label field">
              {tr('Доплата за марс')}
              <input
                className="input input--strong"
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={stake.marsBonus || ''}
                onChange={(e) => patch({ marsBonus: digits(e.target.value, 6) })}
              />
            </label>
          )}
          {isStakeValid(stake) ? (
            examples.length > 0 && (
              <div className="muted small" data-testid="stake-example">
                {tr('Например')}:{' '}
                {examples
                  .map((e) => `${e.winner} : ${e.loser} → ${money(e.sum.total, stake)}${e.sum.marsExtra > 0 ? ` (${stakeMars(stake)})` : ''}`)
                  .join(' · ')}
              </div>
            )
          ) : (
            <div className="small danger" role="alert">
              {tr('Укажите ставку — больше нуля')}
            </div>
          )}
        </>
      )}
    </div>
  );
}
