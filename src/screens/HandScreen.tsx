import { LinkButton, PrimaryButton } from '../components/Button';
import { Badge } from '../components/Chip';
import { GamePicker } from '../components/GamePicker';
import { resolveLedgerView } from '../components/ledgerView';
import type { IconStyle } from '../components/marks/icons';
import { Screen, TopBar } from '../components/Screen';
import { gameOptions } from '../domain/combos';
import type { Match } from '../domain/types';
import { tr } from '../i18n';
import { setting, useStore } from '../store';
import { track } from '../analytics';
import { HandTop } from './hand/HandTop';
import { PenaltyPanel } from './hand/PenaltyPanel';
import { PointsEntry } from './hand/PointsEntry';
import { ResultBox } from './hand/ResultBox';
import { SpecialChips } from './hand/SpecialChips';
import { useHandForm } from './hand/useHandForm';
import { VoiceInput } from './hand/VoiceInput';
import { WordBoard } from './hand/WordBoard';

/**
 * 05–06 · Ввод сдачи.
 *
 * Порядок: кто играл → «за слово» (комбинации и белла) → очки команды ИТОГОМ (карты + за слово).
 * Второй команде — остаток от номера игры (162 + за слово). Все расчёты — в src/domain.
 *
 * Экран только собирает блоки из screens/hand/: состояние и действия формы — useHandForm, что из введённого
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

function HandEntry({ match, handId }: { match: Match; handId?: string }) {
  const voiceInput = useStore((s) => setting(s.settings, 'voiceInput'));
  // Значки как в записке; «Словами» и «Без пометок» — только слова.
  const markStyle = useStore((s) => resolveLedgerView(s.settings).markStyle);
  const icons: IconStyle | null = markStyle === 'words' || markStyle === 'none' ? null : markStyle;
  const removeHand = useStore((s) => s.removeHand);
  const back = useStore((s) => s.back);

  const f = useHandForm(match, handId);
  const { existing, handIndex, showKeypad, gameInput, gameNumber } = f;
  const { mode, game } = f.form;

  const saveLabel = existing ? tr('Сохранить') : tr('Записать');
  const saveButton = showKeypad ? (
    <PrimaryButton data-submit disabled={!f.canSave} onClick={f.save}>
      {saveLabel}
    </PrimaryButton>
  ) : (
    <button type="button" className="btn hand-save" data-submit disabled={!f.canSave} onClick={f.save}>
      {saveLabel}
    </button>
  );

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
          {/* Со своей клавиатурой «Записать» — внизу, под клавиатурой (как раньше); без неё — справа вверху. */}
          {showKeypad && saveButton}
        </>
      }
    >
      <TopBar
        title={tr(`Сдача ${handIndex + 1}`)}
        left={<LinkButton onClick={back}>{tr('Отмена')}</LinkButton>}
        // Системная клавиатура закрывает низ — «Записать» справа вверху, номер игры подзаголовком.
        // Своя клавиатура — «Записать» внизу, а справа вверху номер игры.
        subtitle={showKeypad ? undefined : tr(`Игра ${gameNumber}`)}
        right={
          showKeypad ? (
            <Badge tone="outline">
              {tr('Игра ')}
              {gameNumber}
            </Badge>
          ) : (
            saveButton
          )
        }
      />

      {voiceInput && <VoiceInput onApply={f.applyVoice} />}
      <HandTop match={match} f={f} />
      {gameInput ? <GamePicker games={gameOptions(match.rules)} game={game} onChange={f.chooseGame} /> : <WordBoard match={match} f={f} icons={icons} />}
      <SpecialChips match={match} f={f} icons={icons} />
      {mode === 'penalty' && <PenaltyPanel match={match} f={f} />}
      <PointsEntry match={match} f={f} />

      {/* Вся информация — ошибки, предупреждения, «понял» голосом, что запишется — в одном окне результата (со своей клавиатурой — под ней).
          Пока сдача не введена и сказать нечего, окна нет совсем. */}
      <ResultBox match={match} row={f.row} errors={f.errors} forcedBait={mode === 'bait'} warn={f.hint ? tr(f.hint) : ''} icons={icons} />
    </Screen>
  );
}
