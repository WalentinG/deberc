import { tr } from '../i18n';
import type { SeriesCandidate, SeriesChoice, SeriesDraft } from '../domain/series';
import { LinkButton } from './Button';
import { Toggle } from './Controls';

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
 * «Серия» в новой партии — в стиле карточки «Расчёт»: заголовок, короткая подпись, тумблер справа. Больше ничего:
 * автозакрытие — в Настройки → «Серии партий», общий расчёт серии показывается сам, если в партиях есть расчёт.
 * Есть что продолжить — продолжаем; начать с нуля с теми же парами — тихая ссылка «начать новую серию» под подписью
 * (и обратно — «продолжить серию»). Что продолжать — решает домен (seriesCandidate, seriesChoice).
 */
export function SeriesCard({ candidate, choice, onChange, draft }: Props) {
  const d = draft ?? {};
  const { on, mode } = choice;
  const hint = !on
    ? tr('Общий счёт по партиям и общий расчёт')
    : mode === 'continue' && candidate
      ? tr(`Продолжаем серию «${candidate.names[0]} — ${candidate.names[1]}»: партия ${candidate.no}, счёт ${candidate.wins[0]} : ${candidate.wins[1]}`)
      : tr('Новая серия: эта партия — первая');

  return (
    <div className="card card--pad" data-testid="series-card" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span className="row-flex between">
        <span>
          {tr('Серия')}
          <span className="muted small" style={{ display: 'block' }} data-testid="series-card-hint">
            {hint}
          </span>
        </span>
        <Toggle label={tr('Серия')} on={on} onChange={(next) => onChange({ ...d, on: next })} />
      </span>
      {on && candidate && (
        // Тихая ссылка вровень с подписью; поле касания 44px заходит в отступы карточки, а не раздувает её.
        <span style={{ margin: '-8px 0 -12px -4px' }}>
          {mode === 'continue' ? (
            <LinkButton small tone="muted" onClick={() => onChange({ on: true, mode: 'new' })}>
              {tr('начать новую серию')}
            </LinkButton>
          ) : (
            <LinkButton small tone="muted" onClick={() => onChange({ on: true, mode: 'continue' })}>
              {tr('продолжить серию')}
            </LinkButton>
          )}
        </span>
      )}
    </div>
  );
}
