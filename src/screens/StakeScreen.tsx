import { useState } from 'react';
import { tr } from '../i18n';
import { PrimaryButton } from '../components/Button';
import { Screen, TopBar } from '../components/Screen';
import { StakeCard } from '../components/StakeCard';
import { DEFAULT_STAKE, isStakeValid } from '../domain/stake';
import type { Stake } from '../domain/types';
import { useStore } from '../store';
import { RoundRobinTerms } from '../components/RoundRobinBits';

/** Расчёт идущей партии: включить, изменить или убрать. Открывается из меню «⋯» записки. */
export function StakeScreen({ matchId }: { matchId: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  const lastStake = useStore((s) => s.settings.lastStake);
  const setStake = useStore((s) => s.setStake);
  const back = useStore((s) => s.back);
  // Правим копию: в партию она попадает только по «Сохранить».
  const [stake, setDraft] = useState<Stake | null>(match?.stake ?? null);

  if (!match) {
    return (
      <Screen>
        <TopBar title={tr('Расчёт')} />
        <div className="muted center">{tr('Партия не найдена')}</div>
      </Screen>
    );
  }

  // Круговая: правила, цель и расчёт заданы один раз для всей круговой — здесь только посмотреть.
  if (match.roundRobin) {
    return (
      <Screen>
        <TopBar title={tr('Расчёт')} subtitle={`${match.teams.A.name} — ${match.teams.B.name}`} />
        <RoundRobinTerms summary={{ rules: match.rules, stake: match.stake ?? null }} />
      </Screen>
    );
  }

  const save = () => {
    setStake(matchId, stake);
    back();
  };

  return (
    <Screen footer={<PrimaryButton disabled={stake !== null && !isStakeValid(stake)} onClick={save}>{tr('Сохранить')}</PrimaryButton>}>
      <TopBar title={tr('Расчёт')} subtitle={`${match.teams.A.name} — ${match.teams.B.name}`} />
      <StakeCard stake={stake} onChange={setDraft} initial={lastStake ?? DEFAULT_STAKE} target={match.rules.target} />
    </Screen>
  );
}
