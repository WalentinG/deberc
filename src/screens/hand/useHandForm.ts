// Состояние и действия формы ввода сдачи. Что из введенного получается — чистые функции в handForm.ts;
// верстка — блоки рядом (HandTop, WordBoard, PenaltyPanel, PointsEntry, ResultBox), собирает их HandScreen.

import { useMemo, useState } from 'react';
import { track } from '../../analytics';
import type { HandInputMethod } from '../../analytics/events';
import { adjustTotalForWord, canAddCombo, entryRange, opponentTotal } from '../../domain/combos';
import { computeMatch, suspectedSki, type ScoresheetRow } from '../../domain/scoring';
import { other, type CombinationKind, type HandInput, type Match, type TeamId } from '../../domain/types';
import { isEmptyParse, parseVoice } from '../../domain/voice';
import { tr } from '../../i18n';
import { setting, useStore } from '../../store';
import { haptic } from '../../telegram';
import {
  deriveHand,
  handErrors,
  initialDigits,
  initialForm,
  previewRow,
  previewState,
  suggestedPlaying,
  TEAMS,
  type HandForm,
  type Mode,
  type Word,
} from './handForm';

export type HandFormApi = ReturnType<typeof useHandForm>;

export function useHandForm(match: Match, handId: string | undefined) {
  const matchId = match.id;
  const { rules, teams } = match;
  const showKeypad = useStore((s) => setting(s.settings, 'showKeypad'));
  /** «За слово — номером игры» (настройка): вместо терцев/полтин/беллы — выбор «Игра 182 / 202 …». */
  const gameInput = useStore((s) => setting(s.settings, 'wordInput') === 'game');
  const addHand = useStore((s) => s.addHand);
  const updateHand = useStore((s) => s.updateHand);
  const back = useStore((s) => s.back);
  const reset = useStore((s) => s.reset);
  const finishMatch = useStore((s) => s.finishMatch);

  const existing = match.hands.find((h) => h.id === handId);
  const init = existing?.input;
  const handIndex = existing ? match.hands.indexOf(existing) : match.hands.length;

  const [form, setForm] = useState<HandForm>(() => initialForm(init, rules, init ? 'A' : suggestedPlaying(match)));
  const patch = (next: Partial<HandForm>) => setForm((f) => ({ ...f, ...next }));
  /** Очки еще прежние (правка сдачи): первая цифра с цифрового блока заменяет их, а не дописывается. */
  const [fresh, setFresh] = useState(() => initialDigits(init) !== '');
  const [hint, setHint] = useState('');
  /** Сдачу заполнили голосом — для аналитики (способ ввода). */
  const [voiceUsed, setVoiceUsed] = useState(false);

  const { playing, combos, bella, ski, mode, entryTeam, digits } = form;
  const derived = deriveHand(form, rules, gameInput);
  const { entered, word, activeSki, needsPoints, range, draft, ready } = derived;

  const errors = handErrors(derived, rules, teams[entryTeam].name);
  /** Как ввели очки (аналитика): голосом, своей клавиатурой, системной; без очков — бэйт, лыжа, штраф-пересдача. */
  const inputMethod: HandInputMethod = voiceUsed ? 'voice' : !needsPoints ? 'none' : showKeypad ? 'keypad' : 'system';
  const row = ready && errors.length === 0 ? previewRow(match, handIndex, draft, existing?.id) : null;
  // Счет до этой сдачи (новая — сейчас; правка — до нее): пока сдача не введена.
  const currentScore = useMemo(() => computeMatch(match), [match]);
  // Каким станет счет партии с этой сдачей: итоги, бэйты, «еще N».
  const nextScore = row ? previewState(match, draft, existing?.id) : null;
  // Счет вверху: пока сдача не введена — сейчас (при правке — до нее не пересчитываем: показываем как есть), ввели — каким станет.
  const shownScore = nextScore ?? currentScore;
  // Счет без этой сдачи — от него на полосе прогресса видно, что она дает: прибавка зеленым, потеря красным.
  const baseScore = useMemo(
    () => (existing ? computeMatch({ ...match, hands: match.hands.filter((h) => h.id !== existing.id) }) : currentScore),
    [match, existing, currentScore],
  );
  const canSave = row !== null && errors.length === 0;

  // --- Действия ---
  const setEntered = (next: string) => {
    const clean = next.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 3);
    if (clean !== '' && Number(clean) > range.max) {
      setHint(gameInput ? tr(`Больше ${range.max} не бывает — игра ${range.max}`) : `Больше ${range.max} не бывает: 162 в картах + ${range.min} за слово`);
      return;
    }
    setHint('');
    patch({ digits: clean });
  };
  const switchEntry = (t: TeamId) => {
    if (t === entryTeam) return;
    patch({ entryTeam: t, digits: entered === null ? '' : String(opponentTotal(word, entered)) });
  };
  const choosePlaying = (t: TeamId) => {
    patch({ playing: t });
    // Сменили играющих — вводим очки их соперников (обычно меньшее число).
    if (mode === 'normal' || mode === 'penalty') switchEntry(other(t));
    // При бэйте лыжа следует за играющими.
    if (mode === 'bait' && ski !== null) patch({ ski: t });
  };
  const toggleMode = (m: Mode) => {
    patch({ mode: mode === m ? 'normal' : m });
    setHint('');
  };
  /** «Штраф»: первое нажатие — игравшим, второе — их соперникам, третье — снять. */
  const cyclePenalty = () => {
    if (mode !== 'penalty') patch({ mode: 'penalty', penaltyTeam: playing });
    else if (form.penaltyTeam === playing) patch({ penaltyTeam: other(playing) });
    else patch({ mode: 'normal' });
    setHint('');
  };
  /** Изменили «за слово» — уже введенный итог сдвигаем на разницу (очки в картах те же). */
  const changeWord = (raw: Word) => {
    // У пары с лыжей (ни одной взятки) беллы быть не может: отметили лыжу — белла этой пары снимается.
    const next = raw.ski !== null && raw.bella === raw.ski ? { ...raw, bella: null } : raw;
    const moved: Partial<HandForm> = {};
    if (entered !== null) {
      // Лыжу здесь не учитываем: пока она отмечена, очки скрыты и не вводятся, а число хранит итог «без лыжи».
      // Иначе, включив и сняв лыжу (или добавив комбинацию при лыже), мы меняли бы очки в картах.
      const before = { combos, bella, ski: null };
      const after = { combos: next.combos, bella: next.bella, ski: null };
      moved.digits = String(adjustTotalForWord(before, after, entryTeam, entered));
    }
    patch({ ...moved, combos: next.combos, bella: next.bella, ski: next.ski });
  };
  const addCombo = (t: TeamId, k: CombinationKind) => {
    const check = canAddCombo(combos, t, k, rules);
    if (!check.ok) {
      setHint(check.reason);
      haptic.warning();
      return;
    }
    setHint('');
    haptic.tap();
    changeWord({ combos: { ...combos, [t]: [...combos[t], k] }, bella, ski });
  };
  const removeCombo = (t: TeamId, k: CombinationKind) => {
    setHint('');
    const i = combos[t].lastIndexOf(k);
    if (i < 0) return;
    changeWord({ combos: { ...combos, [t]: combos[t].filter((_, j) => j !== i) }, bella, ski });
  };
  const toggleBella = (t: TeamId) => changeWord({ combos, bella: bella === t ? null : t, ski });
  const cycleSki = () => {
    // При бэйте лыжа может быть только у получивших бэйт: вкл/выкл.
    const next = mode === 'bait' ? (activeSki === null ? playing : null) : ski === null ? 'A' : ski === 'A' ? 'B' : null;
    changeWord({ combos, bella, ski: next });
  };
  /** «За слово — номером игры»: выбрали игру. */
  const chooseGame = (g: number) => {
    // Введенное больше новой игры — уже не подходит.
    patch(entered !== null && entered > g ? { game: g, digits: '' } : { game: g });
  };

  // Ввод очков: поле (системная клавиатура) и своя клавиатура.
  const typeDigits = (value: string) => {
    setEntered(value);
    setFresh(false);
  };
  const focusOther = (t: TeamId) => {
    switchEntry(t);
    setFresh(true);
  };
  const keypad = {
    onDigit: (d: string) => typeDigits(fresh ? d : digits + d),
    onClear: () => typeDigits(''),
    onBackspace: () => typeDigits(fresh ? '' : digits.slice(0, -1)),
  };

  /** Голосовой ввод: разбираем фразу и заполняем форму (что поняли — видно по самой форме). */
  const applyVoice = (voiceText: string) => {
    const p = parseVoice(voiceText, { A: teams.A.name, B: teams.B.name });
    if (isEmptyParse(p)) {
      track('voice_input_used', { result: 'empty' });
      setHint(tr('Не разобрал фразу. Скажите, например: «мы сто двенадцать терц»'));
      haptic.warning();
      return;
    }
    const nextPlaying = p.playing ?? playing;
    const nextMode: Mode = p.bait ? 'bait' : 'normal';
    const touchedWord = p.combos.A.length + p.combos.B.length > 0 || p.bella !== null || p.ski !== null;
    // Комбинации добавляем по одной, с теми же проверками, что и кнопки.
    let nextCombos = touchedWord ? { A: [] as CombinationKind[], B: [] as CombinationKind[] } : combos;
    const rejected: string[] = [];
    if (touchedWord) {
      for (const t of TEAMS) {
        for (const k of p.combos[t]) {
          const check = canAddCombo(nextCombos, t, k, rules);
          if (check.ok) nextCombos = { ...nextCombos, [t]: [...nextCombos[t], k] };
          else rejected.push(check.reason);
        }
      }
    }
    const nextSki = touchedWord ? (nextMode === 'bait' ? (p.ski === nextPlaying ? p.ski : null) : p.ski) : ski;
    const saidBella = touchedWord ? p.bella : bella;
    // У пары с лыжей беллы не бывает.
    const nextBella = nextSki !== null && saidBella === nextSki ? null : saidBella;
    const pointsTeam = p.points?.team ?? nextPlaying;
    const filled: Partial<HandForm> = { playing: nextPlaying, mode: nextMode, combos: nextCombos, bella: nextBella, ski: nextSki, entryTeam: pointsTeam };

    let digitsHint = '';
    if (p.points && nextMode !== 'bait') {
      const r = entryRange({ combos: nextCombos, bella: nextBella, ski: null }, pointsTeam);
      if (p.points.value >= r.min && p.points.value <= r.max) filled.digits = String(p.points.value);
      else {
        filled.digits = '';
        digitsHint = tr(`${p.points.value} не подходит: у ${teams[pointsTeam].name} от ${r.min} до ${r.max}`);
      }
    } else if (!p.points && pointsTeam !== entryTeam) {
      // Сменилась команда, чьи очки вводим, — старое число относилось к другой команде.
      filled.digits = '';
    }
    patch(filled);

    const problems = [digitsHint, ...rejected, p.unknown.length ? tr(`не понял: ${p.unknown.join(' ')}`) : ''].filter(Boolean);
    setVoiceUsed(true);
    track('voice_input_used', { result: problems.length ? 'partial' : 'ok' });
    setHint(problems.join('. '));
    if (problems.length) haptic.warning();
    else haptic.tap();
  };

  const commit = (input: HandInput, r: ScoresheetRow, method: HandInputMethod = inputMethod) => {
    if (existing) updateHand(matchId, existing.id, input);
    else addHand(matchId, input);
    // Сдача принесла победу — партия заканчивается сама, открываем итоги.
    const hands = existing
      ? match.hands.map((h) => (h.id === existing.id ? { ...h, input } : h))
      : [...match.hands, { id: 'new', input, createdAt: 0 }];
    const won = computeMatch({ ...match, hands }).winner !== null;
    if (existing) track('hand_edited', { mode, outcome: r.result.outcome, hand_no: handIndex + 1, won_match: won });
    else
      track('hand_recorded', {
        mode,
        outcome: r.result.outcome,
        ski: input.ski !== null,
        combos: input.combos.A.length + input.combos.B.length,
        bella: input.bella !== null,
        input: method,
        hand_no: handIndex + 1,
        penalty_with_score: Boolean(input.penalty?.withScore),
        won_match: won,
      });
    if (won) {
      finishMatch(matchId);
      haptic.success();
      reset({ name: 'end', matchId });
      return;
    }
    if (r.result.outcome === 'bait' || r.result.outcome === 'penalty') haptic.warning();
    else haptic.success();
    back();
  };

  const save = () => {
    if (!canSave || !row) return;
    // Все очки в картах у одной команды, а лыжа не отмечена — уточняем (только для новой сдачи).
    const skiTeam = existing ? null : suspectedSki(draft);
    if (skiTeam) {
      const withSki: HandInput = { ...draft, ski: skiTeam, cardsA: 0 };
      const skiRow = previewRow(match, handIndex, withSki);
      if (skiRow) {
        useStore.getState().ask({
          title: tr(`Лыжа у «${teams[skiTeam].name}»?`),
          text: tr('У них 0 в картах — все взятки у соперников.'),
          okLabel: tr('Да, лыжа'),
          onOk: () => {
            track('ski_prompt_answered', { answer: 'yes' });
            commit(withSki, skiRow, 'ski_prompt');
          },
          cancelLabel: tr('Нет, записать так'),
          onCancel: () => {
            track('ski_prompt_answered', { answer: 'no' });
            commit(draft, row);
          },
        });
        return;
      }
    }
    commit(draft, row);
  };

  return {
    form,
    patch,
    ...derived,
    existing,
    handIndex,
    showKeypad,
    gameInput,
    errors,
    hint,
    row,
    nextScore,
    shownScore,
    baseScore,
    canSave,
    choosePlaying,
    toggleMode,
    addCombo,
    removeCombo,
    toggleBella,
    cycleSki,
    cyclePenalty,
    chooseGame,
    typeDigits,
    focusOther,
    keypad,
    applyVoice,
    save,
  };
}
