import { dealers } from '../domain/match';
import { tn } from '../i18n';
import { tr } from '../i18n';
import { useMemo, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { Ledger } from '../components/Ledger';
import {
  LEDGER_FONTS,
  DEALER_STYLES,
  LEDGER_ALIGNS,
  LEDGER_FORMATS,
  loadFont,
  type LedgerAlign,
  resolveLedgerView,
  useFont,
  type LedgerView,
} from '../components/ledgerView';
import { MarkIcon } from '../components/marks/Mark';
import { HIDEABLE_MARKS, MARK_NAMES, MARK_STYLES, MARK_TONES, type HideableMark, type MarkKind } from '../components/marks/icons';
import { ListSection, Row } from '../components/List';
import { Toggle } from '../components/Controls';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { DEFAULT_PRESET } from '../domain/rules';
import { computeMatch, type MatchState } from '../domain/scoring';
import { ScoreHeader } from '../components/ScoreHeader';
import { DEAL_BARS, handOrder, HAND_ORDERS, resolveDealBar, resolveScoreHeader, SCORE_HEADERS, type HandOrder } from '../components/ledgerView';
import { DealStrokes } from '../components/DealStrokes';
import type { HandInput, Match } from '../domain/types';
import { useStore } from '../store';
import { haptic } from '../telegram';
import { PreviewFrame } from '../components/PreviewFrame';

// Настройки → Вид записки: «Формат счета», «Значки», «Шрифт».
// Устройство одинаковое: сверху одно компактное превью (светлая/темная), ниже список вариантов.
// Нажатие на вариант сразу меняет превью и сохраняется.

const LEGEND: MarkKind[] = ['bait', 'ski', 'terz', 'fifty', 'bella', 'penalty', 'win', 'lose'];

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
    teams: { A: { name: tr('Мы'), players: ['', ''] }, B: { name: tr('Вы'), players: ['', ''] } },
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

/** Текущий вид записки из настроек. */
function useLedgerView(): LedgerView {
  const settings = useStore((s) => s.settings);
  return resolveLedgerView(settings);
}

/** Общая часть экранов: переключатель темы превью + липкое превью + список вариантов. */
function PreviewLayout(props: {
  title: string;
  hint: ReactNode;
  view: LedgerView;
  extra?: ReactNode | ((match: Match, state: MatchState) => ReactNode);
  /** Записка в превью: вся (по умолчанию), только последняя сдача крупно или без записки. */
  ledger?: 'all' | 'last' | 'none';
  /** Отдельный блок между превью и списком вариантов (своя карточка). */
  before?: ReactNode;
  /** Дополнительный блок под списком вариантов. */
  after?: ReactNode;
  /** Выделить последнюю записанную сдачу (экран «Порядок сдач»: видно, куда встает новая). */
  highlightNew?: boolean;
  children: ReactNode;
}) {
  const match = useMemo(sampleMatch, []); // язык меняется с перерисовкой всего экрана (key)
  const state = useMemo(() => computeMatch(match), [match]);
  useFont(props.view.font);

  return (
    <Screen>
      <TopBar title={props.title} />
      {/* Тема превью и само превью — общий компонент для всех экранов настроек с примером. */}
      <PreviewFrame className={props.highlightNew ? 'preview-area--new' : ''}>
          {typeof props.extra === 'function' ? props.extra(match, state) : props.extra}
          {props.ledger !== 'none' && (
          <Ledger
            onlyLast={props.ledger === 'last'}
            bigLast={props.ledger === 'last'}
            match={match}
            state={state}
            markStyle={props.view.markStyle}
            hiddenMarks={props.view.hiddenMarks}
            format={props.view.format}
            fontFamily={props.view.font.family}
            newestFirst={props.view.newestFirst}
            align={props.view.align}
            dealers={props.view.dealerStyle !== 'off' ? dealers(match.firstDealer, match.hands, match.rules).perHand : undefined}
            dealerStyle={props.view.dealerStyle}
            dealerNames={dealers(match.firstDealer, match.hands, match.rules).perHand.map((t) => match.teams[t].name)}
            highlightLast={props.highlightNew ?? false}
            next={props.view.nextDealer ? { dealer: dealers(match.firstDealer, match.hands, match.rules).next } : undefined}
          />
          )}
      </PreviewFrame>
      {props.before}
      <div className="muted small">{props.hint}</div>
      <div className="card list">{props.children}</div>
      {props.after}
    </Screen>
  );
}

function OptionRow(props: {
  title: ReactNode;
  description: string;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      className="list-row"
      aria-pressed={props.selected}
      disabled={props.disabled}
      onClick={() => {
        haptic.tap();
        props.onSelect();
      }}
    >
      <span className="list-row__text">
        {tn(props.title)}
        <span className="list-row__hint">{tr(props.description)}</span>
      </span>
      <span className="option-check" aria-hidden="true">
        {props.selected && <Icon name="check" size={20} stroke={3} />}
      </span>
    </button>
  );
}

const paperHint = (view: LedgerView) =>
  `В формате «${LEDGER_FORMATS.find((f) => f.id === view.format)?.title}» значки и шрифт не меняются: пометки словами, шрифт рукописный.`;

/** Настройки → Вид записки → Формат счета. */
export function LedgerFormatScreen() {
  const view = useLedgerView();
  const patchSettings = useStore((s) => s.patchSettings);

  return (
    <PreviewLayout title={tr("Формат счета")} hint={view.paper ? paperHint(view) : tr('Как писать очки в записке.')} view={view}>
      <div className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
        <span className="list-row__text">{tr('Расположение цифр')}</span>
        <SegmentedControl<LedgerAlign>
          label="Расположение цифр"
          value={view.align}
          options={LEDGER_ALIGNS.map((a) => ({ value: a.id, label: a.title }))}
          onChange={(ledgerAlign) => patchSettings({ ledgerAlign })}
        />
      </div>
      {LEDGER_FORMATS.map((opt) => (
        <OptionRow
          key={opt.id}
          title={opt.title}
          description={opt.description}
          selected={opt.id === view.format}
          onSelect={() => patchSettings({ ledgerFormat: opt.id })}
        />
      ))}
    </PreviewLayout>
  );
}

/** Настройки → Вид записки → Значки. В бумажных форматах — только просмотр. */
export function MarkStyleScreen() {
  const view = useLedgerView();
  const patchSettings = useStore((s) => s.patchSettings);
  const iconStyle = view.markStyle === 'words' || view.markStyle === 'none' ? null : view.markStyle;

  const legend = iconStyle && (
    <div className="style-option__legend">
      {LEGEND.map((k) => (
        <span key={k}>
          <span className={`mark--${MARK_TONES[iconStyle][k]}`} style={{ background: 'none', display: 'flex' }}>
            <MarkIcon kind={k} style={iconStyle} size={18} />
          </span>
          {tr(MARK_NAMES[k])}
        </span>
      ))}
    </div>
  );

  // Какие пометки показывать: по одной. В бумажном формате и «Без пометок» выбирать нечего.
  const hidden: readonly HideableMark[] = useStore((s) => s.settings.hiddenMarks) ?? [];
  const hundred = useStore((s) => s.defaultRules.hundred);
  const locked = view.paper || view.markStyle === 'none';
  const kinds = HIDEABLE_MARKS.filter((k) => k !== 'hundred' || hundred || hidden.includes('hundred'));
  const setShown = (kind: HideableMark, shown: boolean) =>
    patchSettings({ hiddenMarks: HIDEABLE_MARKS.filter((k) => (k === kind ? !shown : hidden.includes(k))) });
  const visibility = (
    <div className="marks-visibility">
    <ListSection title={tr('Какие пометки показывать')}>
      {kinds.map((k) => (
        <Row
          key={k}
          label={
            <span className="marks-visibility__label">
              {iconStyle && (
                <span className={`mark--${MARK_TONES[iconStyle][k]} marks-visibility__icon`} aria-hidden="true">
                  <MarkIcon kind={k} style={iconStyle} size={20} />
                </span>
              )}
              <span className="marks-visibility__name">{tr(MARK_NAMES[k])}</span>
            </span>
          }
          right={<Toggle label={MARK_NAMES[k]} on={!locked && !hidden.includes(k)} disabled={locked} onChange={(on) => setShown(k, on)} />}
        />
      ))}
      <div className="list-row muted small">{tr('Бэйт виден всегда: по его номеру считается штраф.')}</div>
    </ListSection>
    </div>
  );

  return (
    <PreviewLayout
      after={visibility}
      title={tr("Значки")}
      hint={view.paper ? paperHint(view) : tr('Как отмечать бэйт, лыжу, комбинации и штрафы. Повторы пишутся числом: 2× терц.')}
      view={view}
      extra={legend}
    >
      {MARK_STYLES.map((opt) => (
        <OptionRow
          key={opt.id}
          title={opt.title}
          description={opt.description}
          selected={!view.paper && opt.id === view.markStyle}
          disabled={view.paper}
          onSelect={() => patchSettings({ markStyle: opt.id })}
        />
      ))}
    </PreviewLayout>
  );
}

/** Настройки → Вид записки → Шрифт. В бумажных форматах — только просмотр. */
export function LedgerFontScreen() {
  const view = useLedgerView();
  const patchSettings = useStore((s) => s.patchSettings);
  // Подгружаем все шрифты сразу, чтобы названия в списке были написаны своим шрифтом.
  useMemo(() => LEDGER_FONTS.forEach(loadFont), []);

  return (
    <PreviewLayout
      title={tr("Шрифт записки")}
      hint={view.paper ? paperHint(view) : tr('Шрифт цифр в записке. Меню и кнопки остаются как в Telegram.')}
      view={view}
    >
      {LEDGER_FONTS.map((f, i) => [
        LEDGER_FONTS[i - 1]?.group !== f.group && (
          <div key={`g-${f.group}`} className={view.paper ? 'list-group list-group--disabled' : 'list-group'}>
            {tr(f.group)}
          </div>
        ),
        <OptionRow
          key={f.id}
          title={<span style={{ fontFamily: f.family, fontSize: 18 }}>{tr(f.title)} · 1 001</span>}
          description={f.description}
          selected={!view.paper && f.id === view.font.id}
          disabled={view.paper}
          onSelect={() => patchSettings({ ledgerFont: f.id })}
        />,
      ])}
    </PreviewLayout>
  );
}

/** Настройки → Вид записки → Счет вверху. В превью — шапка в выбранном виде (крупная — уменьшенной). */
export function ScoreHeaderScreen() {
  const view = useLedgerView();
  const mode = useStore((s) => resolveScoreHeader(s.settings));
  const patchSettings = useStore((s) => s.patchSettings);
  return (
    <PreviewLayout
      title="Счет вверху"
      hint="Карточки пар со счетом над запиской."
      view={view}
      ledger={mode === 'off' ? 'last' : 'none'}
      extra={(match, state) => mode !== 'off' && <ScoreHeader match={match} state={state} big={mode === 'big'} />}
    >
      {SCORE_HEADERS.map((h) => (
        <OptionRow key={h.id} title={h.title} description={h.description} selected={h.id === mode} onSelect={() => patchSettings({ scoreHeader: h.id })} />
      ))}
    </PreviewLayout>
  );
}

/** Настройки → Вид записки → Кто сдавал. */
export function DealerStyleScreen() {
  const view = useLedgerView();
  const patchSettings = useStore((s) => s.patchSettings);
  // В превью показываем выбранный способ; «не показывать» — превью без пометок.
  return (
    <PreviewLayout
      title="Кто сдавал"
      hint="Как отмечать в записке пару, которая сдавала."
      view={view}
      before={
        // Отдельная секция — не путать со способом отметки ниже. В превью строка следующей сдачи видна сразу.
        <ListSection title={tr('Следующая сдача')}>
          <Row
            label="Кто сдает следующим"
            hint="внизу записки — строка следующей сдачи с колодой у пары, которая сдает"
            right={
              <Toggle
                label={tr('Кто сдает следующим')}
                on={view.nextDealer}
                onChange={(on) => {
                  haptic.tap();
                  patchSettings({ showNextDealer: on });
                }}
              />
            }
          />
        </ListSection>
      }
    >
      {DEALER_STYLES.map((d) => (
        <OptionRow
          key={d.id}
          title={d.title}
          description={d.description}
          selected={d.id === view.dealerStyle}
          onSelect={() => patchSettings({ dealerStyle: d.id })}
        />
      ))}
    </PreviewLayout>
  );
}

/** Настройки → Вид записки → Порядок сдач. В превью выделена последняя сдача — видно, куда встает новая. */
export function HandOrderScreen() {
  const view = useLedgerView();
  const patchSettings = useStore((s) => s.patchSettings);
  const order = handOrder(view.newestFirst);
  return (
    <PreviewLayout title={tr('Порядок сдач')} hint={tr('Куда встает новая сдача. Последняя записанная — выделена.')} view={view} highlightNew>
      <div className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
        <SegmentedControl<HandOrder>
          label="Порядок сдач"
          value={order}
          options={HAND_ORDERS.map((o) => ({ value: o.id, label: o.title }))}
          onChange={(id) => {
            haptic.tap();
            patchSettings({ newestFirst: HAND_ORDERS.find((o) => o.id === id)!.newestFirst });
          }}
        />
        <div className="seg-hints">
          {HAND_ORDERS.map((o) => (
            <span key={o.id} className={o.id === order ? 'seg-hints__item seg-hints__item--on' : 'seg-hints__item'}>
              {tr(o.description)}
            </span>
          ))}
        </div>
      </div>
    </PreviewLayout>
  );
}

/** Настройки → Вид записки → Строка сдач. В превью — сама строка: со штрихами сдач или спокойная. */
export function DealBarScreen() {
  const view = useLedgerView();
  const style = useStore((s) => resolveDealBar(s.settings));
  const patchSettings = useStore((s) => s.patchSettings);
  return (
    <PreviewLayout
      title={tr('Строка сдач')}
      hint={tr('Строка над запиской: кто сдает и история сдач.')}
      view={view}
      ledger="none"
      extra={(match, state) => {
        const next = tr(`Сдача ${match.hands.length + 1} · сдают ${match.teams[dealers(match.firstDealer, match.hands, match.rules).next].name}`);
        return style === 'strokes' ? (
          <div className="deal-bar" data-testid="deal-bar-preview">
            <span className="deal-bar__main">
              <MarkIcon kind="dealer" style="line" size={18} />
              <span className="deal-bar__text">
                <span className="deal-bar__title">{next}</span>
              </span>
            </span>
            <span className="deal-bar__toggle">
              <DealStrokes rows={state.rows} withNext />
              <Icon name="expand" size={14} />
            </span>
          </div>
        ) : (
          <div className="row-flex between" data-testid="deal-bar-preview">
            <span className="next-deal">
              <MarkIcon kind="dealer" style="line" size={18} />
              <span>{next}</span>
            </span>
            <span className="ledger-toggle">
              {tr(`Все сдачи · ${match.hands.length}`)}
              <Icon name="expand" size={14} />
            </span>
          </div>
        );
      }}
    >
      {DEAL_BARS.map((d) => (
        <OptionRow key={d.id} title={d.title} description={d.description} selected={d.id === style} onSelect={() => patchSettings({ dealBar: d.id })} />
      ))}
    </PreviewLayout>
  );
}
