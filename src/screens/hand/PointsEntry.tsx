import { Keypad } from '../../components/Keypad';
import { opponentTotal } from '../../domain/combos';
import type { Match } from '../../domain/types';
import { tr } from '../../i18n';
import { TEAMS } from './handForm';
import type { HandFormApi } from './useHandForm';

/** Очки за сдачу: поля ввода двух пар (второй — остаток) и своя клавиатура; без ввода (бэйт, лыжа) — карточки «авто». */
export function PointsEntry({ match, f }: { match: Match; f: HandFormApi }) {
  const { teams } = match;
  const { entryTeam, digits } = f.form;

  // Очки только для чтения: бэйт, лыжа, штраф со сдачей без ввода. Штраф-пересдача — без очков совсем.
  if (!f.needsPoints) {
    if (f.redealOnly) return null;
    return (
      <div className="row-flex" style={{ alignItems: 'stretch' }}>
        {TEAMS.map((t) => (
          <div key={t} className="card entry-card" aria-label={tr(`${teams[t].name} получат`)}>
            <div className="muted small">
              {teams[t].name} {tr('· авто')}
            </div>
            <div className="entry-card__value entry-card__value--auto">{f.row ? f.row.result.scored[t] : '—'}</div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <>
      <div className="row-flex" style={{ alignItems: 'stretch' }}>
        {TEAMS.map((t) => {
          const isEntry = t === entryTeam;
          // Обе карточки — одинаковые поля ввода (один и тот же элемент остается на месте). Нажали на поле
          // второй пары — фокус просто переходит в него, клавиатура не закрывается и экран не прокручивается;
          // ввод переключается на эту пару (ее число выделено — новая цифра заменяет).
          return (
            <label key={t} className={isEntry ? 'card card--active entry-card' : 'card entry-card'}>
              <div className="muted small">{teams[t].name}</div>
              <input
                className={isEntry ? 'entry-input' : 'entry-input entry-input--auto'}
                type="text"
                inputMode="none" // только своя клавиатура: телефонная не открывается
                pattern="[0-9]*"
                enterKeyHint="done"
                data-enter="submit"
                autoComplete="off"
                placeholder={isEntry ? `${f.range.min}–${f.range.max}` : '—'}
                aria-label={isEntry ? tr(`Очки команды ${teams[t].name}`) : tr(`Вводить очки команды ${teams[t].name}`)}
                value={isEntry ? digits : f.entered === null ? '' : String(opponentTotal(f.word, f.entered))}
                onFocus={() => {
                  if (!isEntry) f.focusOther(t);
                }}
                onChange={(e) => {
                  if (isEntry) f.typeDigits(e.target.value);
                }}
              />
            </label>
          );
        })}
      </div>
      <Keypad {...f.keypad} />
    </>
  );
}
