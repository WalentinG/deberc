import { useEffect, useState } from 'react';
import { canWrite, useMatchRole } from '../api';
import { PrimaryButton } from '../components/Button';
import { Toggle } from '../components/Controls';
import { Icon } from '../components/Icon';
import { RoundRobinTerms } from '../components/RoundRobinBits';
import { Screen, TopBar } from '../components/Screen';
import { SeatingTable } from '../components/SeatingTable';
import { SegmentedControl } from '../components/SegmentedControl';
import { StakeCard } from '../components/StakeCard';
import { editedFields, matchEditOf, withEdit } from '../domain/matchSettings';
import { setTarget, validateStart } from '../domain/rules';
import { computeMatch } from '../domain/scoring';
import { DEFAULT_STAKE, isStakeValid, settlement } from '../domain/stake';
import type { Match, TeamId } from '../domain/types';
import { presetName, ruleChips, settlementText } from '../format';
import { tr } from '../i18n';
import { useStore } from '../store';
import { haptic } from '../telegram';

const TARGETS = [301, 501, 1001];

/**
 * Настройки партии (значок в записке): цель, правила, кто сдаёт первым, начальный счёт, расчёт.
 * Можно и в законченной партии — записка, итог и расчёт пересчитаются из сдач (превью внизу).
 * Серия: правка касается только этой партии. Круговая: правила общие — только посмотреть;
 * кто сдаёт — в этой партии, расчёт — во всех партиях круговой.
 */
