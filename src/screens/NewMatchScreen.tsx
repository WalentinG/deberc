import { tr } from '../i18n';
import { useEffect, useState } from 'react';
import { LinkButton, PrimaryButton } from '../components/Button';
import { Badge } from '../components/Chip';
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
import { splitPlayers, useStore } from '../store';
import { haptic } from '../telegram';

const TARGETS = [301, 501, 1001];

/** 02 · Новая партия: команды, до скольки играем, правила, начальный счёт, кто сдаёт первым, расчёт, серия. */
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
  const names: [string, string] = draft
    ? [draft.names.A.trim() || tr('Мы'), draft.names.B.trim() || tr('Вы')]
    : ['', ''];
  const candidate = draft ? seriesCandidate(matches, names, Date.now(), seriesPrefs, draft.rematchOf) : null;
  const choice = seriesChoice(candidate, draft?.series, seriesPrefs);
  const prefillFrom = choice.on && choice.mode === 'continue' && candidate ? candidate.from : null;
  useEffect(() => {
    // Реванш уже взял всё у прошлой партии; подставляем один раз на каждую продолжаемую партию — правки не затираем.
    if (!draft || !prefillFrom || draft.prefilledFrom === prefillFrom.id) return;
    if (draft.rematchOf === prefillFrom.id) patchDraft({ prefilledFrom: prefillFrom.id });
    else patchDraft({ ...seriesPrefill({ from: prefillFrom }), prefilledFrom: prefillFrom.id });
  }, [draft, prefillFrom, patchDraft]);

  // Черновик создаётся перед переходом сюда (startDraft). Его нет только после перезагрузки страницы.
  if (!draft) return <Screen><TopBar title={tr("Новая партия")} /></Screen>;

  const { players, rules, firstDealer } = draft;
  const teamName = (t: TeamId) => names[t === 'A' ? 0 : 1];
  const isCustom = custom || !TARGETS.includes(rules.target);

  const startErrors = validateStart(draft.start, rules.target);
  const stake = draft.stake ?? null;
  // Расчёт включили, но ставку стёрли — начинать с таким нельзя.
  const ready = rules.target > 0 && startErrors.length === 0 && (stake === null || isStakeValid(stake));

  const start = () => {
    if (!ready) return;
    // «Начать новую» вместо открытой серии тех же пар — та закончена: в неё больше никто не встанет.
    if (choice.start?.kind === 'new' && candidate?.link.kind === 'join') closeSeries(candidate.link.seriesId);
    const id = createMatch(
      {
        A: { name: teamName('A'), players: splitPlayers(players.A) },
        B: { name: teamName('B'), players: splitPlayers(players.B) },
      },
      { ...rules },
      firstDealer,
      draft.start ?? null,
      stake,
      choice.start,
      choice.save,
    );
    haptic.success();
    reset({ name: 'scoresheet', matchId: id });
  };

  return (
    <Screen footer={<PrimaryButton disabled={!ready} onClick={start}>{tr("Начать партию")}</PrimaryButton>}>
      <TopBar title={tr("Новая партия")} />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        {(['A', 'B'] as const).map((t) => (
          <div key={t} className="card card--pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label className="label field">
              {tr("Команда ")}{t === 'A' ? 1 : 2}
              <input
                className="input input--strong"
                type="text"
                maxLength={12}
                value={draft.names[t]}
                onChange={(e) => patchDraft({ names: { ...draft.names, [t]: e.target.value } })}
              />
            </label>
            <label className="label field">
              {tr("Игроки (необязательно)")}
              <input
                className="input"
                type="text"
                placeholder={tr("Имена через запятую")}
                value={players[t]}
                onChange={(e) => patchDraft({ players: { ...players, [t]: e.target.value } })}
              />
            </label>
          </div>
        ))}
      </div>

      <div className="label">{tr("Играем до")}</div>
      <SegmentedControl<number | 'custom'>
        label={tr("Играем до")}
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
          aria-label={tr("Своя цель партии")}
          placeholder={tr("Например, 751")}
          value={rules.target || ''}
          onChange={(e) => patchDraft({ rules: setTarget(rules, Number(e.target.value.replace(/\D/g, '').slice(0, 4))) })}
        />
      )}

      <div className="card card--pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span className="row-flex between">
          <b>{tr("Правила: ")}{presetName(rules)}</b>
          <LinkButton small onClick={() => go({ name: 'rules', scope: 'draft' })}>
            {tr("Изменить ›")}
          </LinkButton>
        </span>
        <div className="row-flex wrap" style={{ gap: 6 }}>
          {ruleChips(rules).map((c) => (
            <Badge key={c} tone="plain">
              {c}
            </Badge>
          ))}
        </div>
      </div>

      <div className="card card--pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span className="row-flex between">
          <span>
            {tr("Начальный счёт")}
            <span className="muted small" style={{ display: 'block' }}>
              {tr("Продолжить партию с бумаги")}
            </span>
          </span>
          <Toggle
            label={tr("Начальный счёт")}
            on={!!draft.start}
            onChange={(on) => patchDraft({ start: on ? { A: 0, B: 0 } : null })}
          />
        </span>
        {draft.start && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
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
                    patchDraft({ start: { ...draft.start!, [t]: Number(e.target.value.replace(/\D/g, '').slice(0, 4)) } })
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

      <div className="label">{tr("Первыми сдают")}</div>
      <SegmentedControl<TeamId>
        label={tr("Первыми сдают")}
        value={firstDealer}
        options={[
          { value: 'A', label: teamName('A') },
          { value: 'B', label: teamName('B') },
        ]}
        onChange={(v) => patchDraft({ firstDealer: v })}
      />

      <StakeCard stake={stake} onChange={(next) => patchDraft({ stake: next })} initial={lastStake ?? DEFAULT_STAKE} target={rules.target} />

      {seriesPrefs.enabled && (
        <SeriesCard candidate={candidate} choice={choice} draft={draft.series} onChange={(series) => patchDraft({ series })} />
      )}
    </Screen>
  );
}
