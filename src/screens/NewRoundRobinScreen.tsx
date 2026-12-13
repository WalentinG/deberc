import { tr } from '../i18n';
import { useState } from 'react';
import { LinkButton, PrimaryButton } from '../components/Button';
import { Badge } from '../components/Chip';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { StakeCard } from '../components/StakeCard';
import { SeatingTable } from '../components/SeatingTable';
import {
  defaultPlayerName,
  firstRoundRobinMatch,
  defaultTable,
  LAYOUTS,
  tableValid,
  playersValid,
  type LayoutIndex,
} from '../domain/roundRobin';
import { setTarget } from '../domain/rules';
import { DEFAULT_STAKE, isStakeValid } from '../domain/stake';
import { presetName, ruleChips } from '../format';
import { useStore } from '../store';
import { haptic } from '../telegram';
import { PlayersCard } from '../components/PlayersCard';

const TARGETS = [301, 501, 1001];
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/**
 * Новая круговая: 4 игрока (без названий команд), до скольки играем, правила (первая партия — игроки 1·2 против 3·4),
 * кто сдает первым, расчет. Правила, цель и расчет задаются здесь один раз — на всю круговую.
 */
export function NewRoundRobinScreen() {
  const draft = useStore((s) => s.draft);
  const patchDraft = useStore((s) => s.patchDraft);
  const createRoundRobinMatch = useStore((s) => s.createRoundRobinMatch);
  const go = useStore((s) => s.go);
  const reset = useStore((s) => s.reset);
  const lastStake = useStore((s) => s.settings.lastStake);
  const [custom, setCustom] = useState(() => (draft ? !TARGETS.includes(draft.rules.target) : false));

  // Черновик создается перед переходом сюда (startRoundRobinDraft). Его нет только после перезагрузки страницы.
  if (!draft?.roundRobin) return <Screen><TopBar title={tr('Новая круговая')} /></Screen>;

  const { rules, firstDealer } = draft;
  const { players } = draft.roundRobin;
  // Первая партия — как вписали: игроки 1·2 против 3·4.
  const layout: LayoutIndex = 0;
  const userIds = draft.roundRobin.userIds ?? [null, null, null, null];
  const names = players.map((p, i) => p.trim() || tr(defaultPlayerName(i)));
  const isCustom = custom || !TARGETS.includes(rules.target);
  const stake = draft.stake ?? null;
  const unique = playersValid(names);
  const ready = rules.target > 0 && unique && (stake === null || isStakeValid(stake));
  const setRr = (patch: Partial<NonNullable<typeof draft.roundRobin>>) => patchDraft({ roundRobin: { ...draft.roundRobin!, ...patch } });
  // «Порядок за столом» — всегда: стол должен подходить выбранной паре (после смены пары — посадка по умолчанию).
  const seatingDraft = draft.roundRobin.seating;
  const seating =
    seatingDraft && tableValid(LAYOUTS[layout]!, seatingDraft.table) ? seatingDraft : { table: defaultTable(layout), dealer: LAYOUTS[layout]![firstDealer][0] };

  const start = () => {
    if (!ready) return;
    const id = createRoundRobinMatch(firstRoundRobinMatch(uid(), names, layout, firstDealer, rules, stake, userIds, seating));
    haptic.success();
    reset({ name: 'scoresheet', matchId: id });
  };

  return (
    <Screen footer={<PrimaryButton disabled={!ready} onClick={start}>{tr('Начать круговую')}</PrimaryButton>}>
      <TopBar title={tr('Новая круговая')} subtitle={tr('4 игрока, пары меняются')} />

      <PlayersCard names={players} userIds={userIds} onChange={(n, ids) => setRr({ players: n, userIds: ids })} invalid={!unique} />
      {unique ? (
        <span className="muted small">{tr('Это пары первой партии — дальше они меняются. Названия пар соберутся из имен: «Вася·Петя»')}</span>
      ) : (
        <span className="small danger" role="alert">
          {tr('Имена игроков должны различаться')}
        </span>
      )}

      <div className="label">{tr('Играем до')}</div>
      <SegmentedControl<number | 'custom'>
        label={tr('Играем до')}
        value={isCustom ? 'custom' : rules.target}
        options={[...TARGETS.map((n) => ({ value: n, label: String(n) })), { value: 'custom', label: tr('Свое') }]}
        onChange={(v) => {
          setCustom(v === 'custom');
          if (v !== 'custom') patchDraft({ rules: setTarget(rules, v) });
        }}
      />
      {isCustom && (
        <input
          className="input input--strong"
          type="text"
          inputMode="numeric"
          aria-label={tr('Своя цель партии')}
          placeholder={tr('Например, 751')}
          value={rules.target || ''}
          onChange={(e) => patchDraft({ rules: setTarget(rules, Number(e.target.value.replace(/\D/g, '').slice(0, 4))) })}
        />
      )}

      <div className="card card--pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span className="row-flex between">
          <b>
            {tr('Правила: ')}
            {presetName(rules)}
          </b>
          <LinkButton small onClick={() => go({ name: 'rules', scope: 'draft' })}>
            {tr('Изменить ›')}
          </LinkButton>
        </span>
        <div className="row-flex wrap" style={{ gap: 6 }}>
          {ruleChips(rules).map((c) => (
            <Badge key={c} tone="plain">
              {c}
            </Badge>
          ))}
        </div>
        <span className="muted small">{tr('Правила, цель и расчет — одни на всю круговую')}</span>
      </div>

      {/* Кто где сидит и кто сдает первым — на столе (в записке будет имя сдающего). */}
      <div className="label">{tr('Порядок за столом')}</div>
      <div className="card card--pad" role="group" aria-label={tr('Порядок за столом')}>
        <SeatingTable players={names} layout={layout} seating={seating} onChange={(next) => setRr({ seating: next })} />
      </div>

      <StakeCard stake={stake} onChange={(next) => patchDraft({ stake: next })} initial={lastStake ?? DEFAULT_STAKE} target={rules.target} />
      {stake && (
        <span className="muted small center">{tr('В каждой партии каждый проигравший платит одному победителю — по половине суммы партии')}</span>
      )}
    </Screen>
  );
}
