import { LinkButton, PrimaryButton } from '../components/Button';
import { Icon } from '../components/Icon';
import { ViewSheet } from '../components/ViewSheet';
import { GamePicker } from '../components/GamePicker';
import { resolveLedgerView } from '../components/ledgerView';
import type { IconStyle } from '../components/marks/icons';
import { Screen, TopBar } from '../components/Screen';
import { gameOptions } from '../domain/combos';
import type { Match } from '../domain/types';
import { FEATURES } from '../features';
import { tr } from '../i18n';
import { setting, useStore } from '../store';
import { track } from '../analytics';
import { HandTop } from './hand/HandTop';
import { PenaltyPanel } from './hand/PenaltyPanel';
import { PointsEntry } from './hand/PointsEntry';
import { ResultBox } from './hand/ResultBox';
import { SpecialChips } from './hand/SpecialChips';
import { useHandForm } from './hand/useHandForm';
import { useState } from 'react';
import { VoiceInput } from './hand/VoiceInput';
import { WordBoard } from './hand/WordBoard';

/**
 * 05–06 · Ввод сдачи.
 *
 * Порядок: кто играл → «за слово» (комбинации и белла) → очки команды ИТОГОМ (карты + за слово).
 * Второй команде — остаток от номера игры (162 + за слово). Все расчеты — в src/domain.
 *
 * Экран только собирает блоки из screens/hand/: состояние и действия формы — useHandForm, что из введенного
 * получается (черновик сдачи, ошибки, превью) — чистые функции handForm.ts.
 */
export function HandScreen({ matchId, handId }: { matchId: string; handId?: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  if (!match) {
    return (
      <Screen>
        <TopBar title={tr('Сдача')} />
        <div className="muted center">{tr('Партия не найдена')}</div>
      </Screen>
    );
  }
  return <HandEntry match={match} handId={handId} />;
}

/** Варианты для шторки «Вид ввода». */
const WORD_INPUTS = [
  { id: 'combos', title: 'Комбинациями' },
  { id: 'game', title: 'Номером игры' },
];

function HandEntry({ match, handId }: { match: Match; handId?: string }) {
  // Голосовой ввод пока выключен целиком (FEATURES) — настройка не действует.
  const voiceInput = useStore((s) => setting(s.settings, 'voiceInput')) && FEATURES.voiceInput;
  // Значки как в записке; «Словами» и «Без пометок» — только слова.
  const markStyle = useStore((s) => resolveLedgerView(s.settings).markStyle);
  const icons: IconStyle | null = markStyle === 'words' || markStyle === 'none' ? null : markStyle;
  const removeHand = useStore((s) => s.removeHand);
  const back = useStore((s) => s.back);
  const go = useStore((s) => s.go);
  const patchSettings = useStore((s) => s.patchSettings);
  const [viewOpen, setViewOpen] = useState(false);

  const f = useHandForm(match, handId);
  const { existing, handIndex, gameInput, gameNumber } = f;
  const { mode, game } = f.form;

  const saveLabel = existing ? tr('Сохранить') : tr('Записать');

  return (
    <Screen
      footer={
        <>
          {existing && (
            <LinkButton
              small
              tone="danger"
              style={{ alignSelf: 'center' }}
              onClick={() => {
                track('hand_deleted', { hand_no: handIndex + 1 });
                if (match.finishedAt !== null) track('match_reopened', { via: 'delete_hand' });
                removeHand(match.id, existing.id);
                back();
              }}
            >
              {tr('Удалить сдачу')}
            </LinkButton>
          )}
          <PrimaryButton data-submit disabled={!f.canSave} onClick={f.save}>
            {saveLabel}
          </PrimaryButton>
        </>
      }
    >
      <TopBar
        title={tr(`Сдача ${handIndex + 1}`)}
        left={<LinkButton onClick={back}>{tr('Отмена')}</LinkButton>}
        // Номер игры — подзаголовком. Справа вверху — «Вид ввода».
        subtitle={tr(`Игра ${gameNumber}`)}
        right={
          <button type="button" className="icon-btn hand-view-btn" aria-label={tr('Вид ввода')} onClick={() => setViewOpen(true)}>
            <Icon name="view" size={22} />
          </button>
        }
      />
      {viewOpen && (
        <ViewSheet
          title="Вид ввода"
          onClose={() => setViewOpen(false)}
          more={{ label: 'Все настройки вида', onClick: () => go({ name: 'viewSettings' }) }}
          groups={[
            { label: '«За слово»', options: WORD_INPUTS, value: gameInput ? 'game' : 'combos', onPick: (id) => patchSettings({ wordInput: id as 'combos' | 'game' }) },
          ]}
        />
      )}

      {voiceInput && <VoiceInput onApply={f.applyVoice} />}
      <HandTop match={match} f={f} icons={icons} />
      {gameInput ? <GamePicker games={gameOptions(match.rules)} game={game} onChange={f.chooseGame} /> : <WordBoard match={match} f={f} icons={icons} />}
      <SpecialChips match={match} f={f} icons={icons} />
      {mode === 'penalty' && <PenaltyPanel f={f} />}
      <PointsEntry match={match} f={f} />

      {/* Вся информация — ошибки, предупреждения, «понял» голосом, что запишется — в одном окне результата (под клавиатурой).
          Пока сдача не введена и сказать нечего, окна нет совсем. */}
      <ResultBox match={match} row={f.row} errors={f.errors} forcedBait={mode === 'bait'} warn={f.hint ? tr(f.hint) : ''} icons={icons} />
    </Screen>
  );
}
