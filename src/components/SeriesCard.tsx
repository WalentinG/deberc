import { tr } from '../i18n';
import { SERIES_AUTO_CLOSE, type SeriesAutoClose, type SeriesCandidate, type SeriesChoice, type SeriesDraft } from '../domain/series';
import { seriesAutoCloseTitle } from '../format';
import { Toggle } from './Controls';
import { SegmentedControl } from './SegmentedControl';

interface Props {
  /** Что можно продолжить; null — продолжать нечего (включили — начнётся новая серия). */
  candidate: SeriesCandidate | null;
  /** Что выбрано сейчас (domain/series.ts: seriesChoice). */
  choice: SeriesChoice;
  /** Правка черновика карточки. */
  onChange: (next: SeriesDraft) => void;
  draft: SeriesDraft | undefined;
}

/**
 * «Серия» в новой партии — в стиле карточки «Расчёт»: заголовок, подпись, тумблер справа; включили — раскрывается.
 * Внутри: «Продолжить серию» / «Начать новую» (если есть что продолжить), «Закончится сама через», «Общий расчёт в серии».
 * Что продолжать и какие настройки подставить — решает домен (seriesCandidate, seriesChoice).
 */
export function SeriesCard({ candidate, choice, onChange, draft }: Props) {
  const d = draft ?? {};
  const { on, mode, options } = choice;
  const hint = !on
    ? tr('Общий счёт по партиям и общий расчёт')
    : mode === 'continue' && candidate
      ? tr(`Продолжаем серию «${candidate.names[0]} — ${candidate.names[1]}»: партия ${candidate.no}, счёт ${candidate.wins[0]} : ${candidate.wins[1]}`)
      : tr('Новая серия: эта партия — первая');

  return (
    <div className="card card--pad" data-testid="series-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span className="row-flex between">
        <span>
          {tr('Серия')}
          <span className="muted small" style={{ display: 'block' }} data-testid="series-card-hint">
            {hint}
          </span>
        </span>
        <Toggle label={tr('Серия')} on={on} onChange={(next) => onChange({ ...d, on: next })} />
      </span>
      {on && (
        <>
          {candidate && (
            <SegmentedControl<'continue' | 'new'>
              label={tr('Продолжить или начать новую серию')}
              value={mode}
              options={[
                { value: 'continue', label: tr('Продолжить серию') },
                { value: 'new', label: tr('Начать новую') },
              ]}
              // Сменили выбор — настройки снова по умолчанию для этого выбора (свои у серии или глобальные).
              onChange={(next) => onChange({ on: true, mode: next })}
            />
          )}
          <div className="label">{tr('Закончится сама через')}</div>
          <SegmentedControl<SeriesAutoClose>
            label={tr('Закончится сама через')}
            value={options.autoClose}
            options={SERIES_AUTO_CLOSE.map((v) => ({ value: v, label: seriesAutoCloseTitle(v) }))}
            onChange={(autoClose) => onChange({ ...d, on: true, autoClose })}
          />
          <span className="row-flex between">
            <span>
              {tr('Общий расчёт в серии')}
              <span className="muted small" style={{ display: 'block' }}>
                {tr('иначе — только счёт по партиям')}
              </span>
            </span>
            <Toggle label={tr('Общий расчёт в серии')} on={options.totals} onChange={(totals) => onChange({ ...d, on: true, totals })} />
          </span>
        </>
      )}
    </div>
  );
}
