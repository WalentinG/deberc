import { shortTeamName } from '../domain/roundRobin';
import { dealers } from '../domain/match';
import { tr } from '../i18n';
import { useMemo, useState, type ReactNode } from 'react';
import { GamePicker } from '../components/GamePicker';
import { LinkButton, PrimaryButton, SoftButton } from '../components/Button';
import { Badge, Chip } from '../components/Chip';
import { Stepper, Toggle } from '../components/Controls';
import { Row } from '../components/List';
import { Icon } from '../components/Icon';
import { Keypad } from '../components/Keypad';
import { resolveLedgerView } from '../components/ledgerView';
import { ComboChip, MarkInk } from '../components/ComboChip';
import { type IconStyle, type MarkKind } from '../components/marks/icons';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import {
  adjustTotalForWord,
  availableCombos,
  canAddCombo,
  cardsAFromTotal,
  countCombo,
  entryRange,
  gameNumberOf,
  gameOptions,
  wordForGame,
  opponentTotal,
  totalFromCardsA,
  wordPoints,
} from '../domain/combos';
import {
  computeMatch,
  pointsNeeded,
  suspectedSki,
  validateHand,
  type MatchState,
  type ScoresheetRow,
} from '../domain/scoring';
import { BaitDots, ProgressBar } from '../components/ScoreHeader';
import {
  BASE_GAME_POINTS,
  other,
  RULE_DEFAULTS,
  type CombinationKind,
  type HandInput,
  type HandOutcome,
  type Match,
  type TeamId,
} from '../domain/types';
import { isEmptyParse, parseVoice } from '../domain/voice';
import { useStore } from '../store';
import { haptic } from '../telegram';
import { track } from '../analytics';
import type { HandInputMethod } from '../analytics/events';

/** Как записываем сдачу: обычно, «Бэйт» без подсчёта или штраф. */
type Mode = 'normal' | 'bait' | 'penalty';

const TEAMS = ['A', 'B'] as const;

/**
 * 05–06 · Ввод сдачи.
 *
 * Порядок: кто играл → «за слово» (комбинации и белла) → очки команды ИТОГОМ (карты + за слово).
 * Второй команде — остаток от номера игры (162 + за слово). Все расчёты — в src/domain.
 */
