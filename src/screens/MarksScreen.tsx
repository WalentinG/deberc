import { useMemo, useState, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { DEFAULT_LEDGER_FORMAT, Ledger, LEDGER_FORMATS } from '../components/Ledger';
import { MarkIcon } from '../components/marks/Mark';
import { DEFAULT_MARK_STYLE, MARK_NAMES, MARK_STYLES, MARK_TONES, type MarkKind, type MarkStyle } from '../components/marks/icons';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import type { LedgerFormat } from '../components/Ledger';
import { DEFAULT_PRESET } from '../domain/rules';
import { computeMatch } from '../domain/scoring';
import type { HandInput, Match } from '../domain/types';
import { useStore } from '../store';
import { haptic } from '../telegram';
import { PREVIEW_TOKENS, tokensStyle } from '../themes/themes';

// Настройки → Вид записки: два экрана — «Формат счёта» и «Значки».
// Устройство одинаковое: сверху одно компактное превью (светлая/тёмная), ниже список вариантов.
// Нажатие на вариант сразу меняет превью и сохраняется.

const LEGEND: MarkKind[] = ['bait', 'ski', 'terz', 'fifty', 'bella', 'penalty', 'closing'];

/** Короткий пример партии для превью: 2 терца + белла, бэйт с полтиной у соперника, лыжа с −100. */
function sampleMatch(): Match {
  const hand = (id: string, input: Partial<HandInput>) => ({
    id,
    createdAt: 0,
    input: { playing: 'A', cardsA: 81, combos: { A: [], B: [] }, bella: null, ski: null, ...input } as HandInput,
  });
  return {
    id: 'sample',
    createdAt: 0,
    teams: { A: { name: 'Мы', players: ['', ''] }, B: { name: 'Вы', players: ['', ''] } },
    rules: { ...DEFAULT_PRESET.rules, target: 2000 },
    firstDealer: 'A',
    finishedAt: null,
    hands: [
      hand('1', { playing: 'A', cardsA: 100, combos: { A: ['terz', 'terz'], B: [] }, bella: 'A' }),
      hand('2', { playing: 'B', cardsA: 110, combos: { A: [], B: ['fifty'] } }),
      hand('3', { playing: 'A', ski: 'B' }),
    ],
  };
}

/** Общая часть экранов: переключатель темы превью + липкое превью + список вариантов. */
function PreviewLayout(props: {
  title: string;
  hint: string;
  format: LedgerFormat;
  markStyle: MarkStyle;
  /** Что показать над таблицей в превью (например, легенда значков). */
  extra?: ReactNode;
  children: ReactNode;
}) {
  const [scheme, setScheme] = useState<'light' | 'dark'>('light');
  const match = useMemo(sampleMatch, []);
  const state = useMemo(() => computeMatch(match), [match]);

  return (
    <Screen>
      <TopBar title={props.title} />
      <div className="preview-sticky">
        <SegmentedControl<'light' | 'dark'>
          label="Тема превью"
          value={scheme}
          options={[
            { value: 'light', label: 'Светлая' },
            { value: 'dark', label: 'Тёмная' },
          ]}
          onChange={setScheme}
        />
        <div className="preview-area" style={tokensStyle(PREVIEW_TOKENS[scheme])}>
          {props.extra}
          <Ledger match={match} state={state} markStyle={props.markStyle} format={props.format} highlightLast={false} />
        </div>
      </div>
      <div className="muted small">{props.hint}</div>
      <div className="card list">{props.children}</div>
    </Screen>
  );
}

function OptionRow(props: { title: string; description: string; selected: boolean; onSelect: () => void }) {
  return (
    <button
      className="list-row"
      aria-pressed={props.selected}
      onClick={() => {
        haptic.tap();
        props.onSelect();
      }}
    >
      <span className="list-row__text">
        {props.title}
        <span className="list-row__hint">{props.description}</span>
      </span>
      <span className="option-check" aria-hidden="true">
        {props.selected && <Icon name="check" size={20} stroke={3} />}
      </span>
    </button>
  );
}

/** Настройки → Вид записки → Формат счёта. */
export function LedgerFormatScreen() {
  const markStyle = useStore((s) => s.settings.markStyle ?? DEFAULT_MARK_STYLE);
  const format = useStore((s) => s.settings.ledgerFormat ?? DEFAULT_LEDGER_FORMAT);
  const patchSettings = useStore((s) => s.patchSettings);

  return (
    <PreviewLayout title="Формат счёта" hint="Как писать очки в записке." format={format} markStyle={markStyle}>
      {LEDGER_FORMATS.map((opt) => (
        <OptionRow
          key={opt.id}
          title={opt.title}
          description={opt.description}
          selected={opt.id === format}
          onSelect={() => patchSettings({ ledgerFormat: opt.id })}
        />
      ))}
    </PreviewLayout>
  );
}

/** Настройки → Вид записки → Значки. */
export function MarkStyleScreen() {
  const markStyle = useStore((s) => s.settings.markStyle ?? DEFAULT_MARK_STYLE);
  const format = useStore((s) => s.settings.ledgerFormat ?? DEFAULT_LEDGER_FORMAT);
  const patchSettings = useStore((s) => s.patchSettings);
  const iconStyle = markStyle === 'words' ? null : markStyle;

  const legend = iconStyle && (
    <div className="style-option__legend">
      {LEGEND.map((k) => (
        <span key={k}>
          <span className={`mark--${MARK_TONES[iconStyle][k]}`} style={{ background: 'none', display: 'flex' }}>
            <MarkIcon kind={k} style={iconStyle} size={18} />
          </span>
          {MARK_NAMES[k]}
        </span>
      ))}
    </div>
  );

  return (
    <PreviewLayout
      title="Значки"
      hint="Как отмечать бэйт, лыжу, комбинации и штрафы. Повторы пишутся числом: 2× терц."
      format={format}
      markStyle={markStyle}
      extra={legend}
    >
      {MARK_STYLES.map((opt) => (
        <OptionRow
          key={opt.id}
          title={opt.title}
          description={opt.description}
          selected={opt.id === markStyle}
          onSelect={() => patchSettings({ markStyle: opt.id })}
        />
      ))}
    </PreviewLayout>
  );
}
