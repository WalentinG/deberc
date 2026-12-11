import { useState } from 'react';
import { Badge, Chip } from '../components/Chip';
import { GamePicker } from '../components/GamePicker';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { COMBO_TITLES, gameOptions } from '../domain/combos';
import { BASE_GAME_POINTS, BELLA_POINTS, COMBINATION_POINTS, type CombinationKind } from '../domain/types';
import { tr } from '../i18n';
import { useStore } from '../store';
import { haptic } from '../telegram';

export type WordInput = 'combos' | 'game';
export const WORD_INPUTS: { id: WordInput; title: string; hint: string }[] = [
  { id: 'combos', title: 'Комбинациями', hint: 'Терц, полтину, беллу отмечаете у пары, которая сказала, — у кого сколько за слово, видно в шапке.' },
  { id: 'game', title: 'Номером игры', hint: 'Выбираете сразу игру: 162 · 182 · 202 · 212 · 232, остальные — за «•••». У кого слово, решится по очкам.' },
];

/**
 * Настройки → Вид записки → «За слово»: как вводить «за слово» в сдаче — комбинациями или номером игры.
 * Как с «Оформлением»: вверху выбор, ниже — живой пример того, как это будет при вводе сдачи.
 */
export function WordInputScreen() {
  const mode: WordInput = useStore((s) => (s.settings.wordInput === 'game' ? 'game' : 'combos'));
  const patchSettings = useStore((s) => s.patchSettings);
  const rules = useStore((s) => s.defaultRules);
  return (
    <Screen>
      <TopBar title={tr('За слово')} />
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
      <div className="label">{tr('Так будет при вводе сдачи — попробуйте')}</div>
      <div className="card word-preview" data-testid="word-preview">
        {mode === 'game' ? <GamePreview games={gameOptions(rules)} /> : <CombosPreview />}
      </div>
    </Screen>
  );
}

/** Пример «номером игры»: тот же выбор, что в сдаче, и «Игра N». */
function GamePreview({ games }: { games: number[] }) {
  const [game, setGame] = useState(BASE_GAME_POINTS);
  return (
    <>
      <div className="word-preview__head">
        <span className="word-preview__teams">
          <b>{tr('Мы')}</b>
          <span>{tr('Вы')}</span>
        </span>
        <Badge tone="outline">
          {tr('Игра ')}
          {game}
        </Badge>
      </div>
      <GamePicker games={games} game={game} onChange={setGame} />
    </>
  );
}

/** Пример «комбинациями»: у «Мы» — терц, полтина, белла; «+N» в шапке и «Игра N». */
function CombosPreview() {
  const [combos, setCombos] = useState<CombinationKind[]>([]);
  const [bella, setBella] = useState(false);
  const word = combos.reduce((s, k) => s + COMBINATION_POINTS[k], 0) + (bella ? BELLA_POINTS : 0);
  const count = (k: CombinationKind) => combos.filter((c) => c === k).length;
  return (
    <>
      <div className="word-preview__head">
        <span className="word-preview__teams">
          <b>
            {tr('Мы')} {word > 0 && <span className="word-board__plus">+{word}</span>}
          </b>
          <span>{tr('Вы')}</span>
        </span>
        <Badge tone="outline">
          {tr('Игра ')}
          {BASE_GAME_POINTS + word}
        </Badge>
      </div>
      <div className="row-flex wrap" style={{ gap: 6 }}>
        {(['terz', 'fifty'] as const).map((k) => (
          <Chip key={k} on={count(k) > 0} onClick={() => setCombos(count(k) >= 2 ? combos.filter((c) => c !== k) : [...combos, k])}>
            {tr(COMBO_TITLES[k])}
            {count(k) > 1 && ` ×${count(k)}`}
          </Chip>
        ))}
        <Chip on={bella} onClick={() => setBella(!bella)}>
          {tr('Белла')}
        </Chip>
      </div>
    </>
  );
}