export function HandScreen({ matchId, handId }: { matchId: string; handId?: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  const showKeypad = useStore((s) => s.settings.showKeypad ?? false);
  /** «За слово — номером игры» (настройка): вместо терцев/полтин/беллы — выбор «Игра 182 / 202 …». */
  const gameInput = useStore((s) => s.settings.wordInput === 'game');
  const voiceInput = useStore((s) => s.settings.voiceInput ?? false);
  const handScore = useStore((s) => s.settings.handScore ?? false);
  // Значки как в записке; «Словами» и «Без пометок» — только слова.
  const markStyle = useStore((s) => resolveLedgerView(s.settings).markStyle);
  const icons: IconStyle | null = markStyle === 'words' || markStyle === 'none' ? null : markStyle;
  const ico = (kind: MarkKind) => (icons ? <MarkInk kind={kind} style={icons} size={15} /> : undefined);
  const addHand = useStore((s) => s.addHand);
  const updateHand = useStore((s) => s.updateHand);
  const removeHand = useStore((s) => s.removeHand);
  const back = useStore((s) => s.back);
  const reset = useStore((s) => s.reset);
  const finishMatch = useStore((s) => s.finishMatch);

  const existing = match?.hands.find((h) => h.id === handId);
  const init = existing?.input;
  const rules = match?.rules;

  // По клабору пара с висяком обязана играть следующую сдачу — подставляем её.
  const hangingOwner = useMemo(
    () => (match && !init ? computeMatch(match).hanging?.team : undefined),
    [match, init],
  );
  // Иначе по умолчанию «Кто играл» — пара, которая сдаёт эту сдачу.
  const dealer = useMemo(
    () => (match && !init ? dealers(match.firstDealer, match.hands, match.rules).next : undefined),
    [match, init],
  );
  const [playing, setPlaying] = useState<TeamId>(init?.playing ?? hangingOwner ?? dealer ?? 'A');
  const [combos, setCombos] = useState<Record<TeamId, CombinationKind[]>>(init?.combos ?? { A: [], B: [] });
  const [bella, setBella] = useState<TeamId | null>(init?.bella ?? null);
  /** «За слово — номером игры»: выбранная игра (162, 182 …). Правка — игра той сдачи. */
  const [game, setGame] = useState(() => (init ? gameNumberOf({ combos: init.combos, bella: init.bella, ski: null }) : BASE_GAME_POINTS));
  const [ski, setSki] = useState<TeamId | null>(init?.ski ?? null);
  const [mode, setMode] = useState<Mode>(() => initialMode(init));
  const [penaltyTeam, setPenaltyTeam] = useState<TeamId>(init?.penalty?.team ?? 'A');
  const [penaltyPoints, setPenaltyPoints] = useState(
    init?.penalty?.points ?? rules?.manualPenalty ?? RULE_DEFAULTS.manualPenalty,
  );
  const [penaltyWithScore, setPenaltyWithScore] = useState(init?.penalty?.withScore ?? false);
  /** Пересдача после штрафа: следующую сдачу сдаёт тот же. Старые сдачи без пометки — по старому правилу. */
  const [penaltyRedeal, setPenaltyRedeal] = useState(
    init?.penalty?.redeal ??
      (init?.penalty
        ? !init.penalty.withScore && (rules?.penaltyRedeal ?? RULE_DEFAULTS.penaltyRedeal) === 'same'
        : false),
  );
  /**
   * Чьи очки вводим (в обычной сдаче). Новая сдача — очки НЕ игравших: записывают обычно меньшее число, играющие чаще
   * набирают больше (остальное посчитается). Правка — как было записано; старая сдача с досрочным закрытием — очки закрывших.
   */
  const [entryTeam, setEntryTeam] = useState<TeamId>(
    // Как при новой сдаче: обычно записывают меньшее — очки соперников играющих (и при правке тоже).
    init ? (init.closing?.team ?? other(init.playing)) : other(hangingOwner ?? dealer ?? 'A'),
  );
  const [digits, setDigits] = useState(() => initialDigits(init));
  /** Очки ещё прежние (правка сдачи): первая цифра с цифрового блока заменяет их, а не дописывается. */
  const [fresh, setFresh] = useState(() => initialDigits(init) !== '');
  const [hint, setHint] = useState('');
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceText, setVoiceText] = useState('');
  /** Сдачу заполнили голосом — для аналитики (способ ввода). */
  const [voiceUsed, setVoiceUsed] = useState(false);

  if (!match || !rules) {
    return (
      <Screen>
        <TopBar title={tr("Сдача")} />
        <div className="muted center">{tr("Партия не найдена")}</div>
      </Screen>
    );
  }

  const { teams } = match;
  const handIndex = existing ? match.hands.indexOf(existing) : match.hands.length;

  // --- Собираем ввод ---
  // Лыжа: при штрафе-пересдаче (сдача не пишется) не бывает; при бэйте — только у получивших бэйт.
  const redealOnly = mode === 'penalty' && !penaltyWithScore;
  const effectiveSki = redealOnly ? null : mode === 'bait' ? (ski === playing ? ski : null) : ski;
  const entered = digits === '' ? null : Number(digits);
  // «За слово — номером игры»: знаем только игру. Слово отдаём играющим, если их итог его вмещает, иначе соперникам;
  // комбинации подбираются сами. У кого сколько за слово — не показываем (неоткуда).
  const gameWord = gameInput
    ? (() => {
        const bonus = game - BASE_GAME_POINTS;
        const playingTotal = entered === null ? null : entryTeam === playing ? entered : game - entered;
        // Лыжа: у пары без взяток слова нет — оно целиком у соперников.
        const owner = effectiveSki
          ? other(effectiveSki)
          : playingTotal === null || playingTotal >= bonus
            ? playing
            : other(playing);
        return wordForGame(game, owner, rules) ?? { combos: { A: [], B: [] }, bella: null };
      })()
    : null;
  const word = { combos: gameWord?.combos ?? combos, bella: gameWord ? gameWord.bella : bella, ski: effectiveSki };
  const gameNumber = gameNumberOf(word);
  const activeSki = word.ski;
  const pointsTeam = entryTeam;
  const needsPoints = (mode === 'normal' || (mode === 'penalty' && penaltyWithScore)) && activeSki === null;
  // Номером игры: у обеих пар от 0 до самой игры (чьё слово — решится по очкам).
  const range = gameInput ? { min: 0, max: game } : entryRange(word, pointsTeam);

  const draft: HandInput = {
    playing,
    cardsA: needsPoints && entered !== null ? cardsAFromTotal(word, entryTeam, entered) : 0,
    combos: word.combos,
    bella: word.bella,
    ski: activeSki,
    forcedBait: mode === 'bait' || undefined,
    // Номером игры: комбинации подобраны — в записке, статистике и ачивках их не считаем.
    wordGame: (gameInput && game > BASE_GAME_POINTS) || undefined,
    penalty:
      mode === 'penalty'
        ? { team: penaltyTeam, points: penaltyPoints, withScore: penaltyWithScore, redeal: penaltyRedeal }
        : null,
  };

  const errors: string[] = [];
  if (needsPoints && entered !== null && entered < range.min) {
    errors.push(`У ${teams[pointsTeam].name} не меньше ${range.min} — столько сказали за слово`);
  }
  const ready = !needsPoints || entered !== null;
  /** Как ввели очки (аналитика): голосом, своей клавиатурой, системной; без очков — бэйт, лыжа, штраф-пересдача. */
  const inputMethod: HandInputMethod = voiceUsed ? 'voice' : !needsPoints ? 'none' : showKeypad ? 'keypad' : 'system';
  if (ready) errors.push(...validateHand(draft, rules));
  const row = ready && errors.length === 0 ? previewRow(match, handIndex, draft, existing?.id) : null;
  // Счёт до этой сдачи (новая — сейчас; правка — до неё): над кнопкой, пока сдача не введена.
  const currentScore = useMemo(() => computeMatch(match), [match]);
  // Каким станет счёт партии с этой сдачей (для блока над «Записать»): итоги, бэйты, «ещё N».
  const nextScore = handScore && row ? previewState(match, draft, existing?.id) : null;
  // Итог сдачи для плашки у имени играющих: сыграли — зелёным, бэйт — красным, висяк — жёлтым.
  const outcome = row ? { team: row.playing, kind: row.result.outcome } : null;
  const players = [...(teams.A.players ?? []), ...(teams.B.players ?? [])];
  const canSave = row !== null && errors.length === 0;

  // --- Действия ---
  const setEntered = (next: string) => {
    const clean = next.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 3);
    if (clean !== '' && Number(clean) > range.max) {
      setHint(gameInput ? tr(`Больше ${range.max} не бывает — игра ${range.max}`) : `Больше ${range.max} не бывает: 162 в картах + ${range.min} за слово`);
      return;
    }
    setHint('');
    setDigits(clean);
  };
  const switchEntry = (t: TeamId) => {
    if (t === entryTeam) return;
    setEntryTeam(t);
    setDigits(entered === null ? '' : String(opponentTotal(word, entered)));
  };
  const choosePlaying = (t: TeamId) => {
    setPlaying(t);
    // Сменили играющих — вводим очки их соперников (обычно меньшее число).
    if (mode === 'normal' || mode === 'penalty') switchEntry(other(t));
    // При бэйте лыжа следует за играющими.
    if (mode === 'bait' && ski !== null) setSki(t);
  };
  const toggleMode = (m: Mode) => {
    const next = mode === m ? 'normal' : m;
    setMode(next);
    setHint('');
  };
  /** Изменили «за слово» — уже введённый итог сдвигаем на разницу (очки в картах те же). */
  const changeWord = (raw: { combos: Record<TeamId, CombinationKind[]>; bella: TeamId | null; ski: TeamId | null }) => {
    // У пары с лыжей (ни одной взятки) беллы быть не может: отметили лыжу — белла этой пары снимается.
    const next = raw.ski !== null && raw.bella === raw.ski ? { ...raw, bella: null } : raw;
    if (entered !== null) {
      // Лыжу здесь не учитываем: пока она отмечена, очки скрыты и не вводятся, а число хранит итог «без лыжи».
      // Иначе, включив и сняв лыжу (или добавив комбинацию при лыже), мы меняли бы очки в картах.
      const before = { combos, bella, ski: null };
      const after = { combos: next.combos, bella: next.bella, ski: null };
      setDigits(String(adjustTotalForWord(before, after, pointsTeam, entered)));
    }
    setCombos(next.combos);
    setBella(next.bella);
    setSki(next.ski);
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
  const cycleSki = () => {
    // При бэйте лыжа может быть только у получивших бэйт: вкл/выкл.
    const next = mode === 'bait' ? (activeSki === null ? playing : null) : ski === null ? 'A' : ski === 'A' ? 'B' : null;
    changeWord({ combos, bella, ski: next });
  };

  /** Голосовой ввод: разбираем фразу и заполняем форму (что поняли — видно по самой форме). */
  const applyVoice = () => {
    const p = parseVoice(voiceText, { A: teams.A.name, B: teams.B.name });
    setVoiceOpen(false);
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
    setPlaying(nextPlaying);
    setMode(nextMode);
    setCombos(nextCombos);
    setBella(nextBella);
    setSki(nextSki);

    const pointsTeam = p.points?.team ?? nextPlaying;
    setEntryTeam(pointsTeam);
    let digitsHint = '';
    if (p.points && nextMode !== 'bait') {
      const r = entryRange({ combos: nextCombos, bella: nextBella, ski: null }, pointsTeam);
      if (p.points.value >= r.min && p.points.value <= r.max) setDigits(String(p.points.value));
      else {
        setDigits('');
        digitsHint = tr(`${p.points.value} не подходит: у ${teams[pointsTeam].name} от ${r.min} до ${r.max}`);
      }
    } else if (!p.points && pointsTeam !== entryTeam) {
      // Сменилась команда, чьи очки вводим, — старое число относилось к другой команде.
      setDigits('');
    }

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
                removeHand(matchId, existing.id);
                back();
              }}
            >
              {tr("Удалить сдачу")}
            </LinkButton>
          )}
          {/* Над кнопкой — счёт партии крупно, как в записке (слева первая пара, справа вторая): пока сдача не введена — какой сейчас, ввели — каким станет. */}
          {handScore && <HandScore match={match} state={nextScore ?? currentScore} next={nextScore !== null} outcome={nextScore ? outcome : null} />}
          <PrimaryButton data-submit disabled={!canSave} onClick={save}>
            {existing ? tr('Сохранить') : tr('Записать')}
          </PrimaryButton>
        </>
      }
    >
      <TopBar
        title={tr(`Сдача ${handIndex + 1}`)}
        left={<LinkButton onClick={back}>{tr("Отмена")}</LinkButton>}
        right={<Badge tone="outline">{tr("Игра ")}{gameNumber}</Badge>}
      />

      {voiceInput && !voiceOpen && (
        <SoftButton
          onClick={() => {
            setVoiceText('');
            setVoiceOpen(true);
          }}
        >
          <span className="row-flex" style={{ gap: 8, justifyContent: 'center' }}>
            <Icon name="mic" size={20} />
            {tr('Сказать сдачу')}
          </span>
        </SoftButton>
      )}
      {voiceInput && voiceOpen && (
        <form
          className="card panel"
          onSubmit={(e) => {
            e.preventDefault();
            applyVoice();
          }}
        >
          <label className="label" htmlFor="voice-text">
            {tr('Скажите сдачу')}
          </label>
          <input
            id="voice-text"
            className="voice-input"
            type="text"
            autoFocus
            enterKeyHint="done"
            autoComplete="off"
            placeholder={tr('мы сто двенадцать терц')}
            value={voiceText}
            onChange={(e) => setVoiceText(e.target.value)}
          />
          <div className="muted small">
            {tr('Нажмите микрофон на клавиатуре телефона и скажите, например: «мы сто двенадцать терц» или «вы пятьдесят шесть бэйт».')}
          </div>
          <div className="row-flex" style={{ justifyContent: 'space-between' }}>
            <LinkButton type="button" onClick={() => setVoiceOpen(false)}>
              {tr('Отмена')}
            </LinkButton>
            <SoftButton type="submit">{tr('Готово')}</SoftButton>
          </div>
        </form>
      )}

      {/* --- Кто играл + за слово: две колонки. Шапка колонки — выбор играющих и «+N за слово». --- */}
      <div className="word-board" role="group" aria-label={tr('Кто играл')}>
        {TEAMS.map((t) => {
          const points = wordPoints(word, t);
          return (
            <div key={t} className="combo-team combo-team--col">
              <button
                className="word-board__team"
                aria-pressed={playing === t}
                aria-label={teams[t].name}
                onClick={() => choosePlaying(t)}
              >
                {/* Тесно: без многоточия — пара из игроков первыми буквами («В·Д»), иначе обрезано по длине. */}
                <span className="combo-team__name">{shortTeamName(teams[t], players)}</span>
                {/* Место под «+N» есть всегда — шапка не прыгает. Номером игры — у кого слово, не знаем: не показываем. */}
                <span className="word-board__plus" aria-hidden="true">
                  {!gameInput && points > 0 ? `+${points}` : ''}
                </span>
              </button>
              {!gameInput && (
              <div className="combo-team__chips">
                {availableCombos(rules).map((k) => (
                  <ComboChip
                    key={k}
                    kind={k}
                    icon={ico(k)}
                    count={countCombo(combos[t], k)}
                    blocked={!canAddCombo(combos, t, k, rules).ok}
                    onAdd={() => addCombo(t, k)}
                    onRemove={() => removeCombo(t, k)}
                  />
                ))}
                <Chip
                  on={bella === t}
                  disabled={activeSki === t}
                  label={activeSki === t ? tr('Белла 20 — у пары с лыжей беллы не бывает') : tr('Белла 20')}
                  icon={ico('bella')}
                  onClick={() => changeWord({ combos, bella: bella === t ? null : t, ski })}
                >
                  {tr("Белла")}
                </Chip>
              </div>
              )}
            </div>
          );
        })}
      </div>

      {gameInput && (
        <GamePicker
          games={gameOptions(rules)}
          game={game}
          onChange={(g) => {
            setGame(g);
            // Введённое больше новой игры — уже не подходит.
            if (entered !== null && entered > g) setDigits('');
          }}
        />
      )}

      {/* --- Особые случаи --- */}
      <div className="row-flex wrap" style={{ gap: 8 }}>
        <Chip dashed danger on={mode === 'bait'} icon={ico('bait')} onClick={() => toggleMode('bait')}>
          {mode === 'bait' ? tr(`Бэйт у ${teams[playing].name}`) : tr('Бэйт')}
        </Chip>
        <Chip
          dashed
          on={activeSki !== null}
          disabled={redealOnly}
          icon={ico('ski')}
          onClick={cycleSki}
        >
          {activeSki === null ? tr('Лыжа') : tr(`Лыжа у ${teams[activeSki].name}`)}
        </Chip>
        <Chip dashed danger on={mode === 'penalty'} icon={ico('penalty')} onClick={() => toggleMode('penalty')}>
          {tr("Штраф")}
        </Chip>
      </div>


      {mode === 'penalty' && (
        <div className="card panel">
          <SegmentedControl<TeamId>
            label={tr("Кому штраф")}
            value={penaltyTeam}
            options={TEAMS.map((t) => ({ value: t, label: tr(`Штраф ${teams[t].name}`) }))}
            onChange={setPenaltyTeam}
          />
          <div className="row-flex" style={{ justifyContent: 'space-between' }}>
            <span>{tr("Сколько")}</span>
            <Stepper
              label={tr("Размер штрафа")}
              value={penaltyPoints}
              format={(n) => `−${n}`}
              step={50}
              min={50}
              max={1000}
              onChange={setPenaltyPoints}
            />
          </div>
          <div className="panel__rows">
            <Row
              label={tr("Записать сдачу")}
              hint={penaltyWithScore ? tr("очки как обычно, плюс штраф") : tr("сдача не пишется — только штраф")}
              right={<Toggle label={tr("Записать сдачу")} on={penaltyWithScore} onChange={setPenaltyWithScore} />}
            />
            <Row
              label={tr("Пересдаёт тот же")}
              hint={penaltyRedeal ? tr("следующую сдачу сдаёт тот же") : tr("нет — сдаёт следующий по кругу")}
              right={<Toggle label={tr("Пересдаёт тот же")} on={penaltyRedeal} onChange={setPenaltyRedeal} />}
            />
          </div>
        </div>
      )}

      {/* --- Очки только для чтения: бэйт, лыжа, штраф со сдачей без ввода --- */}
      {!needsPoints && !(mode === 'penalty' && !penaltyWithScore) && (
        <>
          <div className="row-flex" style={{ alignItems: 'stretch' }}>
            {TEAMS.map((t) => (
              <div key={t} className="card entry-card" aria-label={tr(`${teams[t].name} получат`)}>
                <div className="muted small">{teams[t].name} {tr("· авто")}</div>
                <div className="entry-card__value entry-card__value--auto">{row ? row.result.scored[t] : '—'}</div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* --- Очки --- */}
      {needsPoints && (
        <>
          <div className="row-flex" style={{ alignItems: 'stretch' }}>
            {TEAMS.map((t) => {
              const isEntry = t === pointsTeam;
              // Обе карточки — одинаковые поля ввода (один и тот же элемент остаётся на месте). Нажали на поле
              // второй пары — фокус просто переходит в него, клавиатура не закрывается и экран не прокручивается;
              // ввод переключается на эту пару (её число выделено — новая цифра заменяет).
              return (
                <label key={t} className={isEntry ? 'card card--active entry-card' : 'card entry-card'}>
                  <div className="muted small">
                    {teams[t].name}
                  </div>
                  <input
                    className={isEntry ? 'entry-input' : 'entry-input entry-input--auto'}
                    type="text"
                    inputMode={showKeypad ? 'none' : 'numeric'}
                    pattern="[0-9]*"
                    enterKeyHint="done"
                    data-enter="submit"
                    autoComplete="off"
                    placeholder={isEntry ? `${range.min}–${range.max}` : '—'}
                    aria-label={isEntry ? tr(`Очки команды ${teams[t].name}`) : tr(`Вводить очки команды ${teams[t].name}`)}
                    value={isEntry ? digits : entered === null ? '' : String(opponentTotal(word, entered))}
                    onFocus={() => {
                      if (!isEntry) {
                        switchEntry(t);
                        setFresh(true);
                      }
                    }}
                    onChange={(e) => {
                      if (!isEntry) return;
                      setEntered(e.target.value);
                      setFresh(false);
                    }}
                  />
                </label>
              );
            })}
          </div>
        </>
      )}

      {/* Вся информация — ошибки, предупреждения, «понял» голосом, что запишется — в одном окне результата.
          Пока сдача не введена и сказать нечего, окна нет совсем. */}
      <ResultBox
        match={match}
        row={row}
        errors={errors}
        forcedBait={mode === 'bait'}
        warn={hint ? tr(hint) : ''}
        icons={icons}
      />

      {showKeypad && needsPoints && (
        <Keypad
          onDigit={(d) => {
            setEntered(fresh ? d : digits + d);
            setFresh(false);
          }}
          onClear={() => {
            setEntered('');
            setFresh(false);
          }}
          onBackspace={() => {
            setEntered(fresh ? '' : digits.slice(0, -1));
            setFresh(false);
          }}
        />
      )}
    </Screen>
  );
}

function initialMode(init: HandInput | undefined): Mode {
  if (!init) return 'normal';
  // Наследие: старая сдача с досрочным закрытием открывается как обычная.
  if (init.closing) return 'normal';
  if (init.forcedBait) return 'bait';
  if (init.penalty) return 'penalty';
  return 'normal';
}

function initialDigits(init: HandInput | undefined): string {
  if (!init) return '';
  // Наследие: досрочное закрытие — очки закрывших как есть (карты + за слово); сохранится уже обычной сдачей.
  if (init.closing) return String(init.closing.cards + wordPoints(init, init.closing.team));
  if (init.forcedBait || init.ski !== null || (init.penalty && !init.penalty.withScore)) return '';
  // Правка открывается на соперниках играющих — их итог.
  return String(totalFromCardsA(init, other(init.playing)));
}

/** Партия так, как будто сдача уже записана (итоги, бэйты), — для счёта над «Записать». */
function previewState(match: Match, input: HandInput, existingId?: string): MatchState {
  const hand = { id: existingId ?? 'preview', input, createdAt: 0 };
  const hands = existingId ? match.hands.map((h) => (h.id === existingId ? hand : h)) : [...match.hands, hand];
  return computeMatch({ ...match, hands });
}

/**
 * Счёт над «Записать» — как карточка партии на главной: у каждой пары имя и бэйты, крупный счёт, полоса до цели, «ещё N».
 * Пока сдача не введена — счёт сейчас, ввели — каким станет. Цифры у обеих пар одинаково чёрные.
 */
function HandScore({
  match,
  state,
  next,
  outcome,
}: {
  match: Match;
  state: MatchState;
  next: boolean;
  outcome: { team: TeamId; kind: HandOutcome } | null;
}) {
  const { totals } = state;
  const leader: TeamId | null = state.winner ?? (totals.A === totals.B ? null : totals.A > totals.B ? 'A' : 'B');
  const needed = pointsNeeded(state, match.rules.target);
  const players = [...(match.teams.A.players ?? []), ...(match.teams.B.players ?? [])];
  return (
    <div className={next ? 'card hand-score hand-score--next' : 'card hand-score'} role="status" aria-label={tr('Счёт партии')} data-testid="hand-next-score">
      {(['A', 'B'] as const).map((t) => (
        <div key={t} className={leader !== null && leader !== t ? 'hand-score__team hand-score__team--trail' : 'hand-score__team'}>
          <div className="row-flex between">
            <span className="hand-score__head">
              <span className="hand-score__name">{shortTeamName(match.teams[t], players)}</span>
              {outcome?.team === t && <OutcomeChip kind={outcome.kind} />}
            </span>
            <BaitDots count={state.baits[t]} penaltyFrom={match.rules.baitPenaltyFrom} />
          </div>
          <b className="hand-score__num">{totals[t]}</b>
          <ProgressBar value={totals[t]} target={match.rules.target} lead={leader === null || leader === t} />
          <span className="muted small">{state.winner === t ? tr('победа') : needed ? `${tr('ещё')} ${needed[t]}` : '\u00a0'}</span>
        </div>
      ))}
    </div>
  );
}

/** Маленькая мягкая плашка у имени играющих: «сыграли» зелёным, «бэйт» красным, «висяк» жёлтым. */
const OUTCOME_CHIPS: Partial<Record<HandOutcome, [tone: string, label: string]>> = {
  made: ['made', 'сыграли'],
  bait: ['bait', 'бэйт'],
  hanging: ['hanging', 'висяк'],
  penalty: ['bait', 'штраф'],
};
function OutcomeChip({ kind }: { kind: HandOutcome }) {
  const chip = OUTCOME_CHIPS[kind];
  if (!chip) return null;
  return <span className={`outcome-chip outcome-chip--${chip[0]}`}>{tr(chip[1])}</span>;
}

/** Пересчитывает партию так, как будто сдача уже записана, и возвращает её строку записки. */
function previewRow(match: Match, index: number, input: HandInput, existingId?: string): ScoresheetRow | null {
  const hand = { id: existingId ?? 'preview', input, createdAt: 0 };
  const hands = existingId ? match.hands.map((h) => (h.id === existingId ? hand : h)) : [...match.hands, hand];
  return computeMatch({ ...match, hands }).rows[index] ?? null;
}

/**
 * Окно результата — всегда две короткие строки, высота не меняется (экран не дёргается):
 * 1) что произошло (или предупреждение ввода), 2) что запишется и каким станет счёт.
 */
function ResultBox(props: {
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
  return (
    <div className={`result result--${warn ? 'bait' : tone}`} aria-live="polite">
      <span className={warn ? 'result__title danger' : 'result__title'}>{warn || title}</span>
      <span className="result__line">{line}</span>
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

