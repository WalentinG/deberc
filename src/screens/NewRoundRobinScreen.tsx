import { tr } from '../i18n';
import { useState } from 'react';
import { LinkButton, PrimaryButton } from '../components/Button';
import { Badge } from '../components/Chip';
import { Icon } from '../components/Icon';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { StakeCard } from '../components/StakeCard';
import { SeatingTable } from '../components/SeatingTable';
import { Row } from '../components/List';
import { Toggle } from '../components/Controls';
import {
  defaultPlayerName,
  firstRoundRobinMatch,
  defaultTable,
  LAYOUT_INDEXES,
  LAYOUTS,
  layoutNames,
  tableValid,
  playersValid,
  ROUND_ROBIN_PLAYERS,
  type LayoutIndex,
} from '../domain/roundRobin';
import { setTarget } from '../domain/rules';
import { DEFAULT_STAKE, isStakeValid } from '../domain/stake';
import type { TeamId } from '../domain/types';
import { presetName, ruleChips } from '../format';
import { useStore } from '../store';
import { haptic } from '../telegram';
import { hasBackend, type PlayedWith } from '../api';
import { playerName } from '../api/shareModel';
import { PeoplePicker, SlotAvatar } from '../components/PeoplePicker';
import { usePeopleWithMe } from './NewMatchScreen';

const TARGETS = [301, 501, 1001];
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/**
 * Новая круговая: 4 игрока (без названий команд), до скольки играем, правила, первая пара (3 расклада),
 * кто сдаёт первым, расчёт. Правила, цель и расчёт задаются здесь один раз — на всю круговую.
 */
