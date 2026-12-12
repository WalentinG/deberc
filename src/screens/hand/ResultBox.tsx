import type { ReactNode } from 'react';
import { MarkInk } from '../../components/ComboChip';
import { Icon } from '../../components/Icon';
import type { IconStyle, MarkKind } from '../../components/marks/icons';
import type { ScoresheetRow } from '../../domain/scoring';
import type { Match, TeamId } from '../../domain/types';
import { tr } from '../../i18n';
import { TEAMS } from './handForm';

/**
 * Окно результата — всегда две короткие строки, высота не меняется (экран не дёргается):
 * 1) что произошло (или предупреждение ввода), 2) что запишется и каким станет счёт.
 */
export function ResultBox(props: {
  match: Match;
  row: ScoresheetRow | null;
  errors: string[];
  forcedBait: boolean;
  warn?: string;
  icons: IconStyle | null;
}) {
  const { warn = '' } = props;
  const { tone, title, line } = resultLines(props);
  // Пока сдача не введена и сказать нечего — окна нет совсем (место не держим); ошибки и предупреждения — здесь же.
  if (tone === 'empty' && !warn) return null;
  // Видно только ошибки и предупреждения ввода. Итог сдачи («сыграли», «бэйт»…) — плашкой у имени пары вверху;
  // само окно с итогом остаётся только для чтения с экрана (sr-only).
  const visible = Boolean(warn) || props.errors.length > 0;
  return (
    <div className={`result result--${warn ? 'bait' : tone}${visible ? '' : ' sr-only'}`} aria-live="polite">
      <span className={warn ? 'result__title danger' : 'result__title'}>{warn || title}</span>
      {/* Предупреждение — только текст, без «107 : 55 → …»: цифры в нём лишние. */}
      <span className="result__line">{warn ? '' : line}</span>
    </div>
  );
}

function resultLines(props: {
  match: Match;
  row: ScoresheetRow | null;
  errors: string[];
  forcedBait: boolean;
  icons: IconStyle | null;
}): {
  tone: 'made' | 'bait' | 'hanging' | 'empty';
  title: ReactNode;
  line: ReactNode;
} {
  const { match, row, errors, forcedBait, icons } = props;
  // Со значками первая строка короче: значок вместо слова («Бэйт у», «Висяк», «Штраф»).
  // Слово остаётся скрытым текстом — для экранного диктора.
  const lead = (kind: MarkKind, word: string) =>
    icons ? (
      <>
        <span className="result__icon" aria-hidden="true">
          <MarkInk kind={kind} style={icons} size={16} />
        </span>
        <span className="sr-only">{tr(word)}</span>
      </>
    ) : (
      tr(word)
    );
  if (errors.length > 0) return { tone: 'bait', title: <span className="danger">{errors.map(tr).join('. ')}</span>, line: '' };
  if (!row) return { tone: 'empty', title: '', line: '' };

  const { result, playing, baitNo, totals } = row;
  const { rules, teams } = match;
  const p = teams[playing].name;
  const score = (
    <>
      {' → '}
      {totals.A} : {totals.B}
    </>
  );
  // Штрафы сверх сдачи (лыжа, штраф + запись). Штраф за бэйт уже в первой строке («Б3 −100») — его не повторяем.
  const fine = (t: TeamId) => result.penalties[t] - (t === playing ? row.baitPenalty : 0);
  const fines = TEAMS.filter((t) => fine(t) > 0)
    .map((t) => ` · ${teams[t].name} −${fine(t)}`)
    .join('');

  switch (result.outcome) {
    case 'made':
      return {
        tone: 'made',
        title: (
          <span className="success">
            <Icon name="check" size={16} stroke={3} /> {p} {tr('сыграли')}
          </span>
        ),
        line: (
          <>
            <b>
              {result.scored.A} : {result.scored.B}
            </b>
            {score}
            {fines}
          </>
        ),
      };
    case 'bait': {
      const cell = (t: TeamId) => (t !== playing ? result.scored[t] : forcedBait ? '0' : `0 (${result.raw[t]})`);
      const fined = baitNo !== null && baitNo >= rules.baitPenaltyFrom;
      return {
        tone: 'bait',
        title: (
          <span className="danger">
            {lead('bait', 'Бэйт у ')}
            {p} · {tr('Б')}
            {baitNo}
            {fined ? ` −${rules.baitPenalty}` : tr(` из ${rules.baitPenaltyFrom}`)}
          </span>
        ),
        line: (
          <>
            <b>
              {cell('A')} : {cell('B')}
            </b>
            {score}
            {fines}
          </>
        ),
      };
    }
    case 'hanging':
      return {
        tone: 'hanging',
        title: (
          <>
            {icons ? lead('hanging', 'Висяк') : <b>{tr('Висяк')}</b>}
            {icons ? <span className="sr-only"> · </span> : ' · '}
            {p} {tr('зависнет ')}
            {result.hangingOut?.points}
          </>
        ),
        line: (
          <>
            <b>
              {result.scored.A} : {result.scored.B}
            </b>
            {score}
            {fines}
          </>
        ),
      };
    case 'closed':
      // Наследие: досрочное закрытие ввести нельзя — сюда не попадаем (черновик сдачи всегда без closing).
      return { tone: 'empty', title: '', line: '' };
    case 'penalty':
      return {
        tone: 'bait',
        title: (
          <span className="danger">
            {lead('penalty', 'Штраф ')}
            {TEAMS.filter((t) => result.penalties[t] > 0)
              .map((t) => `${teams[t].name} −${result.penalties[t]}`)
              .join(', ')}{' '}
            · {tr('пересдача')}
          </span>
        ),
        line: (
          <>
            {tr('счёт')} {totals.A} : {totals.B}
          </>
        ),
      };
  }
}
