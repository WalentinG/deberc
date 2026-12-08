import { useState } from 'react';
import { LinkButton, PrimaryButton } from '../components/Button';
import { Badge, Chip } from '../components/Chip';
import { Icon } from '../components/Icon';
import { Keypad } from '../components/Keypad';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { complementCards, computeMatch, scoreHand, validateHand, type ScoresheetRow } from '../domain/scoring';
import {
  BASE_GAME_POINTS,
  BELLA_POINTS,
  COMBINATION_POINTS,
  other,
  type CombinationKind,
  type HandInput,
  type Match,
  type TeamId,
} from '../domain/types';
import { useStore } from '../store';
import { haptic, notify } from '../telegram';

const COMBO_NAMES: Record<CombinationKind, string> = { terz: 'терц', fifty: 'полтина', hundred: 'сотня' };

/**
 * 05–06 · Ввод сдачи — «Калькулятор»: свой цифровой блок, вторая сторона = 162 − x,
 * комбинации чипами, номер игры и строка результата считаются сами (через src/domain).
 */
export function HandScreen({ matchId, handId }: { matchId: string; handId?: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  const addHand = useStore((s) => s.addHand);
  const updateHand = useStore((s) => s.updateHand);
  const removeHand = useStore((s) => s.removeHand);
  const back = useStore((s) => s.back);

  const existing = match?.hands.find((h) => h.id === handId);
  const init = existing?.input;

  const [playing, setPlaying] = useState<TeamId>(init?.playing ?? 'A');
  /** Чьи очки набираем на клавиатуре; у второй команды — 162 − x. */
  const [entryTeam, setEntryTeam] = useState<TeamId>(init?.playing ?? 'A');
  const [digits, setDigits] = useState(() =>
    init ? String(init.playing === 'A' ? init.cardsA : complementCards(init.cardsA)) : '',
  );
  const [combos, setCombos] = useState<Record<TeamId, CombinationKind[]>>(init?.combos ?? { A: [], B: [] });
  const [bella, setBella] = useState<TeamId | null>(init?.bella ?? null);
  const [ski, setSki] = useState<TeamId | null>(init?.ski ?? null);
  /** У какой команды раскрыт ряд «Ещё…» с редкими комбинациями. */
  const [more, setMore] = useState<TeamId | null>(null);

  if (!match) {
    return (
      <Screen>
        <TopBar title="Сдача" />
        <div className="muted center">Партия не найдена</div>
      </Screen>
    );
  }

  const { teams, rules } = match;
  const handIndex = existing ? match.hands.indexOf(existing) : match.hands.length;

  // --- Собираем ввод и считаем его доменом ---
  const entered = digits === '' ? null : Number(digits);
  const cardsA = entered === null ? null : entryTeam === 'A' ? entered : complementCards(entered);
  const cards: Record<TeamId, number | null> =
    ski !== null
      ? { A: ski === 'A' ? 0 : BASE_GAME_POINTS, B: ski === 'B' ? 0 : BASE_GAME_POINTS }
      : { A: cardsA, B: cardsA === null ? null : complementCards(cardsA) };

  const draft: HandInput = { playing, cardsA: cardsA ?? 0, combos, bella, ski };
  const ready = ski !== null || cardsA !== null;
  const errors = ready ? validateHand(draft) : [];
  const input = ready && errors.length === 0 ? draft : null;

  // Номер игры не зависит от очков в картах — его можно показать сразу.
  const gameNumber = scoreHand(draft, rules).gameNumber;
  // Строка записки, какой она станет: пересчитываем партию с этой сдачей.
  const row = input ? previewRow(match, handIndex, input, existing?.id) : null;

  // --- Действия ---
  const switchEntry = (t: TeamId) => {
    if (t === entryTeam) return;
    setEntryTeam(t);
    // Числа на экране остаются теми же: в строке ввода теперь очки другой команды.
    if (entered !== null && entered <= BASE_GAME_POINTS) setDigits(String(complementCards(entered)));
    else setDigits('');
  };
  const choosePlaying = (t: TeamId) => {
    setPlaying(t);
    switchEntry(t);
  };
  const pressDigit = (d: string) => {
    haptic.tap();
    setSki(null);
    setDigits((cur) => (cur.length >= 3 ? cur : (cur === '0' ? '' : cur) + d));
  };
  const toggleCombo = (t: TeamId, k: CombinationKind) =>
    setCombos((c) => ({ ...c, [t]: c[t].includes(k) ? c[t].filter((x) => x !== k) : [...c[t], k] }));
  const addCombo = (t: TeamId, k: CombinationKind) => setCombos((c) => ({ ...c, [t]: [...c[t], k] }));
  const count = (t: TeamId, k: CombinationKind) => combos[t].filter((x) => x === k).length;
  const cycleSki = () => setSki((s) => (s === null ? 'A' : s === 'A' ? 'B' : null));

  const save = () => {
    if (!input || !row) return;
    if (existing) updateHand(matchId, existing.id, input);
    else addHand(matchId, input);
    if (row.result.outcome === 'bait') haptic.warning();
    else haptic.success();
    back();
  };

  /** Подпись под очками: «+ терц 20 + белла 20 = 152». */
  const bonusLine = (t: TeamId) => {
    if (!row || ski === t) return '';
    const parts = combos[t].map((k) => `${COMBO_NAMES[k]} ${COMBINATION_POINTS[k]}`);
    if (bella === t) parts.push(`белла ${BELLA_POINTS}`);
    return parts.length === 0 ? '' : `+ ${parts.join(' + ')} = ${row.result.raw[t]}`;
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
              Удалить сдачу
            </LinkButton>
          )}
          <PrimaryButton disabled={!input} onClick={save}>
            {existing ? 'Сохранить' : 'Записать'}
          </PrimaryButton>
        </>
      }
    >
      <TopBar
        title={`Сдача ${handIndex + 1}`}
        left={<LinkButton onClick={back}>Отмена</LinkButton>}
        right={<Badge tone="outline">Игра {gameNumber}</Badge>}
      />

      <div className="label">Кто играл</div>
      <SegmentedControl<TeamId>
        label="Кто играл"
        value={playing}
        options={[
          { value: 'A', label: teams.A.name },
          { value: 'B', label: teams.B.name },
        ]}
        onChange={choosePlaying}
      />

      <div className="row-flex" style={{ alignItems: 'stretch' }}>
        {(['A', 'B'] as const).map((t) => {
          const active = t === entryTeam && ski === null;
          const value = cards[t];
          return (
            <button
              key={t}
              className={active ? 'card card--active entry-card' : 'card entry-card'}
              aria-label={`Вводить очки команды ${teams[t].name}`}
              onClick={() => switchEntry(t)}
            >
              <div className="muted small">
                {teams[t].name} ·{' '}
                {ski !== null ? (ski === t ? 'лыжа' : 'все взятки') : active ? 'вводите' : `${BASE_GAME_POINTS} − ${entered ?? 'x'} · авто`}
              </div>
              <div className={active ? 'entry-card__value' : 'entry-card__value entry-card__value--auto'}>
                {value ?? '—'}
                {active && <span className="entry-card__caret">|</span>}
              </div>
              <div className="muted small entry-card__sub">{bonusLine(t)}</div>
            </button>
          );
        })}
      </div>

      <div className="label">Комбинации</div>
      {(['A', 'B'] as const).map((t) => (
        <div key={t} className="row-flex wrap" style={{ gap: 6 }}>
          <span className="combo-row__team">{teams[t].name}</span>
          <Chip on={count(t, 'terz') > 0} onClick={() => toggleCombo(t, 'terz')}>
            Терц{count(t, 'terz') > 1 && ` ×${count(t, 'terz')}`}
          </Chip>
          <Chip on={count(t, 'fifty') > 0} onClick={() => toggleCombo(t, 'fifty')}>
            Полтина{count(t, 'fifty') > 1 && ` ×${count(t, 'fifty')}`}
          </Chip>
          <Chip on={bella === t} onClick={() => setBella(bella === t ? null : t)}>
            Белла
          </Chip>
          <Chip on={more === t || count(t, 'hundred') > 0} onClick={() => setMore(more === t ? null : t)}>
            Ещё…
          </Chip>
          {more === t && (
            <div className="row-flex wrap" style={{ gap: 6, width: '100%' }}>
              <span className="combo-row__team" />
              <Chip on={count(t, 'hundred') > 0} onClick={() => toggleCombo(t, 'hundred')}>
                Сотня
              </Chip>
              <Chip onClick={() => addCombo(t, 'terz')}>+ ещё терц</Chip>
              <Chip onClick={() => addCombo(t, 'fifty')}>+ ещё полтина</Chip>
            </div>
          )}
        </div>
      ))}

      <div className="row-flex" style={{ gap: 6 }}>
        <Chip dashed on={ski !== null} onClick={cycleSki}>
          {ski === null ? 'Лыжа' : `Лыжа у ${teams[ski].name}`}
        </Chip>
        {/* TODO: ручной штраф (ренонс, срез) — нет в домене. */}
        <Chip dashed onClick={() => notify('Скоро: ручной штраф (ренонс, срез)')}>
          Штраф
        </Chip>
        {/* TODO: досрочное «Партия!» — нет в домене. */}
        <Chip dashed onClick={() => notify('Скоро: досрочное «Партия!»')}>
          Партия!
        </Chip>
        <span style={{ flex: 1 }} />
        {/* TODO: «По картам» — помощник подсчёта для спорных сдач (следующий шаг по SPEC). */}
        <LinkButton small onClick={() => notify('Скоро: подсчёт по картам')}>
          По картам
        </LinkButton>
      </div>

      <ResultBox match={match} row={row} errors={errors} />

      <Keypad onDigit={pressDigit} onClear={() => setDigits('')} onBackspace={() => setDigits((c) => c.slice(0, -1))} />
    </Screen>
  );
}