export function MatchSettingsScreen({ matchId }: { matchId: string }) {
  const match = useStore((s) => s.matches.find((m) => m.id === matchId));
  const stored = useStore((s) => (s.matchEdit?.matchId === matchId ? s.matchEdit : null));
  const startMatchEdit = useStore((s) => s.startMatchEdit);
  const patch = useStore((s) => s.patchMatchEdit);
  const apply = useStore((s) => s.applyMatchSettings);
  const lastStake = useStore((s) => s.settings.lastStake);
  const go = useStore((s) => s.go);
  const back = useStore((s) => s.back);
  const writable = canWrite(useMatchRole(match));
  // Черновик правки живёт в сторе: экран правил открывается поверх и пишет туда же.
  useEffect(() => {
    if (match && !stored) startMatchEdit(matchId);
  }, [match, stored, matchId, startMatchEdit]);
  const edit = stored ?? (match ? matchEditOf(match) : null);
  const [custom, setCustom] = useState(() => (match ? !TARGETS.includes(match.rules.target) : false));

  if (!match || !edit) {
    return (
      <Screen>
        <TopBar title={tr('Настройки партии')} />
        <div className="muted center">{tr('Партия не найдена')}</div>
      </Screen>
    );
  }

  const rr = match.roundRobin;
  const rules = rr ? match.rules : edit.rules;
  const isCustom = custom || !TARGETS.includes(rules.target);
  const startErrors = validateStart(edit.start, rules.target);
  const valid = rules.target > 0 && startErrors.length === 0 && (edit.stake === null || isStakeValid(edit.stake));
  const changed = editedFields(match, edit).length > 0;
  const teamName = (t: TeamId) => match.teams[t].name;

  const save = () => {
    apply(edit);
    haptic.success();
    back();
  };

  return (
    <Screen
      footer={
        writable ? (
          <PrimaryButton disabled={!valid || !changed} onClick={save}>
            {tr('Сохранить')}
          </PrimaryButton>
        ) : null
      }
    >
      <TopBar title={tr('Настройки партии')} subtitle={`${teamName('A')} — ${teamName('B')}`} />
      <fieldset className="plain-fieldset" disabled={!writable}>
        {rr ? (
          <>
            <div className="muted small">{tr('Правила и цель — одни на всю круговую, здесь их не меняют.')}</div>
            <RoundRobinTerms summary={{ rules: match.rules, stake: null }} rulesOnly />
          </>
        ) : (
          <>
            <div className="label">{tr('Играем до')}</div>
            <SegmentedControl<number | 'custom'>
              label={tr('Играем до')}
              value={isCustom ? 'custom' : rules.target}
              options={[...TARGETS.map((n) => ({ value: n, label: String(n) })), { value: 'custom', label: tr('Своё') }]}
              onChange={(v) => {
                setCustom(v === 'custom');
                if (v !== 'custom') patch({ rules: setTarget(rules, v) });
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
                onChange={(e) => patch({ rules: setTarget(rules, Number(e.target.value.replace(/\D/g, '').slice(0, 4))) })}
              />
            )}
          </>
        )}

        <div className="card form-list">
          {!rr && (
            <button className="form-row form-row--button" aria-label={tr('Изменить правила')} onClick={() => go({ name: 'rules', scope: 'match' })}>
              <span className="form-row__text">
                <span>{tr('Правила')}</span>
                <span className="form-row__sub">{ruleChips(rules).join(' · ')}</span>
              </span>
              <span className="form-row__value">
                {presetName(rules)}
                <Icon name="chevron" size={16} />
              </span>
            </button>
          )}
          {rr ? (
            <div className="form-row form-row--stack">
              <span className="form-row__text">
                <span>{tr('Первым сдаёт')}</span>
                <span className="form-row__sub">{tr('посадка — как в начале партии; дальше по часовой')}</span>
              </span>
              {/* Стол как при создании круговой: посадку не меняем, нажатием выбираем, кто сдаёт первым. */}
              <SeatingTable
                players={rr.players}
                pairA={rr.seats.A}
                fixed
                seating={{
                  table: rr.table ?? [rr.seats.A[0], rr.seats.B[0], rr.seats.A[1], rr.seats.B[1]],
                  dealer: edit.dealer ?? rr.seats[edit.firstDealer][0],
                }}
                onChange={(next) => patch({ dealer: next.dealer })}
              />
            </div>
          ) : match.seating ? (
            <div className="form-row form-row--stack">
              <span className="form-row__text">
                <span>{tr('Первым сдаёт')}</span>
                <span className="form-row__sub">{tr('посадка — как в начале партии; дальше по часовой')}</span>
              </span>
              <SeatingTable
                players={[...match.teams.A.players, ...match.teams.B.players]}
                pairA={[0, 1]}
                fixed
                seating={{ table: match.seating.table, dealer: edit.dealer ?? match.seating.dealer }}
                onChange={(next) => patch({ dealer: next.dealer })}
              />
            </div>
          ) : (
            <div className="form-row">
              <span className="form-row__text">
                <span>{tr('Первыми сдают')}</span>
                <span className="form-row__sub">{tr('дальше по очереди')}</span>
              </span>
              <SegmentedControl<TeamId>
                compact
                label={tr('Первыми сдают')}
                value={edit.firstDealer}
                options={[
                  { value: 'A', label: teamName('A') },
                  { value: 'B', label: teamName('B') },
                ]}
                onChange={(v) => patch({ firstDealer: v })}
              />
            </div>
          )}
          {!rr && (
            <div className="form-row form-row--stack">
              <span className="row-flex between" style={{ gap: 12 }}>
                <span className="form-row__text">
                  <span>{tr('Начальный счёт')}</span>
                  <span className="form-row__sub">{tr('Продолжить партию с бумаги')}</span>
                </span>
                <Toggle label={tr('Начальный счёт')} on={!!edit.start} onChange={(on) => patch({ start: on ? { A: 0, B: 0 } : null })} />
              </span>
              {edit.start && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                  {(['A', 'B'] as const).map((t) => (
                    <label key={t} className="label field">
                      {teamName(t)}
                      <input
                        className={edit.start![t] >= rules.target ? 'input input--strong input--error' : 'input input--strong'}
                        aria-invalid={edit.start![t] >= rules.target}
                        type="text"
                        inputMode="numeric"
                        aria-label={tr(`Начальный счёт «${teamName(t)}»`)}
                        placeholder="0"
                        value={edit.start![t] || ''}
                        onChange={(e) => patch({ start: { ...edit.start!, [t]: Number(e.target.value.replace(/\D/g, '').slice(0, 4)) } })}
                      />
                    </label>
                  ))}
                </div>
              )}
              {startErrors.length > 0 && (
                <div className="small danger" role="alert">
                  {startErrors.map(tr).join('. ')}
                </div>
              )}
            </div>
          )}
        </div>

        {rr && <div className="muted small">{tr('Расчёт — общий для круговой: изменится во всех её партиях.')}</div>}
        <StakeCard stake={edit.stake} onChange={(stake) => patch({ stake })} initial={lastStake ?? DEFAULT_STAKE} target={rules.target} />
      </fieldset>

      {changed && valid && <Preview match={match} next={withEdit(match, edit)} />}
    </Screen>
  );
}

/** Что станет после сохранения: счёт, победитель, расчёт — было → станет. */
function Preview({ match, next }: { match: Match; next: Match }) {
  const before = computeMatch(match);
  const after = computeMatch(next);
  const score = (s: typeof before) => `${s.totals.A} : ${s.totals.B}`;
  const who = (s: typeof before) => (s.winner ? tr(`победа «${match.teams[s.winner].name}»`) : tr('победителя нет'));
  const money = (m: Match, s: typeof before) => {
    const settled = m.stake ? settlement(m, s) : null;
    return settled && m.stake ? settlementText(settled, m.stake, m.teams).main : tr('без расчёта');
  };
  const reopened = match.finishedAt !== null && next.finishedAt === null;
  return (
    <div className="card card--pad match-preview" role="status" aria-label={tr('После сохранения')}>
      <div className="label">{tr('После сохранения')}</div>
      <div>
        {score(before)} → <b>{score(after)}</b>
      </div>
      <div className="muted small">
        {who(before)} → {who(after)}
      </div>
      {(match.stake || next.stake) && (
        <div className="muted small">
          {money(match, before)} → {money(next, after)}
        </div>
      )}
      {reopened && <div className="small danger">{tr('Победителя по новым правилам нет — партия продолжится.')}</div>}
    </div>
  );
}
