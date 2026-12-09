import { dealers } from '../domain/match';
import { tr } from '../i18n';
import { useMemo, useState } from 'react';
import { LinkButton, PrimaryButton, SoftButton } from '../components/Button';
import { Badge, Chip } from '../components/Chip';
import { Stepper } from '../components/Controls';
import { Icon } from '../components/Icon';
import { Keypad } from '../components/Keypad';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import {
  adjustTotalForWord,
  availableCombos,
  canAddCombo,
  cardsAFromTotal,
  COMBO_TITLES,
  countCombo,
  entryRange,
  gameNumberOf,
  opponentTotal,
  totalFromCardsA,
  wordPoints,
} from '../domain/combos';
import {
  closingShortfall,
  computeMatch,
  decideWinner,
  pointsNeeded,
  suspectedSki,
  validateHand,
  type ScoresheetRow,
} from '../domain/scoring';
import {
  COMBINATION_POINTS,
  other,
  RULE_DEFAULTS,
  type CombinationKind,
  type HandInput,
  type Match,
  type TeamId,
} from '../domain/types';
import { isEmptyParse, parseVoice } from '../domain/voice';
import { useStore } from '../store';
import { haptic } from '../telegram';

/** Как записываем сдачу: обычно, «Бэйт» без подсчёта, «Партия!» или штраф. */
type Mode = 'normal' | 'bait' | 'closing' | 'penalty';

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
  const voiceInput = useStore((s) => s.settings.voiceInput ?? false);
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
  const [ski, setSki] = useState<TeamId | null>(init?.ski ?? null);
  const [mode, setMode] = useState<Mode>(() => initialMode(init));
  const [closingTeam, setClosingTeam] = useState<TeamId>(init?.closing?.team ?? init?.playing ?? 'A');
  const [penaltyTeam, setPenaltyTeam] = useState<TeamId>(init?.penalty?.team ?? 'A');
  const [penaltyPoints, setPenaltyPoints] = useState(
    init?.penalty?.points ?? rules?.manualPenalty ?? RULE_DEFAULTS.manualPenalty,
  );
  const [penaltyWithScore, setPenaltyWithScore] = useState(init?.penalty?.withScore ?? false);
  /** Чьи очки вводим (в обычной сдаче). */
  const [entryTeam, setEntryTeam] = useState<TeamId>(init?.playing ?? hangingOwner ?? dealer ?? 'A');
  const [digits, setDigits] = useState(() => initialDigits(init));
  /** Очки ещё прежние (правка сдачи): первая цифра с цифрового блока заменяет их, а не дописывается. */
  const [fresh, setFresh] = useState(() => initialDigits(init) !== '');
  const [hint, setHint] = useState('');
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceText, setVoiceText] = useState('');
  const [voiceHeard, setVoiceHeard] = useState('');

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
  const allowClosing = rules.allowClosing ?? RULE_DEFAULTS.allowClosing;
  const allowWithScore = rules.penaltyWithScore ?? RULE_DEFAULTS.penaltyWithScore;

  // --- Собираем ввод ---
  // Лыжа: в «Партия!» и при штрафе-пересдаче (сдача не пишется) не бывает; при бэйте — только у получивших бэйт.
  const redealOnly = mode === 'penalty' && !penaltyWithScore;
  const effectiveSki = mode === 'closing' || redealOnly ? null : mode === 'bait' ? (ski === playing ? ski : null) : ski;
  const word = { combos, bella, ski: effectiveSki };
  const gameNumber = gameNumberOf(word);
  const activeSki = word.ski;
  const pointsTeam = mode === 'closing' ? closingTeam : entryTeam;
  const needsPoints =
    mode === 'closing' || ((mode === 'normal' || (mode === 'penalty' && penaltyWithScore)) && activeSki === null);
  const range = entryRange(word, pointsTeam);
  const entered = digits === '' ? null : Number(digits);

  const draft: HandInput = {
    playing,
    cardsA: mode !== 'closing' && needsPoints && entered !== null ? cardsAFromTotal(word, entryTeam, entered) : 0,
    combos,
    bella,
    ski: activeSki,
    forcedBait: mode === 'bait' || undefined,
    closing:
      mode === 'closing' && entered !== null
        ? { team: closingTeam, cards: entered - wordPoints(word, closingTeam) }
        : null,
    penalty: mode === 'penalty' ? { team: penaltyTeam, points: penaltyPoints, withScore: penaltyWithScore } : null,
  };

  const errors: string[] = [];
  if (needsPoints && entered !== null && entered < range.min) {
    errors.push(`У ${teams[pointsTeam].name} не меньше ${range.min} — столько сказали за слово`);
  }
  const ready = !needsPoints || entered !== null;
  if (ready) errors.push(...validateHand(draft, rules));
  const row = ready && errors.length === 0 ? previewRow(match, handIndex, draft, existing?.id) : null;
  if (row && mode === 'closing') {
    const short = closingShortfall(row.totals[closingTeam], rules.target);
    if (short > 0) errors.push(`Не хватает ${short} до ${rules.target} — «Партия!» не засчитается`);
  }
  const canSave = row !== null && errors.length === 0;

  // --- Действия ---
  const setEntered = (next: string) => {
    const clean = next.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 3);
    if (clean !== '' && Number(clean) > range.max) {
      setHint(`Больше ${range.max} не бывает: 162 в картах + ${range.min} за слово`);
      return;
    }
    setHint('');
    setDigits(clean);
  };
  const switchEntry = (t: TeamId) => {
    if (t === entryTeam || mode === 'closing') return;
    setEntryTeam(t);
    setDigits(entered === null ? '' : String(opponentTotal(word, entered)));
  };
  const choosePlaying = (t: TeamId) => {
    setPlaying(t);
    if (mode === 'normal' || mode === 'penalty') switchEntry(t);
    // При бэйте лыжа следует за играющими.
    if (mode === 'bait' && ski !== null) setSki(t);
  };
  const toggleMode = (m: Mode) => {
    const next = mode === m ? 'normal' : m;
    setMode(next);
    setHint('');
    if (next === 'closing') {
      setDigits('');
    } else if (mode === 'closing') {
      setDigits('');
      setEntryTeam(playing);
    }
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

  /** Голосовой ввод: разбираем фразу и заполняем форму. Что поняли — показываем строкой. */
  const applyVoice = () => {
    const p = parseVoice(voiceText, { A: teams.A.name, B: teams.B.name });
    setVoiceOpen(false);
    if (isEmptyParse(p)) {
      setVoiceHeard('');
      setHint(tr('Не разобрал фразу. Скажите, например: «мы сто двенадцать терц»'));
      haptic.warning();
      return;
    }
    const nextPlaying = p.playing ?? playing;
    const nextMode: Mode = p.bait ? 'bait' : p.closing ? 'closing' : 'normal';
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

    const pointsTeam = nextMode === 'closing' ? (p.closing ?? nextPlaying) : (p.points?.team ?? nextPlaying);
    if (nextMode === 'closing') setClosingTeam(pointsTeam);
    else setEntryTeam(pointsTeam);
    let digitsHint = '';
    if (p.points && nextMode !== 'bait') {
      const r = entryRange({ combos: nextCombos, bella: nextBella, ski: null }, pointsTeam);
      if (p.points.value >= r.min && p.points.value <= r.max) setDigits(String(p.points.value));
      else {
        setDigits('');
        digitsHint = tr(`${p.points.value} не подходит: у ${teams[pointsTeam].name} от ${r.min} до ${r.max}`);
      }
    } else if (!p.points && pointsTeam !== (mode === 'closing' ? closingTeam : entryTeam)) {
      // Сменилась команда, чьи очки вводим, — старое число относилось к другой команде.
      setDigits('');
    }

    const heard: string[] = [];
    if (p.playing) heard.push(tr(`играли ${teams[p.playing].name}`));
    if (p.points) heard.push(`${teams[p.points.team].name} ${p.points.value}`);
    for (const t of TEAMS) for (const k of nextCombos[t]) if (touchedWord) heard.push(`${tr(COMBO_TITLES[k]).toLowerCase()} ${teams[t].name}`);
    if (nextBella) heard.push(tr(`белла ${teams[nextBella].name}`));
    if (p.bait) heard.push(tr('бэйт'));
    if (nextSki) heard.push(tr(`лыжа ${teams[nextSki].name}`));
    if (p.closing) heard.push(tr('партия!'));
    setVoiceHeard(heard.join(' · '));
    const problems = [digitsHint, ...rejected, p.unknown.length ? tr(`не понял: ${p.unknown.join(' ')}`) : ''].filter(Boolean);
    setHint(problems.join('. '));
    if (problems.length) haptic.warning();
    else haptic.tap();
  };

  const commit = (input: HandInput, r: ScoresheetRow) => {
    if (existing) updateHand(matchId, existing.id, input);
    else addHand(matchId, input);
    // Сдача принесла победу — партия заканчивается сама, открываем итоги.
    const hands = existing
      ? match.hands.map((h) => (h.id === existing.id ? { ...h, input } : h))
      : [...match.hands, { id: 'new', input, createdAt: 0 }];
    if (computeMatch({ ...match, hands }).winner) {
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
          onOk: () => commit(withSki, skiRow),
          cancelLabel: tr('Нет, записать так'),
          onCancel: () => commit(draft, row),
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
                removeHand(matchId, existing.id);
                back();
              }}
            >
              {tr("Удалить сдачу")}
            </LinkButton>
          )}
          <PrimaryButton disabled={!canSave} onClick={save}>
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
      {voiceInput && voiceHeard && !voiceOpen && (
        <div className="muted small" aria-live="polite">
          {tr('Понял: ')}
          {voiceHeard}
        </div>
      )}

      <div className="label">{tr("Кто играл")}</div>
      <SegmentedControl<TeamId>
        label={tr("Кто играл")}
        value={playing}
        options={TEAMS.map((t) => ({ value: t, label: teams[t].name }))}
        onChange={choosePlaying}
      />

      {/* --- За слово --- */}
      <div className="label">{tr("За слово")}</div>
      <div className="card">
        {TEAMS.map((t) => {
          const points = wordPoints(word, t);
          return (
            <div key={t} className="combo-team">
              <div className="combo-team__head">
                <b>{teams[t].name}</b>
                <span className={points > 0 ? 'word-pill' : 'word-pill word-pill--empty'}>
                  {points > 0 ? `+${points}` : tr('ничего')}
                </span>
              </div>
              <div className="combo-team__chips">
                {availableCombos(rules).map((k) => (
                  <ComboChip
                    key={k}
                    kind={k}
                    count={countCombo(combos[t], k)}
                    blocked={!canAddCombo(combos, t, k, rules).ok}
                    onAdd={() => addCombo(t, k)}
                    onRemove={() => removeCombo(t, k)}
                  />
                ))}
                <Chip
                  on={bella === t}
                  disabled={activeSki === t}
                  label={activeSki === t ? tr('Белла 20 — у пары с лыжей беллы не бывает') : undefined}
                  onClick={() => changeWord({ combos, bella: bella === t ? null : t, ski })}
                >
                  {tr("Белла 20")}
                </Chip>
              </div>
            </div>
          );
        })}
      </div>

      {/* --- Особые случаи --- */}
      <div className="row-flex wrap" style={{ gap: 8 }}>
        <Chip dashed danger on={mode === 'bait'} onClick={() => toggleMode('bait')}>
          {mode === 'bait' ? tr(`Бэйт у ${teams[playing].name}`) : tr('Бэйт')}
        </Chip>
        <Chip
          dashed
          on={activeSki !== null}
          disabled={mode === 'closing' || redealOnly}
          onClick={cycleSki}
        >
          {activeSki === null ? tr('Лыжа') : tr(`Лыжа у ${teams[activeSki].name}`)}
        </Chip>
        <Chip dashed danger on={mode === 'penalty'} onClick={() => toggleMode('penalty')}>
          {tr("Штраф")}
        </Chip>
        {allowClosing && (
          <Chip dashed on={mode === 'closing'} onClick={() => toggleMode('closing')}>
            {tr("Партия!")}
          </Chip>
        )}
      </div>

      {mode === 'bait' && (
        <div className="muted small">
          {tr("Очки можно не считать: ")}{teams[other(playing)].name} {tr("получат всю игру — ")}{gameNumber}.
        </div>
      )}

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
          {allowWithScore ? (
            <SegmentedControl<'only' | 'score'>
              label={tr("Что со сдачей")}
              value={penaltyWithScore ? 'score' : 'only'}
              options={[
                { value: 'only', label: tr('Пересдача') },
                { value: 'score', label: tr('Записать сдачу') },
              ]}
              onChange={(v) => setPenaltyWithScore(v === 'score')}
            />
          ) : (
            <div className="muted small">{tr("Сдача не записывается — пересдача.")}</div>
          )}
        </div>
      )}

      {mode === 'closing' && (
        <div className="card panel">
          <SegmentedControl<TeamId>
            label={tr("Кто закрыл партию")}
            value={closingTeam}
            options={TEAMS.map((t) => ({ value: t, label: tr(`Закрыли ${teams[t].name}`) }))}
            onChange={(t) => {
              setClosingTeam(t);
              setDigits('');
            }}
          />
          <div className="muted small">
            {tr("Введите очки во взятках закрывших вместе с «за слово». Соперникам за эту сдачу ничего.")}
          </div>
        </div>
      )}

      {/* --- Очки только для чтения: бэйт, лыжа, штраф со сдачей без ввода --- */}
      {!needsPoints && !(mode === 'penalty' && !penaltyWithScore) && (
        <>
          <div className="label">{tr("Очки за сдачу")}</div>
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
          <div className="label">{tr("Очки с «за слово»")}</div>
          <div className="row-flex" style={{ alignItems: 'stretch' }}>
            {TEAMS.map((t) => {
              const isEntry = t === pointsTeam;
              if (mode === 'closing' && !isEntry) {
                return (
                  <div key={t} className="card entry-card">
                    <div className="muted small">{teams[t].name} {tr("· за сдачу")}</div>
                    <div className="entry-card__value entry-card__value--auto">0</div>
                  </div>
                );
              }
              if (isEntry) {
                return (
                  <label key={t} className="card card--active entry-card">
                    <div className="muted small">{teams[t].name} {tr("· вводите")}</div>
                    <input
                      className="entry-input"
                      type="text"
                      inputMode={showKeypad ? 'none' : 'numeric'}
                      pattern="[0-9]*"
                      enterKeyHint="done"
                      autoComplete="off"
                      placeholder={`${range.min}–${range.max}`}
                      aria-label={tr(`Очки команды ${teams[t].name}`)}
                      value={digits}
                      onChange={(e) => {
                        setEntered(e.target.value);
                        setFresh(false);
                      }}
                    />
                  </label>
                );
              }
              return (
                <button
                  key={t}
                  className="card entry-card"
                  aria-label={tr(`Вводить очки команды ${teams[t].name}`)}
                  onClick={() => switchEntry(t)}
                >
                  <div className="muted small">{teams[t].name} {tr("· авто")}</div>
                  <div className="entry-card__value entry-card__value--auto">
                    {entered === null ? '—' : opponentTotal(word, entered)}
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      <div className={hint ? 'form-hint form-hint--warn' : 'form-hint'} aria-live="polite">
        {tr(hint) || (needsPoints ? tr(`Игра ${gameNumber}: от ${range.min} до ${range.max}`) : '')}
      </div>

      <ResultBox match={match} row={row} errors={errors} forcedBait={mode === 'bait'} />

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
  if (init.closing) return 'closing';
  if (init.forcedBait) return 'bait';
  if (init.penalty) return 'penalty';
  return 'normal';
}

function initialDigits(init: HandInput | undefined): string {
  if (!init) return '';
  if (init.closing) return String(init.closing.cards + wordPoints(init, init.closing.team));
  if (init.forcedBait || init.ski !== null || (init.penalty && !init.penalty.withScore)) return '';
  return String(totalFromCardsA(init, init.playing));
}

/** Чип комбинации: «Терц 20», а когда выбрана — «Терц ×2 · 40» и кнопка «−». */
function ComboChip(props: {
  kind: CombinationKind;
  count: number;
  blocked: boolean;
  onAdd: () => void;
  onRemove: () => void;
}) {
  const { kind, count, blocked, onAdd, onRemove } = props;
  const points = COMBINATION_POINTS[kind];
  if (count === 0) {
    return (
      <Chip dimmed={blocked} onClick={onAdd}>
        {tr(COMBO_TITLES[kind])} {points}
      </Chip>
    );
  }
  return (
    <span className="row-flex" style={{ gap: 4 }}>
      <Chip on label={tr(`${COMBO_TITLES[kind]}: ${count}, добавить ещё`)} onClick={onAdd}>
        {tr(COMBO_TITLES[kind])}
        {count > 1 && ` ×${count}`} · {points * count}
      </Chip>
      <button className="chip-minus" aria-label={tr(`Убрать: ${COMBO_TITLES[kind]}`)} onClick={onRemove}>
        −
      </button>
    </span>
  );
}

/** Пересчитывает партию так, как будто сдача уже записана, и возвращает её строку записки. */
function previewRow(match: Match, index: number, input: HandInput, existingId?: string): ScoresheetRow | null {
  const hand = { id: existingId ?? 'preview', input, createdAt: 0 };
  const hands = existingId ? match.hands.map((h) => (h.id === existingId ? hand : h)) : [...match.hands, hand];
  return computeMatch({ ...match, hands }).rows[index] ?? null;
}

/** Строка результата: сыграли / бэйт / висяк / партия / штраф и что станет со счётом. */
function ResultBox(props: { match: Match; row: ScoresheetRow | null; errors: string[]; forcedBait: boolean }) {
  const { match, row, errors, forcedBait } = props;
  if (errors.length > 0) {
    return (
      <div className="result result--bait danger" aria-live="polite">
        {errors.map(tr).join('. ')}
      </div>
    );
  }
  if (!row) {
    return (
      <div className="result muted" aria-live="polite">
        {tr("Введите очки — результат сдачи появится здесь")}
      </div>
    );
  }

  const { result, playing, baitNo, totals } = row;
  const { rules, teams } = match;
  const p = teams[playing].name;
  const o = teams[other(playing)].name;
  // «Сколько надо» после этой сдачи; сдача приносит победу — не пишем.
  const needed = pointsNeeded({ totals, winner: decideWinner(totals, rules.target) }, rules.target);
  const willBe =
    tr(`счёт станет ${totals.A} : ${totals.B}`) + (needed ? ' · ' + tr(`до победы ${needed.A} : ${needed.B}`) : '');
  const fines = TEAMS.filter((t) => result.penalties[t] > 0)
    .map((t) => ` · штраф ${teams[t].name} −${result.penalties[t]}`)
    .join('');

  switch (result.outcome) {
    case 'made':
      return (
        <div className="result result--made" aria-live="polite">
          <span className="result__title success">
            <Icon name="check" size={18} stroke={3} />
            {p} {tr("сыграли")}
          </span>
          {tr("Запишется")}{' '}
          <b>
            {result.scored.A} : {result.scored.B}
          </b>
          {fines} · {willBe}
        </div>
      );
    case 'bait': {
      const cell = (t: TeamId) => (t !== playing ? result.scored[t] : forcedBait ? '0' : `0 (${result.raw[t]})`);
      const fined = baitNo !== null && baitNo >= rules.baitPenaltyFrom;
      return (
        <div className="result result--bait" aria-live="polite">
          <b className="danger">{tr("Бэйт у ")}{p}</b> — {result.scored[other(playing)]} {tr("уходят ")}{o}.
          <br />
          {tr("Запишется")}{' '}
          <b>
            {cell('A')} : {cell('B')}
          </b>{' '}
          {tr("· у ")}{p} {tr("будет")}{' '}
          <b className="danger">
            {tr("Б")}{baitNo}
            {!fined && tr(` из ${rules.baitPenaltyFrom}`)}
          </b>
          {fined ? tr(`, штраф −${rules.baitPenalty}`) : tr(`, на ${rules.baitPenaltyFrom}-м −${rules.baitPenalty}`)}
          {fines} · {willBe}
        </div>
      );
    }
    case 'hanging':
      return (
        <div className="result result--hanging" aria-live="polite">
          <b>{tr("Висяк")}</b> {tr("— очков поровну.")}
          <br />
          {o} {tr("запишут ")}<b>{result.scored[other(playing)]}</b>{tr(", у ")}{p} {tr("зависнет ")}<b>{result.hangingOut?.points}</b> {tr("до следующей сдачи")}{fines} · {willBe}
        </div>
      );
    case 'closed': {
      const c = TEAMS.find((t) => result.scored[t] > 0) ?? playing;
      return (
        <div className="result result--made" aria-live="polite">
          <span className="result__title success">
            <Icon name="check" size={18} stroke={3} />
            {tr("Партия! Закрыли ")}{teams[c].name}
          </span>
          {tr("Запишется")}{' '}
          <b>
            {result.scored.A} : {result.scored.B}
          </b>{' '}
          · {willBe}
        </div>
      );
    }
    case 'penalty':
      return (
        <div className="result result--bait" aria-live="polite">
          <b className="danger">
            {tr("Штраф ")}{TEAMS.filter((t) => result.penalties[t] > 0).map((t) => `${teams[t].name} −${result.penalties[t]}`).join(', ')}
          </b>{' '}
          {tr("· сдача не записывается, пересдача · ")}{willBe}
        </div>
      );
  }
}