export function NewRoundRobinScreen() {
  const draft = useStore((s) => s.draft);
  const patchDraft = useStore((s) => s.patchDraft);
  const createRoundRobinMatch = useStore((s) => s.createRoundRobinMatch);
  const go = useStore((s) => s.go);
  const reset = useStore((s) => s.reset);
  const lastStake = useStore((s) => s.settings.lastStake);
  const [custom, setCustom] = useState(() => (draft ? !TARGETS.includes(draft.rules.target) : false));
  const people = usePeopleWithMe();

  // Черновик создаётся перед переходом сюда (startRoundRobinDraft). Его нет только после перезагрузки страницы.
  if (!draft?.roundRobin) return <Screen><TopBar title={tr('Новая круговая')} /></Screen>;

  const { rules, firstDealer } = draft;
  const { players, layout } = draft.roundRobin;
  const userIds = draft.roundRobin.userIds ?? [null, null, null, null];
  const byId = new Map(people.map((p) => [p.id, p]));
  const names = players.map((p, i) => p.trim() || tr(defaultPlayerName(i)));
  const pairs = layoutNames(names, layout);
  const isCustom = custom || !TARGETS.includes(rules.target);
  const stake = draft.stake ?? null;
  const unique = playersValid(names);
  const ready = rules.target > 0 && unique && (stake === null || isStakeValid(stake));
  const setRr = (patch: Partial<NonNullable<typeof draft.roundRobin>>) => patchDraft({ roundRobin: { ...draft.roundRobin!, ...patch } });
  // «С кем играл»: тап кладёт человека в первое пустое место; стёрли имя — место свободно.
  const pick = (p: PlayedWith) => {
    const slot = players.findIndex((n, i) => !n.trim() && (userIds[i] ?? null) === null);
    if (slot < 0) return;
    haptic.tap();
    setRr({ players: players.map((n, i) => (i === slot ? playerName(p) : n)), userIds: userIds.map((id, i) => (i === slot ? p.id : (id ?? null))) });
  };

  // «Порядок за столом»: стол должен подходить выбранной паре (после смены пары — посадка по умолчанию).
  const seatingDraft = draft.roundRobin.seating;
  const seating =
    seatingDraft && tableValid(LAYOUTS[layout]!, seatingDraft.table)
      ? seatingDraft
      : seatingDraft
        ? { table: defaultTable(layout), dealer: LAYOUTS[layout]![firstDealer][0] }
        : undefined;
  const toggleSeating = (on: boolean) => {
    haptic.tap();
    setRr({ seating: on ? { table: defaultTable(layout), dealer: LAYOUTS[layout]![firstDealer][0] } : undefined });
  };

  const start = () => {
    if (!ready) return;
    const id = createRoundRobinMatch(firstRoundRobinMatch(uid(), names, layout, firstDealer, rules, stake, userIds, seating));
    haptic.success();
    reset({ name: 'scoresheet', matchId: id });
  };

  return (
    <Screen footer={<PrimaryButton disabled={!ready} onClick={start}>{tr('Начать круговую')}</PrimaryButton>}>
      <TopBar title={tr('Новая круговая')} subtitle={tr('4 игрока, пары меняются')} />

      <div className="card card--pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {hasBackend() && <PeoplePicker people={people} chosen={userIds} onPick={pick} meId={people[0]?.id} />}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
          {Array.from({ length: ROUND_ROBIN_PLAYERS }, (_, i) => (
            <label key={i} className="label field">
              {tr(`Игрок ${i + 1}`)}
              <span className="player-slot">
                <SlotAvatar person={userIds[i] != null ? byId.get(userIds[i]!) : undefined} />
                <input
                  className={unique ? 'input input--strong' : 'input input--strong input--error'}
                  type="text"
                  maxLength={16}
                  placeholder={tr(defaultPlayerName(i))}
                  value={players[i] ?? ''}
                  onChange={(e) =>
                    setRr({
                      players: players.map((p, j) => (j === i ? e.target.value : p)),
                      userIds: userIds.map((id, j) => (j === i && !e.target.value.trim() ? null : (id ?? null))),
                    })
                  }
                />
              </span>
            </label>
          ))}
        </div>
        {unique ? (
          <span className="muted small">{tr('Названия пар соберутся из имён: «Вася·Петя»')}</span>
        ) : (
          <span className="small danger" role="alert">
            {tr('Имена игроков должны различаться')}
          </span>
        )}
      </div>

      <div className="label">{tr('Играем до')}</div>
      <SegmentedControl<number | 'custom'>
        label={tr('Играем до')}
        value={isCustom ? 'custom' : rules.target}
        options={[...TARGETS.map((n) => ({ value: n, label: String(n) })), { value: 'custom', label: tr('Своё') }]}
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
        <span className="muted small">{tr('Правила, цель и расчёт — одни на всю круговую')}</span>
      </div>

      <div className="label">{tr('Первая партия')}</div>
      <div className="card list" role="group" aria-label={tr('Первая партия')}>
        {LAYOUT_INDEXES.map((l: LayoutIndex) => {
          const n = layoutNames(names, l);
          return (
            <button key={l} type="button" className="list-row rr-pair" aria-pressed={layout === l} onClick={() => setRr({ layout: l })}>
              <span className="list-row__text">{`${n.A} — ${n.B}`}</span>
              {layout === l && (
                <span className="sheet__check">
                  <Icon name="check" size={20} />
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Без стола — как раньше: только пара, которая сдаёт первой. Со столом — первый сдающий выбирается на столе. */}
      {!seating && (
        <>
          <div className="label">{tr('Первыми сдают')}</div>
          <SegmentedControl<TeamId>
            label={tr('Первыми сдают')}
            value={firstDealer}
            options={[
              { value: 'A', label: pairs.A },
              { value: 'B', label: pairs.B },
            ]}
            onChange={(v) => patchDraft({ firstDealer: v })}
          />
        </>
      )}

      <div className="card list">
        <Row
          label="Порядок за столом"
          hint="кто где сидит и кто сдаёт первым — в записке будет имя сдающего"
          right={<Toggle label={tr('Порядок за столом')} on={seating !== undefined} onChange={toggleSeating} />}
        />
        {seating && <SeatingTable players={names} layout={layout} seating={seating} onChange={(next) => setRr({ seating: next })} />}
      </div>

      <StakeCard stake={stake} onChange={(next) => patchDraft({ stake: next })} initial={lastStake ?? DEFAULT_STAKE} target={rules.target} />
      {stake && (
        <span className="muted small center">{tr('В каждой партии каждый проигравший платит одному победителю — по половине суммы партии')}</span>
      )}
    </Screen>
  );
}
