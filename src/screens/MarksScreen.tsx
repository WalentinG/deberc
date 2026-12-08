import { useMemo, useState, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { DEFAULT_LEDGER_FORMAT, Ledger, LEDGER_FORMATS } from '../components/Ledger';
import { MarkIcon } from '../components/marks/Mark';
import { DEFAULT_MARK_STYLE, MARK_NAMES, MARK_STYLES, MARK_TONES, type MarkKind } from '../components/marks/icons';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { DEFAULT_PRESET } from '../domain/rules';
import { computeMatch } from '../domain/scoring';
import type { HandInput, Match } from '../domain/types';
import { useStore } from '../store';
import { haptic } from '../telegram';
import { PREVIEW_TOKENS, tokensStyle } from '../themes/themes';

const LEGEND: MarkKind[] = ['bait', 'ski', 'terz', 'fifty', 'bella', 'penalty', 'closing'];

/** Пример партии для превью: обычная сдача с 2 терцами и беллой, бэйт, лыжа, штраф, «Партия!». */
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
      hand('4', { penalty: { team: 'B', points: 100, withScore: false } }),
      hand('5', { closing: { team: 'A', cards: 120 }, bella: 'A' }),
    ],
  };
}

/** Настройки → Вид записки: формат счёта и значки пометок, с живым превью в светлой и тёмной теме. */
export function MarksScreen() {
  const markStyle = useStore((s) => s.settings.markStyle ?? DEFAULT_MARK_STYLE);
  const format = useStore((s) => s.settings.ledgerFormat ?? DEFAULT_LEDGER_FORMAT);
  const patchSettings = useStore((s) => s.patchSettings);
  const [scheme, setScheme] = useState<'light' | 'dark'>('light');

  const match = useMemo(sampleMatch, []);
  const state = useMemo(() => computeMatch(match), [match]);

  return (
    <Screen>
      <TopBar title="Вид записки" />
      <SegmentedControl<'light' | 'dark'>
        label="Тема превью"
        value={scheme}
        options={[
          { value: 'light', label: 'Светлая' },
          { value: 'dark', label: 'Тёмная' },
        ]}
        onChange={setScheme}
      />
      <div className="muted small">
        Превью — на примере партии. Переключатель сверху показывает, как это будет в светлой и тёмной теме.
      </div>

      <div className="preview-area" style={tokensStyle(PREVIEW_TOKENS[scheme])}>
        <div className="label" style={{ margin: 0 }}>
          Как писать счёт
        </div>
        {LEDGER_FORMATS.map((opt) => (
          <Option
            key={opt.id}
            title={opt.title}
            description={opt.description}
            selected={opt.id === format}
            onSelect={() => patchSettings({ ledgerFormat: opt.id })}
          >
            <Ledger match={match} state={state} markStyle={markStyle} format={opt.id} highlightLast={false} />
          </Option>
        ))}

        <div className="label" style={{ margin: '8px 0 0' }}>
          Значки — бэйт, лыжа, комбинации, штраф
        </div>
        <div className="muted small">Повторы пишутся числом: 2× терц.</div>
        {MARK_STYLES.map((opt) => {
          const iconStyle = opt.id === 'words' ? null : opt.id;
          return (
            <Option
              key={opt.id}
              title={opt.title}
              description={opt.description}
              selected={opt.id === markStyle}
              onSelect={() => patchSettings({ markStyle: opt.id })}
            >
              {iconStyle && (
                <span className="style-option__legend">
                  {LEGEND.map((k) => (
                    <span key={k}>
                      <span className={`mark--${MARK_TONES[iconStyle][k]}`} style={{ background: 'none', display: 'flex' }}>
                        <MarkIcon kind={k} style={iconStyle} size={20} />
                      </span>
                      {MARK_NAMES[k]}
                    </span>
                  ))}
                </span>
              )}
              <Ledger match={match} state={state} markStyle={opt.id} format={format} highlightLast={false} />
            </Option>
          );
        })}
      </div>
    </Screen>
  );
}

function Option(props: {
  title: string;
  description: string;
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      className="style-option"
      aria-pressed={props.selected}
      onClick={() => {
        haptic.tap();
        props.onSelect();
      }}
    >
      <span className="style-option__head">
        {props.title}
        {props.selected && (
          <span style={{ color: 'var(--dn-accent)', display: 'flex' }}>
            <Icon name="check" size={18} stroke={3} />
          </span>
        )}
      </span>
      <span className="muted small">{props.description}</span>
      {props.children}
    </button>
  );
}
