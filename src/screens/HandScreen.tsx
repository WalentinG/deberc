import { useMemo, useState } from 'react';
import { computeMatch, complementCards, scoreHand, validateHand } from '../domain/scoring';
import { other, type CombinationKind, type HandInput, type TeamId } from '../domain/types';
import { useStore } from '../store';
import { haptic } from '../telegram';

const COMBO_LABELS: Record<CombinationKind, string> = { terz: 'Терц', fifty: 'Полтинник', hundred: 'Сотня' };

/** Ввод сдачи — «Калькулятор»: свой цифровой блок, вторая сторона = 162 − x. */
export function HandScreen({ matchId, handId }: { matchId: string; handId?: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  const addHand = useStore((s) => s.addHand);
  const updateHand = useStore((s) => s.updateHand);
  const removeHand = useStore((s) => s.removeHand);
  const back = useStore((s) => s.back);

  const existing = match?.hands.find((h) => h.id === handId);
  const [playing, setPlaying] = useState<TeamId>(existing?.input.playing ?? 'A');
  const [entryTeam, setEntryTeam] = useState<TeamId>('A');
  const [digits, setDigits] = useState(existing ? String(existing.input.cardsA) : '');
  const [combos, setCombos] = useState<Record<TeamId, CombinationKind[]>>(
    existing?.input.combos ?? { A: [], B: [] },
  );
  const [bella, setBella] = useState<TeamId | null>(existing?.input.bella ?? null);
  const [ski, setSki] = useState<TeamId | null>(existing?.input.ski ?? null);

  // Висяк, действующий на момент этой сдачи: считаем записку по сдачам до неё.
  const hangingIn = useMemo(() => {
    if (!match) return null;
    const idx = handId ? match.hands.findIndex((h) => h.id === handId) : match.hands.length;
    return computeMatch({ rules: match.rules, hands: match.hands.slice(0, idx) }).hanging;
  }, [match, handId]);

  if (!match) return <p className="hint">Партия не найдена</p>;
  const { teams } = match;

  const entered = digits === '' ? null : Number(digits);
  const cardsA = entered === null ? null : entryTeam === 'A' ? entered : complementCards(entered);
  const input: HandInput | null =
    ski !== null || cardsA !== null ? { playing, cardsA: cardsA ?? 0, combos, bella, ski } : null;
  const errors = input ? validateHand(input) : [];
  const result = input && errors.length === 0 ? scoreHand(input, match.rules, hangingIn) : null;

  const press = (d: string) => {
    haptic.tap();
    setDigits((cur) => (cur.length >= 3 ? cur : (cur === '0' ? '' : cur) + d));
  };
  const toggleCombo = (t: TeamId, k: CombinationKind) =>
    setCombos((c) => ({ ...c, [t]: [...c[t], k] }));
  const clearCombos = (t: TeamId) => setCombos((c) => ({ ...c, [t]: [] }));

  const save = () => {
    if (!input || !result) return;
    if (existing) updateHand(matchId, existing.id, input);
    else addHand(matchId, input);
    if (result.outcome === 'bait') haptic.warning();
    else haptic.success();
    back();
  };

  return (
    <div>
      <h1>{existing ? 'Исправить сдачу' : 'Сдача'}</h1>

      <h2>Играли</h2>
      <TeamSeg value={playing} onChange={setPlaying} names={teams} label="Кто играл" />

      <h2>Очки в картах (с последом)</h2>
      <TeamSeg value={entryTeam} onChange={setEntryTeam} names={teams} label="Чьи очки вводим" />
      <div className="section" style={{ marginTop: 8, padding: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', textAlign: 'center' }}>
          {(['A', 'B'] as const).map((t) => {
            const value =
              ski === t ? 0 : ski === other(t) ? 162 : cardsA === null ? '—' : t === 'A' ? cardsA : complementCards(cardsA);
            return (
              <div key={t}>
                <div className={t === 'A' ? 'team-a' : 'team-b'}>{teams[t].name}</div>
                <div style={{ fontSize: 34, fontWeight: t === entryTeam ? 700 : 400 }}>{value}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div
        style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 8 }}
        role="group"
        aria-label="Цифры"
      >
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} className="btn secondary" onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <button className="btn secondary" onClick={() => setDigits('')} aria-label="Очистить">
          C
        </button>
        <button className="btn secondary" onClick={() => press('0')}>
          0
        </button>
        <button className="btn secondary" onClick={() => setDigits((c) => c.slice(0, -1))} aria-label="Стереть">
          ⌫
        </button>
      </div>

      <h2>Комбинации</h2>
      <div className="section">
        {(['A', 'B'] as const).map((t) => (
          <div key={t} className="row" style={{ flexWrap: 'wrap' }}>
            <span className={t === 'A' ? 'team-a' : 'team-b'} style={{ width: '100%' }}>
              {teams[t].name}
              {combos[t].length > 0 && (
                <span className="hint"> · {combos[t].map((k) => COMBO_LABELS[k]).join(' + ')}</span>
              )}
            </span>
            {(Object.keys(COMBO_LABELS) as CombinationKind[]).map((k) => (
              <button key={k} className="chip" onClick={() => toggleCombo(t, k)}>
                + {COMBO_LABELS[k]}
              </button>
            ))}
            {combos[t].length > 0 && (
              <button className="chip" onClick={() => clearCombos(t)}>
                Сбросить
              </button>
            )}
          </div>
        ))}
      </div>

      <h2>Белла</h2>
      <NullableTeamSeg value={bella} onChange={setBella} names={teams} label="Кому белла" />

      <h2>Лыжа (ни одной взятки)</h2>
      <NullableTeamSeg value={ski} onChange={setSki} names={teams} label="Кто без взяток" />

      <div className="spacer" />
      <div className="section" style={{ padding: 16 }} aria-live="polite">
        {errors.length > 0 && <div className="danger">{errors.join('. ')}</div>}
        {!input && <div className="hint">Введите очки одной из команд</div>}
        {result && <ResultLine result={result} playing={playing} names={teams} />}
      </div>

      <div className="spacer" />
      <button className="btn" disabled={!result} onClick={save}>
        {existing ? 'Сохранить' : 'Записать'}
      </button>
      {existing && (
        <button
          className="btn secondary danger"
          onClick={() => {
            removeHand(matchId, existing.id);
            back();
          }}
        >
          Удалить сдачу
        </button>
      )}
    </div>
  );
}

type Names = Record<TeamId, { name: string }>;

function TeamSeg(props: { value: TeamId; onChange: (t: TeamId) => void; names: Names; label: string }) {
  return (
    <div className="seg" role="group" aria-label={props.label}>
      {(['A', 'B'] as const).map((t) => (
        <button key={t} aria-pressed={props.value === t} onClick={() => props.onChange(t)}>
          {props.names[t].name}
        </button>
      ))}
    </div>
  );
}

function NullableTeamSeg(props: {
  value: TeamId | null;
  onChange: (t: TeamId | null) => void;
  names: Names;
  label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={props.label}>
      <button aria-pressed={props.value === null} onClick={() => props.onChange(null)}>
        Нет
      </button>
      {(['A', 'B'] as const).map((t) => (
        <button key={t} aria-pressed={props.value === t} onClick={() => props.onChange(t)}>
          {props.names[t].name}
        </button>
      ))}
    </div>
  );
}

function ResultLine({
  result,
  playing,
  names,
}: {
  result: ReturnType<typeof scoreHand>;
  playing: TeamId;
  names: Names;
}) {
  const p = names[playing].name;
  const o = names[other(playing)].name;
  return (
    <div>
      <div className="hint">Игра {result.gameNumber}</div>
      {result.outcome === 'made' && (
        <div className="success">
          {p} сыграли: {result.scored[playing]} : {result.scored[other(playing)]}
        </div>
      )}
      {result.outcome === 'bait' && (
        <div className="danger">
          Бэйт у «{p}» — {result.scored[other(playing)]} уходят «{o}»
        </div>
      )}
      {result.outcome === 'hanging' && (
        <div>
          Висяк: «{o}» пишут {result.scored[other(playing)]}, у «{p}» зависает {result.hangingOut?.points}
        </div>
      )}
    </div>
  );
}
