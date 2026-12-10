import { useEffect, useState } from 'react';
import { tr } from '../i18n';
import { isStakeValid, matchPrice, matchStakeExample, STAKE_MODES, STAKE_PER_POINTS, stakeExamples, stakeMode } from '../domain/stake';
import type { Stake, StakeMode } from '../domain/types';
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

/** Ставка с копейками: «0,15» или «0.15» → 0.15; не больше 2 знаков после запятой и 5 цифр до. */
export function parseMoney(text: string): { text: string; value: number } {
  const clean = text.replace('.', ',').replace(/[^\d,]/g, '');
  const [int = '', ...rest] = clean.split(',');
  const frac = rest.join('').slice(0, 2);
  const shown = `${int.slice(0, 5)}${clean.includes(',') ? `,${frac}` : ''}`;
  return { text: shown, value: Number(`${int.slice(0, 5) || '0'}.${frac || '0'}`) };
}

/** Поле ставки: держит то, что набирают («0,» на полпути), а в расчёт отдаёт число. */
function MoneyInput({ value, onChange, className, invalid }: { value: number; onChange: (v: number) => void; className: string; invalid: boolean }) {
  const [text, setText] = useState(() => (value ? String(value).replace('.', ',') : ''));
  // Значение поменяли снаружи (сброс, другой расчёт) — показываем его.
  useEffect(() => {
    if (parseMoney(text).value !== value) setText(value ? String(value).replace('.', ',') : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      className={className}
      aria-invalid={invalid}
      type="text"
      inputMode="decimal"
      placeholder="1"
      value={text}
      onChange={(e) => {
        const next = parseMoney(e.target.value);
        setText(next.text);
        onChange(next.value);
      }}
    />
  );
}

/** «Расчёт» — игра на интерес: способ (за очки / за партию), ставка или цена партии, марс. Суммы считает domain/stake.ts. */
export function StakeCard({ stake, onChange, initial, target }: Props) {
  const patch = (over: Partial<Stake>) => stake && onChange({ ...stake, ...over });
  const mode = stake ? stakeMode(stake) : 'points';
  const byMatch = mode === 'match';
  const examples = stakeExamples(stake, target);
  const matchExample = matchStakeExample(stake);
  const modeLabels: Record<StakeMode, string> = { points: tr('За очки'), match: tr('За партию') };
  // Цену партии кладём в расчёт сразу при выборе «за партию» — чтобы в партии лежало то, что видел игрок.
  const setMode = (next: StakeMode) =>
    stake && patch(next === 'match' ? { mode: 'match', matchAmount: matchPrice(stake) } : { mode: 'points' });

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
          <SegmentedControl<StakeMode>
            label={tr('Способ расчёта')}
            value={mode}
            options={STAKE_MODES.map((m) => ({ value: m, label: modeLabels[m] }))}
            onChange={setMode}
          />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            {byMatch ? (
              <label className="label field">
                {tr('Цена партии')}
                <input
                  className={matchPrice(stake) > 0 ? 'input input--strong' : 'input input--strong input--error'}
                  aria-invalid={!(matchPrice(stake) > 0)}
                  type="text"
                  inputMode="numeric"
                  placeholder="100"
                  value={matchPrice(stake) || ''}
                  onChange={(e) => patch({ matchAmount: digits(e.target.value, 6) })}
                />
              </label>
            ) : (
              <label className="label field">
                {tr('Ставка')}
                {/* Можно с копейками: 0,15 грн за очко. */}
                <MoneyInput
                  className={stake.amount > 0 ? 'input input--strong' : 'input input--strong input--error'}
                  invalid={!(stake.amount > 0)}
                  value={stake.amount}
                  onChange={(amount) => patch({ amount })}
                />
              </label>
            )}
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
          {!byMatch && (
            <SegmentedControl<number>
              label={tr('За сколько очков')}
              value={stake.perPoints}
              options={STAKE_PER_POINTS.map((n) => ({ value: n, label: `${tr('за')} ${pointsCount(n)}` }))}
              onChange={(perPoints) => patch({ perPoints })}
            />
          )}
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
          {!isStakeValid(stake) ? (
            <div className="small danger" role="alert">
              {byMatch ? tr('Укажите цену партии — больше нуля') : tr('Укажите ставку — больше нуля')}
            </div>
          ) : matchExample ? (
            <div className="muted small" data-testid="stake-example">
              {tr('Проиграли')} — {money(matchExample.plain.total, stake)}
              {matchExample.mars.marsExtra > 0 && `, ${tr('с марсом')} — ${money(matchExample.mars.total, stake)}`}
            </div>
          ) : (
            examples.length > 0 && (
              <div className="muted small" data-testid="stake-example">
                {tr('Например')}:{' '}
                {examples
                  .map((e) => `${e.winner} : ${e.loser} → ${money(e.sum.total, stake)}${e.sum.marsExtra > 0 ? ` (${stakeMars(stake)})` : ''}`)
                  .join(' · ')}
              </div>
            )
          )}
        </>
      )}
    </div>
  );
}
