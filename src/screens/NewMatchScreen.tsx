import { tr } from '../i18n';
import { useState } from 'react';
import { LinkButton, PrimaryButton } from '../components/Button';
import { Badge } from '../components/Chip';
import { Toggle } from '../components/Controls';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { StakeCard } from '../components/StakeCard';
import { setTarget, validateStart } from '../domain/rules';
import { resolveSeriesPrefs, seriesToContinue } from '../domain/series';
import { DEFAULT_STAKE, isStakeValid } from '../domain/stake';
import type { TeamId } from '../domain/types';
import { presetName, ruleChips } from '../format';
import { splitPlayers, useStore } from '../store';
import { haptic } from '../telegram';

const TARGETS = [301, 501, 1001];

/** 02 · Новая партия: команды, до скольки играем, правила, начальный счёт, кто сдаёт первым, расчёт. */
export function NewMatchScreen() {
  const draft = useStore((s) => s.draft);
  const patchDraft = useStore((s) => s.patchDraft);
  const createMatch = useStore((s) => s.createMatch);
  const go = useStore((s) => s.go);
  const reset = useStore((s) => s.reset);
  const lastStake = useStore((s) => s.settings.lastStake);
  const matches = useStore((s) => s.matches);
  const seriesPrefs = resolveSeriesPrefs(useStore((s) => s.settings));
  // «Своё» — цель не из списка; тогда показываем поле для числа.
  const [custom, setCustom] = useState(() => (draft ? !TARGETS.includes(draft.rules.target) : false));

  // Черновик создаётся перед переходом сюда (startDraft). Его нет только после перезагрузки страницы.
  if (!draft) return <Screen><TopBar title={tr("Новая партия")} /></Screen>;

  const { names, players, rules, firstDealer } = draft;
  const teamName = (t: TeamId) => names[t].trim() || tr(t === 'A' ? 'Мы' : 'Вы');

  const startErrors = validateStart(draft.start, rules.target);
  const stake = draft.stake ?? null;
  // Расчёт включили, но ставку стёрли — начинать с таким нельзя.
  const ready = rules.target > 0 && startErrors.length === 0 && (stake === null || isStakeValid(stake));

  // Серия: есть незакрытая серия тех же пар (или это реванш) — предлагаем продолжить; тумблер включён, пока не выключат.
  // Серии выключены в настройках — партия всегда сама по себе, тумблера нет.
  // Положение тумблера по умолчанию — настройка «Реванш продолжает серию».
  const seriesLink = seriesPrefs.enabled
    ? seriesToContinue(matches, [teamName('A'), teamName('B')], Date.now(), draft.rematchOf, seriesPrefs.idleMs)
    : null;
  const continueSeries = draft.continueSeries ?? seriesPrefs.rematch;

  const start = () => {
    if (!ready) return;
    const id = createMatch(
      {
        A: { name: teamName('A'), players: splitPlayers(players.A) },
        B: { name: teamName('B'), players: splitPlayers(players.B) },
      },
      { ...rules },
      firstDealer,
      draft.start ?? null,
      stake,
      continueSeries ? seriesLink : null,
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
                value={names[t]}
                onChange={(e) => patchDraft({ names: { ...names, [t]: e.target.value } })}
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

      {seriesLink && (
        <div className="card card--pad row-flex between">
          <span>
            {tr("Продолжить серию")}
            <span className="muted small" style={{ display: 'block' }}>
              {tr("Общий счёт по партиям и общий расчёт для этих пар")}
            </span>
          </span>
          <Toggle label={tr("Продолжить серию")} on={continueSeries} onChange={(on) => patchDraft({ continueSeries: on })} />
        </div>
      )}

      <div className="label">{tr("Играем до")}</div>
      <SegmentedControl<number | 'custom'>
        label={tr("Играем до")}
        value={custom ? 'custom' : rules.target}
        options={[...TARGETS.map((n) => ({ value: n, label: String(n) })), { value: 'custom', label: tr('Своё') }]}
        onChange={(v) => {
          setCustom(v === 'custom');
          if (v !== 'custom') patchDraft({ rules: setTarget(rules, v) });
        }}
      />
      {custom && (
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
    </Screen>
  );
}
