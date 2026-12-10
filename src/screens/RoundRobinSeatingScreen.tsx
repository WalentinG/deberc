import { useState } from 'react';
import { PrimaryButton } from '../components/Button';
import { Screen, TopBar } from '../components/Screen';
import { SeatingTable } from '../components/SeatingTable';
import { defaultTable, layoutNames, nextFirstDealer, nextRoundRobinMatch, roundRobinSummary, type LayoutIndex, type Seating } from '../domain/roundRobin';
import { tr } from '../i18n';
import { useStore } from '../store';
import { haptic } from '../telegram';

/**
 * Следующая партия круговой с «Порядком за столом»: пары новые — рассаживаемся заново (два варианта посадки)
 * и выбираем, кто сдаёт первым. По умолчанию сдаёт следующий по очереди после того, кто начинал прошлую партию.
 */
export function RoundRobinSeatingScreen({ id, layout }: { id: string; layout: LayoutIndex }) {
  const matches = useStore((s) => s.matches);
  const summary = roundRobinSummary(matches, id);
  const [seating, setSeating] = useState<Seating | null>(() => (summary ? { table: defaultTable(layout), dealer: nextFirstDealer(summary) } : null));
  if (!summary || !seating) return <Screen><TopBar title={tr('Следующая партия')} /></Screen>;
  const pairs = layoutNames(summary.players, layout);
  const start = () => {
    const s = useStore.getState();
    const matchId = s.createRoundRobinMatch(nextRoundRobinMatch(summary, layout, seating));
    haptic.success();
    s.reset({ name: 'scoresheet', matchId });
  };
  return (
    <Screen footer={<PrimaryButton onClick={start}>{tr('Начать партию')}</PrimaryButton>}>
      <TopBar title={tr('Следующая партия')} subtitle={`${pairs.A} — ${pairs.B}`} />
      <div className="label">{tr('Порядок за столом')}</div>
      <div className="card list">
        <SeatingTable players={summary.players} layout={layout} seating={seating} onChange={setSeating} />
      </div>
    </Screen>
  );
}
