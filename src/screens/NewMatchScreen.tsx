import { tr } from '../i18n';
import { useEffect, useState } from 'react';
import { PrimaryButton } from '../components/Button';
import { Icon } from '../components/Icon';
import { Toggle } from '../components/Controls';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { SeriesCard } from '../components/SeriesCard';
import { StakeCard } from '../components/StakeCard';
import { setTarget, validateStart } from '../domain/rules';
import { resolveSeriesPrefs, seriesCandidate, seriesChoice, seriesPrefill } from '../domain/series';
import { DEFAULT_STAKE, isStakeValid } from '../domain/stake';
import type { TeamId } from '../domain/types';
import { presetName, ruleChips } from '../format';
import { useStore } from '../store';
import { haptic } from '../telegram';
import { hasBackend } from '../api';
import { PlayersCard } from '../components/PlayersCard';
import { JoinByQr } from '../components/JoinByQr';
import type { Team } from '../domain/types';
import { SeatingTable } from '../components/SeatingTable';
import { defaultTable, pairName } from '../domain/roundRobin';

const TARGETS = [301, 501, 1001];

/** 02 · Новая партия: игроки и названия пар (одна карточка), до скольки играем, правила, начальный счёт, кто сдаёт первым, расчёт, серия. */
export function NewMatchScreen() {
  const draft = useStore((s) => s.draft);
  const patchDraft = useStore((s) => s.patchDraft);
  const createMatch = useStore((s) => s.createMatch);
  const closeSeries = useStore((s) => s.closeSeries);
  const go = useStore((s) => s.go);
  const reset = useStore((s) => s.reset);
  const lastStake = useStore((s) => s.settings.lastStake);
  const matches = useStore((s) => s.matches);
  const seriesPrefs = resolveSeriesPrefs(useStore((s) => s.settings));
  // «Своё» — цель не из списка; тогда показываем поле для числа.
  const [custom, setCustom] = useState(() => (draft ? !TARGETS.includes(draft.rules.target) : false));

  // Серия: есть что продолжать (реванш, открытая серия тех же пар, только что сыгранная партия тех же пар) —
  // тумблер «Серия» включён сам и подставлены правила, цель и расчёт прошлой партии. Нечего — выключен; включили — новая серия.
  // Серии выключены в настройках — карточки нет. Решает домен: seriesCandidate / seriesChoice.
  // Игроки — в одной карточке с названиями пар. В паре вписан хоть кто-то, а название не трогали — оно собирается
  // из имён («Вася·Петя», пустое место — «Игрок N»); никого — «Мы» / «Вы». Своё название пары всегда главнее.
  const typed = [0, 1, 2, 3].map((i) => draft?.players?.names[i]?.trim() ?? '');
  const seatNames = typed.map((n, i) => n || tr(`Игрок ${i + 1}`));
  const allSeated = typed.every(Boolean);
  const defaults = { A: tr('Мы'), B: tr('Вы') };
  const pairHas = (t: TeamId) => Boolean(t === 'A' ? typed[0] || typed[1] : typed[2] || typed[3]);
  const ownName = (t: TeamId) => {
    const own = draft?.names[t].trim() ?? '';
    return own && !(pairHas(t) && own === defaults[t]) ? own : '';
  };
  const nameOf = (t: TeamId) => ownName(t) || (pairHas(t) ? pairName(seatNames, t === 'A' ? [0, 1] : [2, 3]) : defaults[t]);
  const names: [string, string] = !draft ? ['', ''] : [nameOf('A'), nameOf('B')];
  const candidate = draft ? seriesCandidate(matches, names, Date.now(), seriesPrefs, draft.rematchOf) : null;
  const choice = seriesChoice(candidate, draft?.series, seriesPrefs);
  const prefillFrom = choice.on && choice.mode === 'continue' && candidate ? candidate.from : null;
  useEffect(() => {
    // Реванш уже взял всё у прошлой партии; подставляем один раз на каждую продолжаемую партию — правки не затираем.
    if (!draft || !prefillFrom || draft.prefilledFrom === prefillFrom.id) return;
    if (draft.rematchOf === prefillFrom.id) patchDraft({ prefilledFrom: prefillFrom.id });
    else
      patchDraft({
        ...seriesPrefill({ from: prefillFrom }),
        prefilledFrom: prefillFrom.id,
      });
  }, [draft, prefillFrom, patchDraft]);

  // Черновик создаётся перед переходом сюда (startDraft). Его нет только после перезагрузки страницы.
  if (!draft)
    return (
      <Screen>
        <TopBar title={tr('Новая партия')} />
      </Screen>
    );

  const { rules, firstDealer } = draft;
  const teamName = (t: TeamId) => names[t === 'A' ? 0 : 1];
  const isCustom = custom || !TARGETS.includes(rules.target);

  const startErrors = validateStart(draft.start, rules.target);
  const stake = draft.stake ?? null;
  // Расчёт включили, но ставку стёрли — начинать с таким нельзя.
  const ready = rules.target > 0 && startErrors.length === 0 && (stake === null || isStakeValid(stake));

  const players = draft.players ?? { names: ['', '', '', ''], userIds: [null, null, null, null] };
  // Посадка — когда вписаны все четверо: по умолчанию пары напротив, первым сдаёт «Игрок 1».
  const seating = draft.seating ?? { table: defaultTable(0), dealer: 0 };
  const team = (t: TeamId): Team => {
    const at = t === 'A' ? 0 : 2;
    const out: Team = { name: teamName(t), players: [typed[at]!, typed[at + 1]!] };
    const ids: [number | null, number | null] = [players.userIds[at] ?? null, players.userIds[at + 1] ?? null];
    if (ids.some((id) => id !== null)) out.userIds = ids;
    return out;
  };

  const start = () => {
    if (!ready) return;
    // «начать новую серию» вместо открытой серии тех же пар — та закончена: в неё больше никто не встанет.
    if (choice.start?.kind === 'new' && candidate?.link.kind === 'join') closeSeries(candidate.link.seriesId);
    const id = createMatch(
      { A: team('A'), B: team('B') },
      { ...rules },
      allSeated ? (seating.dealer < 2 ? 'A' : 'B') : firstDealer,
      draft.start ?? null,
      stake,
      choice.start,
      allSeated ? seating : null,
    );
    haptic.success();
    reset({ name: 'scoresheet', matchId: id });
  };

  return (
    <Screen
      footer={
        <PrimaryButton disabled={!ready} onClick={start}>
          {tr('Начать партию')}
        </PrimaryButton>
      }
    >
      <TopBar title={tr('Новая партия')} />

      {/* Игроки и названия пар — одной карточкой; стол с посадкой — когда вписаны все четверо. */}
      <PlayersCard
        names={players.names}
        userIds={players.userIds}
        onChange={(n, ids) => patchDraft({ players: { names: n, userIds: ids } })}
        teams={{
          values: [ownName('A') ? draft.names.A : pairHas('A') ? '' : draft.names.A, ownName('B') ? draft.names.B : pairHas('B') ? '' : draft.names.B],
          placeholders: [pairHas('A') ? nameOf('A') : defaults.A, pairHas('B') ? nameOf('B') : defaults.B],
          onChange: (t, v) => patchDraft({ names: { ...draft.names, [t === 0 ? 'A' : 'B']: v } }),
        }}
      />
      {hasBackend() && players.userIds.some((id) => id !== null) && (
        <span className="muted small">{tr('Игроки с аккаунтом получат доступ к записке — смогут записывать сдачи')}</span>
      )}
      {allSeated && (
        <div className="card card--pad" role="group" aria-label={tr('Порядок за столом')}>
          <SeatingTable players={seatNames} layout={0} seating={seating} onChange={(next) => patchDraft({ seating: next })} />
        </div>
      )}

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
          onChange={(e) =>
            patchDraft({
              rules: setTarget(rules, Number(e.target.value.replace(/\D/g, '').slice(0, 4))),
            })
          }
        />
      )}

      {/* Правила, кто сдаёт первым и начальный счёт — одним списком, как в настройках. */}
      <div className="card form-list">
        <button className="form-row form-row--button" aria-label={tr('Изменить правила')} onClick={() => go({ name: 'rules', scope: 'draft' })}>
          <span className="form-row__text">
            <span>{tr('Правила')}</span>
            <span className="form-row__sub">{ruleChips(rules).join(' · ')}</span>
          </span>
          <span className="form-row__value">
            {presetName(rules)}
            <Icon name="chevron" size={16} />
          </span>
        </button>

        {!allSeated && (
          <div className="form-row">
            <span className="form-row__text">
              <span>{tr('Первыми сдают')}</span>
              <span className="form-row__sub">{tr('дальше по очереди')}</span>
            </span>
            <SegmentedControl<TeamId>
              compact
              label={tr('Первыми сдают')}
              value={firstDealer}
              options={[
                { value: 'A', label: teamName('A') },
                { value: 'B', label: teamName('B') },
              ]}
              onChange={(v) => patchDraft({ firstDealer: v })}
            />
          </div>
        )}

        <div className="form-row form-row--stack">
          <span className="row-flex between" style={{ gap: 12 }}>
            <span className="form-row__text">
              <span>{tr('Начальный счёт')}</span>
              <span className="form-row__sub">{tr('Продолжить партию с бумаги')}</span>
            </span>
            <Toggle label={tr('Начальный счёт')} on={!!draft.start} onChange={(on) => patchDraft({ start: on ? { A: 0, B: 0 } : null })} />
          </span>
          {draft.start && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 8,
              }}
            >
              {(['A', 'B'] as const).map((t) => (
                <label key={t} className="label field">
                  {teamName(t)}
                  <input
                    className={draft.start![t] >= rules.target ? 'input input--strong input--error' : 'input input--strong'}
                    aria-invalid={draft.start![t] >= rules.target}
                    type="text"
                    inputMode="numeric"
                    aria-label={tr(`Начальный счёт «${teamName(t)}»`)}
                    placeholder="0"
                    value={draft.start![t] || ''}
                    onChange={(e) =>
                      patchDraft({
                        start: {
                          ...draft.start!,
                          [t]: Number(e.target.value.replace(/\D/g, '').slice(0, 4)),
                        },
                      })
                    }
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
      </div>

      <StakeCard stake={stake} onChange={(next) => patchDraft({ stake: next })} initial={lastStake ?? DEFAULT_STAKE} target={rules.target} />

      {seriesPrefs.enabled && <SeriesCard candidate={candidate} choice={choice} draft={draft.series} onChange={(series) => patchDraft({ series })} />}

      {hasBackend() && <JoinByQr />}
    </Screen>
  );
}
