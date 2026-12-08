import { IconButton, LinkButton, PrimaryButton, SecondaryButton } from '../components/Button';
import { ScoreHeader } from '../components/ScoreHeader';
import { Screen, TopBar } from '../components/Screen';
import { dealerOf } from '../domain/match';
import { computeMatch, type ScoresheetRow } from '../domain/scoring';
import type { CombinationKind, HandInput, TeamId } from '../domain/types';
import { presetName } from '../format';
import { useStore } from '../store';
import { confirmAction, haptic, notify } from '../telegram';

const COMBO_TAGS: Record<CombinationKind, string> = { terz: 'терц', fifty: 'полтина', hundred: 'сотня' };

/** 04 · Записка: счёт, прогресс, бэйты и таблица сдач с нарастающим итогом. */
export function ScoresheetScreen({ matchId }: { matchId: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  const confirmUndo = useStore((s) => s.settings.confirmUndo);
  const go = useStore((s) => s.go);
  const reset = useStore((s) => s.reset);
  const removeHand = useStore((s) => s.removeHand);
  const finishMatch = useStore((s) => s.finishMatch);

  if (!match) {
    return (
      <Screen>
        <TopBar title="Записка" />
        <div className="muted center">Партия не найдена</div>
      </Screen>
    );
  }

  const state = computeMatch(match);
  const { teams, rules, hands } = match;
  const finished = match.finishedAt !== null;
  const lastHand = hands[hands.length - 1];
  const dealer = teams[dealerOf(match.firstDealer, hands.length)].name;

  const undoLast = () => {
    if (!lastHand) return;
    const undo = () => {
      removeHand(matchId, lastHand.id);
      haptic.warning();
    };
    if (confirmUndo) confirmAction(`Отменить сдачу ${hands.length}?`, undo);
    else undo();
  };

  const finish = () => {
    finishMatch(matchId);
    haptic.success();
    reset({ name: 'end', matchId });
  };

  const subtitle = finished
    ? 'партия окончена'
    : state.winner
      ? `победа «${teams[state.winner].name}»`
      : `сдача ${hands.length + 1} · сдают ${dealer}`;

  const footer = finished ? (
    <SecondaryButton onClick={() => reset({ name: 'end', matchId })}>Итоги партии</SecondaryButton>
  ) : (
    <>
      {lastHand && (
        <LinkButton small tone="muted" style={{ alignSelf: 'center' }} onClick={undoLast}>
          Отменить последнюю сдачу
        </LinkButton>
      )}
      {state.winner ? (
        <PrimaryButton onClick={finish}>Завершить партию</PrimaryButton>
      ) : (
        <PrimaryButton onClick={() => go({ name: 'hand', matchId })}>+ Сдача</PrimaryButton>
      )}
    </>
  );

  return (
    <Screen footer={footer}>
      <TopBar
        small
        title={`До ${rules.target} · ${presetName(rules)}`}
        subtitle={subtitle}
        // TODO: «Поделиться» — отправка записки в чат (картинкой или текстом).
        right={<IconButton icon="share" label="Поделиться" onClick={() => notify('Скоро: поделиться запиской в чат')} />}
      />

      <ScoreHeader match={match} state={state} />

      {state.hanging && (
        <div className="muted small center">
          Висяк: {state.hanging.points} у «{teams[state.hanging.team].name}» — решится в следующей сдаче
        </div>
      )}

      <div className="card list">
        <div className="ledger__row ledger__row--head">
          <span>#</span>
          <span>{teams.A.name}</span>
          <span>{teams.B.name}</span>
        </div>
        {state.rows.length === 0 && (
          <div className="list-row muted" style={{ borderTop: '1px solid var(--dn-separator)' }}>
            Пока ни одной сдачи
          </div>
        )}
        {state.rows.map((row) => {
          const isLast = row.index === state.rows.length - 1;
          return (
            <button
              key={row.handId}
              className={isLast ? 'ledger__row ledger__row--last' : 'ledger__row'}
              disabled={finished}
              aria-label={`Сдача ${row.index + 1}, исправить`}
              onClick={() => go({ name: 'hand', matchId, handId: row.handId })}
            >
              <span className="muted small">{row.index + 1}</span>
              <Cell row={row} team="A" input={hands[row.index]!.input} />
              <Cell row={row} team="B" input={hands[row.index]!.input} />
            </button>
          );
        })}
      </div>

      <div className="legend">
        <span className="row-flex" style={{ gap: 4 }}>
          <span className="dot" />
          играли
        </span>
        <span className="success">зелёный — сыграли</span>
        <span className="danger">0 (56) — бэйт</span>
      </div>
    </Screen>
  );
}

/** Ячейка записки: очки команды за сдачу, теги и нарастающий итог. Все числа — из computeMatch. */
function Cell({ row, team, input }: { row: ScoresheetRow; team: TeamId; input: HandInput }) {
  const { result } = row;
  const isPlaying = row.playing === team;
  const penalty = result.penalties[team];

  let points = <b>{result.scored[team]}</b>;
  if (isPlaying && result.outcome === 'made') points = <b className="success">{result.scored[team]}</b>;
  if (isPlaying && result.outcome === 'bait') {
    points = <b className="danger">{input.forcedBait ? '0' : `0 (${result.raw[team]})`}</b>;
  }
  if (result.outcome === 'closed' && result.scored[team] > 0) points = <b className="success">{result.scored[team]}</b>;
  if (isPlaying && result.outcome === 'hanging') points = <b className="muted">вис. {result.hangingOut?.points}</b>;

  // Теги комбинаций: у команды с лыжей комбинации не засчитываются.
  const tags = input.ski === team ? [] : input.combos[team].map((k) => COMBO_TAGS[k]);
  if (input.bella === team) tags.push('белла');

  return (
    <span>
      <span className="ledger__points">
        {isPlaying && <span className="dot" role="img" aria-label="играли" />}
        {points}
        {row.baitNo !== null && isPlaying && <span className="tag tag--danger">Б{row.baitNo}</span>}
        {tags.map((tag, i) => (
          <span key={i} className="tag">
            {tag}
          </span>
        ))}
        {input.ski === team && <span className="tag tag--danger">лыжа</span>}
        {result.outcome === 'closed' && input.closing?.team === team && <span className="tag">партия!</span>}
        {result.outcome === 'penalty' && input.penalty?.team === team && <span className="tag tag--danger">пересдача</span>}
        {penalty > 0 && <span className="tag tag--danger">−{penalty}</span>}
      </span>
      <span className="ledger__total">= {row.totals[team]}</span>
    </span>
  );
}