/** Пересчитывает партию так, как будто сдача уже записана, и возвращает её строку записки. */
function previewRow(match: Match, index: number, input: HandInput, existingId?: string): ScoresheetRow | null {
  const hand = { id: existingId ?? 'preview', input, createdAt: 0 };
  const hands = existingId ? match.hands.map((h) => (h.id === existingId ? hand : h)) : [...match.hands, hand];
  return computeMatch({ rules: match.rules, hands }).rows[index] ?? null;
}

/** Строка результата под очками: сыграли / бэйт / висяк и что станет со счётом. */
function ResultBox({ match, row, errors }: { match: Match; row: ScoresheetRow | null; errors: string[] }) {
  if (errors.length > 0) return <div className="result danger" aria-live="polite">{errors.join('. ')}</div>;
  if (!row) {
    return (
      <div className="result muted" aria-live="polite">
        Наберите очки в картах (с последом) — результат сдачи появится здесь
      </div>
    );
  }

  const { result, playing, baitNo, totals } = row;
  const { rules, teams } = match;
  const p = teams[playing].name;
  const o = teams[other(playing)].name;
  const willBe = `счёт станет ${totals.A} : ${totals.B}`;
  const fines = (['A', 'B'] as const)
    .filter((t) => result.penalties[t] > 0)
    .map((t) => ` · штраф у ${teams[t].name} −${result.penalties[t]}`)
    .join('');
  const burned = (['A', 'B'] as const)
    .filter((t) => row.burned[t])
    .map((t) => ` · ${teams[t].name} сгорели`)
    .join('');

  if (result.outcome === 'made') {
    return (
      <div className="result result--made" aria-live="polite">
        <span className="result__title success">
          <Icon name="check" size={18} stroke={3} />
          {p} сыграли
        </span>
        Запишется{' '}
        <b>
          {result.scored.A} : {result.scored.B}
        </b>
        {fines} · {willBe}
        {burned}
      </div>
    );
  }

  if (result.outcome === 'bait') {
    const cell = (t: TeamId) => (t === playing ? `0 (${result.raw[t]})` : result.scored[t]);
    const fined = baitNo !== null && baitNo >= rules.baitPenaltyFrom;
    return (
      <div className="result result--bait" aria-live="polite">
        <b className="danger">Бэйт у {p}</b> — {result.raw[playing]} уходят {o}.
        <br />
        Запишется{' '}
        <b>
          {cell('A')} : {cell('B')}
        </b>{' '}
        · у {p} будет{' '}
        <b className="danger">
          Б{baitNo}
          {!fined && ` из ${rules.baitPenaltyFrom}`}
        </b>
        {fined ? `, штраф −${rules.baitPenalty}` : `, на ${rules.baitPenaltyFrom}-м −${rules.baitPenalty}`} · {willBe}
        {burned}
      </div>
    );
  }

  return (
    <div className="result result--hanging" aria-live="polite">
      <b>Висяк</b> — очков поровну.
      <br />
      {o} запишут <b>{result.scored[other(playing)]}</b>, у {p} зависнет <b>{result.hangingOut?.points}</b> до
      следующей сдачи{fines} · {willBe}
    </div>
  );
}
