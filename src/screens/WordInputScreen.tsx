import { useState } from 'react';
import { Chip } from '../components/Chip';
import { ComboChip, MarkInk } from '../components/ComboChip';
import { resolveLedgerView } from '../components/ledgerView';
import type { IconStyle, MarkKind } from '../components/marks/icons';
import { GamePicker } from '../components/GamePicker';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { availableCombos, canAddCombo, countCombo, gameOptions, wordPoints } from '../domain/combos';
import { BASE_GAME_POINTS, type CombinationKind, type TeamId } from '../domain/types';

import { Toggle } from '../components/Controls';
import { HandScore } from '../components/HandScore';
import { PreviewFrame } from '../components/PreviewFrame';
import { computeMatch } from '../domain/scoring';
import type { Match, Rules } from '../domain/types';
import { tr } from '../i18n';

const TEAMS = ['A', 'B'] as const;

/** Партия для примера счёта над «Записать»: «Мы» только что сыграли. */
function demoMatch(rules: Rules): Match {
  return {
    id: 'preview',
    teams: { A: { name: tr('Мы'), players: ['', ''] }, B: { name: tr('Вы'), players: ['', ''] } },
    rules,
    hands: [],
    firstDealer: 'A',
    start: { A: Math.round(rules.target * 0.42), B: Math.round(rules.target * 0.3) },
    createdAt: 0,
    finishedAt: null,
  } as Match;
}
import { useStore } from '../store';
import { haptic } from '../telegram';

export type WordInput = 'combos' | 'game';
export const WORD_INPUTS: { id: WordInput; title: string; hint: string }[] = [
  { id: 'combos', title: 'Комбинациями', hint: 'Терц, полтину, беллу отмечаете у пары, которая сказала, — у кого сколько за слово, видно в шапке.' },
  { id: 'game', title: 'Номером игры', hint: 'Выбираете сразу игру: 162 · 182 · 202 · 212 · 232, остальные — за «•••». У кого слово, решится по очкам.' },
];

/**
 * Настройки → «Ввод сдачи»: всё, что настраивает экран ввода сдачи, в одном месте —
 * как вводить «за слово» (комбинациями или номером игры) и «Счёт над «Записать»».
 * Как с «Оформлением»: вверху выбор, ниже — живой пример экрана сдачи.
 */
export function WordInputScreen() {
  const mode: WordInput = useStore((s) => (s.settings.wordInput === 'game' ? 'game' : 'combos'));
  const handScore = useStore((s) => s.settings.handScore ?? false);
  const rules = useStore((s) => s.defaultRules);
  const patchSettings = useStore((s) => s.patchSettings);
  return (
    <Screen>
      <TopBar title={tr('Ввод сдачи')} />
      {/* Как на всех экранах настроек: вверху «Светлая | Тёмная» и превью, ниже — сами настройки. */}
      <PreviewFrame className="word-preview" testId="word-preview" sticky={false}>
        <WordPreview key={mode} mode={mode} />
        {handScore && <HandScore match={demoMatch(rules)} state={computeMatch(demoMatch(rules))} next outcome={null} />}
        <span className="btn word-preview__save" aria-hidden="true">
          {tr('Записать')}
        </span>
      </PreviewFrame>
      <div className="label">{tr('За слово')}</div>
      <SegmentedControl<WordInput>
        label={tr('Как вводить за слово')}
        value={mode}
        options={WORD_INPUTS.map((w) => ({ value: w.id, label: tr(w.title) }))}
        onChange={(v) => {
          haptic.tap();
          patchSettings({ wordInput: v });
        }}
      />
      <div className="muted small" style={{ lineHeight: 1.4 }}>
        {tr(WORD_INPUTS.find((w) => w.id === mode)!.hint)}
      </div>
      <div className="card form-list">
        <div className="form-row">
          <span className="form-row__text">
            <span>{tr('Счёт над «Записать»')}</span>
            <span className="form-row__sub">{tr('счёт партии карточкой: сейчас и каким станет после сдачи')}</span>
          </span>
          <Toggle label={tr('Счёт над «Записать»')} on={handScore} onChange={(on) => patchSettings({ handScore: on })} />
        </div>
      </div>
    </Screen>
  );
}

/**
 * Пример — та же «доска», что в сдаче: две колонки, в шапке выбор играющих (подчёркнут) и «+N»,
 * под ней у каждой пары терц / полтина / белла со значками. Номером игры — шапка без чипов и выбор игры.
 */
function WordPreview({ mode }: { mode: WordInput }) {
  const rules = useStore((s) => s.defaultRules);
  const markStyle = useStore((s) => resolveLedgerView(s.settings).markStyle);
  const icons: IconStyle | null = markStyle === 'words' || markStyle === 'none' ? null : markStyle;
  const ico = (kind: MarkKind) => (icons ? <MarkInk kind={kind} style={icons} size={15} /> : undefined);
  const [playing, setPlaying] = useState<TeamId>('A');
  const [combos, setCombos] = useState<Record<TeamId, CombinationKind[]>>({ A: [], B: [] });
  const [bella, setBella] = useState<TeamId | null>(null);
  const [game, setGame] = useState(BASE_GAME_POINTS);
  const names: Record<TeamId, string> = { A: tr('Мы'), B: tr('Вы') };
  const word = { combos, bella, ski: null };
  const total = BASE_GAME_POINTS + wordPoints(word, 'A') + wordPoints(word, 'B');
  return (
    <>
      <div className="word-board" role="group" aria-label={tr('Кто играл')}>
        {TEAMS.map((t) => {
          const points = wordPoints(word, t);
          return (
            <div key={t} className="combo-team combo-team--col">
              <button
                className="word-board__team"
                aria-pressed={playing === t}
                aria-label={names[t]}
                onClick={() => {
                  haptic.tap();
                  setPlaying(t);
                }}
              >
                <span className="combo-team__name">{names[t]}</span>
                <span className="word-board__plus" aria-hidden="true">
                  {mode === 'combos' && points > 0 ? `+${points}` : ''}
                </span>
              </button>
              {mode === 'combos' && (
                <div className="combo-team__chips">
                  {availableCombos(rules).map((k) => (
                    <ComboChip
                      key={k}
                      kind={k}
                      icon={ico(k)}
                      count={countCombo(combos[t], k)}
                      blocked={!canAddCombo(combos, t, k, rules).ok}
                      onAdd={() => {
                        if (!canAddCombo(combos, t, k, rules).ok) return haptic.warning();
                        haptic.tap();
                        setCombos({ ...combos, [t]: [...combos[t], k] });
                      }}
                      onRemove={() => {
                        const i = combos[t].lastIndexOf(k);
                        if (i >= 0) setCombos({ ...combos, [t]: combos[t].filter((_, j) => j !== i) });
                      }}
                    />
                  ))}
                  <Chip on={bella === t} label={tr('Белла 20')} icon={ico('bella')} onClick={() => setBella(bella === t ? null : t)}>
                    {tr('Белла')}
                  </Chip>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {mode === 'game' && <GamePicker games={gameOptions(rules)} game={game} onChange={setGame} />}
      <div className="muted small">
        {tr('Игра ')}
        {mode === 'game' ? game : total}
      </div>
    </>
  );
}
