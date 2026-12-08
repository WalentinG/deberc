import { IconButton, LinkButton, PrimaryButton, SecondaryButton } from '../components/Button';
import { ScoreHeader } from '../components/ScoreHeader';
import { Screen, TopBar } from '../components/Screen';
import { dealerOf } from '../domain/match';
import { computeMatch } from '../domain/scoring';
import { DEFAULT_LEDGER_FORMAT, Ledger } from '../components/Ledger';
import { DEFAULT_MARK_STYLE } from '../components/marks/icons';
import { presetName } from '../format';
import { useStore } from '../store';
import { askDeleteMatch } from '../actions';
import { confirmAction, haptic, notify } from '../telegram';

/** 04 · Записка: счёт, прогресс, бэйты и таблица сдач с нарастающим итогом. */
export function ScoresheetScreen({ matchId }: { matchId: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  const confirmUndo = useStore((s) => s.settings.confirmUndo);
  const markStyle = useStore((s) => s.settings.markStyle ?? DEFAULT_MARK_STYLE);
  const format = useStore((s) => s.settings.ledgerFormat ?? DEFAULT_LEDGER_FORMAT);
  const go = useStore((s) => s.go);
  const reset = useStore((s) => s.reset);
  const goHome = useStore((s) => s.goHome);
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

  const deleteLink = (
    <LinkButton
      small
      tone="danger"
      style={{ alignSelf: 'center' }}
      onClick={() => askDeleteMatch(match, goHome)}
    >
      Удалить партию
    </LinkButton>
  );

  const footer = finished ? (
    <>
      {deleteLink}
      <SecondaryButton onClick={() => reset({ name: 'end', matchId })}>Итоги партии</SecondaryButton>
    </>
  ) : (
    <>
      {deleteLink}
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

      <Ledger
        match={match}
        state={state}
        markStyle={markStyle}
        format={format}
        onRowClick={finished ? undefined : (row) => go({ name: 'hand', matchId, handId: row.handId })}
      />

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
