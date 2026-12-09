import { IconButton, PrimaryButton } from '../components/Button';
import { ScoreHeader } from '../components/ScoreHeader';
import { useState } from 'react';
import { ActionSheet, type SheetAction } from '../components/ActionSheet';
import { Screen, TopBar } from '../components/Screen';
import { dealers } from '../domain/match';
import { computeMatch } from '../domain/scoring';
import { Ledger } from '../components/Ledger';
import { resolveLedgerView, useFont } from '../components/ledgerView';
import { presetName } from '../format';
import { useStore } from '../store';
import { askDeleteMatch } from '../actions';
import { haptic, notify } from '../telegram';

/** 04 · Записка: счёт, прогресс, бэйты и таблица сдач с нарастающим итогом. */
export function ScoresheetScreen({ matchId }: { matchId: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  const confirmUndo = useStore((s) => s.settings.confirmUndo);
  const settings = useStore((s) => s.settings);
  const [menu, setMenu] = useState(false);
  const view = resolveLedgerView(settings);
  useFont(view.font);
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
  const dealer = teams[dealers(match.firstDealer, match.hands, match.rules).next].name;

  const undoLast = () => {
    if (!lastHand) return;
    const undo = () => {
      removeHand(matchId, lastHand.id);
      haptic.warning();
    };
    if (confirmUndo) useStore.getState().ask({ title: `Отменить сдачу ${hands.length}?`, okLabel: 'Отменить сдачу', danger: true, onOk: undo });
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

  const actions: SheetAction[] = [
    {
      label: 'Отменить последнюю сдачу',
      hint: lastHand ? `сдача ${hands.length}` : 'сдач пока нет',
      disabled: !lastHand || finished,
      onClick: undoLast,
    },
    // TODO: «Поделиться» — отправка записки в чат (картинкой или текстом).
    { label: 'Поделиться запиской', hint: 'скоро', onClick: () => notify('Скоро: поделиться запиской в чат') },
    {
      label: 'Завершить партию',
      hint: state.winner ? `победа «${teams[state.winner].name}»` : 'победителя ещё нет',
      disabled: finished,
      onClick: () =>
        useStore.getState().ask({
          title: 'Завершить партию?',
          text: state.winner ? `Победа «${teams[state.winner].name}».` : 'Победителя пока нет — партия закончится досрочно.',
          okLabel: 'Завершить',
          onOk: finish,
        }),
    },
    { label: 'Удалить партию', danger: true, onClick: () => askDeleteMatch(match, goHome) },
  ];

  const footer = finished ? (
    <PrimaryButton onClick={() => reset({ name: 'end', matchId })}>Итоги партии</PrimaryButton>
  ) : (
    <PrimaryButton onClick={() => go({ name: 'hand', matchId })}>+ Сдача</PrimaryButton>
  );

  return (
    <Screen footer={footer}>
      <TopBar
        small
        title={`До ${rules.target} · ${presetName(rules)}`}
        subtitle={subtitle}
        right={<IconButton icon="more" label="Ещё: отменить сдачу, завершить или удалить партию" onClick={() => setMenu(true)} />}
      />
      {menu && <ActionSheet actions={actions} onClose={() => setMenu(false)} />}

      <ScoreHeader match={match} state={state} />

      {state.hanging && (
        <div className="muted small center">
          Висяк: {state.hanging.points} у «{teams[state.hanging.team].name}» — решится в следующей сдаче
        </div>
      )}

      <Ledger
        match={match}
        state={state}
        markStyle={view.markStyle}
        format={view.format}
        fontFamily={view.font.family}
        onRowClick={finished ? undefined : (row) => go({ name: 'hand', matchId, handId: row.handId })}
      />

      <div className="legend">
        <span className="success">зелёный — сыграли</span>
        <span className="danger">0 (56) — бэйт</span>
      </div>
    </Screen>
  );
}
