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
import { hasBackend, usePeople, type PlayedWith } from '../api';
import { PeoplePicker, SlotAvatar } from '../components/PeoplePicker';
import { JoinByQr } from '../components/JoinByQr';
import { playerName } from '../api/shareModel';
import type { Team } from '../domain/types';
import { SeatingTable } from '../components/SeatingTable';
import { defaultTable, pairName } from '../domain/roundRobin';

const TARGETS = [301, 501, 1001];

/** 02 · Новая партия: названия команд (без игроков), до скольки играем, правила, начальный счёт, кто сдаёт первым, расчёт, серия. */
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
  // Игроками — названия пар из имён («Вася·Петя»), пустое имя — «Игрок N».
  const playersMode = draft?.playersMode ?? false;
  const seatNames = [0, 1, 2, 3].map((i) => draft?.players?.names[i]?.trim() || tr(`Игрок ${i + 1}`));
  const names: [string, string] = !draft
    ? ['', '']
    : playersMode
      ? [pairName(seatNames, [0, 1]), pairName(seatNames, [2, 3])]
      : [draft.names.A.trim() || tr('Мы'), draft.names.B.trim() || tr('Вы')];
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

  // Игроки за столом (только с сервером): имена и, если выбраны по аватарке, их аккаунты.
  const players = draft.players;
  // Посадка (только игроками): по умолчанию — пары напротив, первым сдаёт «Игрок 1».
  const seating = draft.seating ?? { table: defaultTable(0), dealer: 0 };
  const team = (t: TeamId): Team => {
    const out: Team = { name: teamName(t), players: ['', ''] };
    if (playersMode) {
      const at = t === 'A' ? 0 : 2;
      out.players = [seatNames[at]!, seatNames[at + 1]!];
      return out;
    }
    if (!players) return out;
    const at = t === 'A' ? 0 : 2;
    out.players = [players.names[at]?.trim() ?? '', players.names[at + 1]?.trim() ?? ''];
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
      playersMode ? (seating.dealer < 2 ? 'A' : 'B') : firstDealer,
      draft.start ?? null,
      stake,
      choice.start,
      playersMode ? seating : null,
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

      {/* Как вписать партию: названиями команд или игроками (тогда пары 1·2 против 3·4 и обязательно — кто где сидит). */}
      <SegmentedControl<'teams' | 'players'>
        label={tr('Как вписать')}
        value={playersMode ? 'players' : 'teams'}
        options={[
          { value: 'teams', label: tr('Команды') },
          { value: 'players', label: tr('Игроки') },
        ]}
        onChange={(v) => patchDraft({ playersMode: v === 'players' })}
      />

      {playersMode ? (
        <>
          <div className="card pair-names" role="group" aria-label={tr('Игроки')}>
            {(['A', 'B'] as const).map((t) => (
              <div key={t} className="pair-names__field">
                <span className="pair-names__label">
                  {tr('Пара ')}
                  {t === 'A' ? 1 : 2}
                </span>
                <span className="pair-players">
                  {[0, 1].map((k) => {
                    const i = (t === 'A' ? 0 : 2) + k;
                    return (
                      <input
                        key={i}
                        className="pair-names__input"
                        type="text"
                        maxLength={16}
                        aria-label={tr(`Игрок ${i + 1}`)}
                        placeholder={tr(`Игрок ${i + 1}`)}
                        value={draft.players?.names[i] ?? ''}
                        onChange={(e) => {
                          const cur = draft.players ?? {
                            names: ['', '', '', ''],
                            userIds: [null, null, null, null],
                          };
                          patchDraft({
                            players: {
                              ...cur,
                              names: cur.names.map((n, j) => (j === i ? e.target.value : n)),
                            },
                          });
                        }}
                      />
                    );
                  })}
                </span>
              </div>
            ))}
          </div>
          <div className="card card--pad" role="group" aria-label={tr('Порядок за столом')}>
            <SeatingTable players={seatNames} layout={0} seating={seating} onChange={(next) => patchDraft({ seating: next })} />
          </div>
        </>
      ) : (
        <>
          {/* Обе пары — в одной карточке, через тонкую черту. */}
          <div className="card pair-names">
            {(['A', 'B'] as const).map((t) => (
              <label key={t} className="pair-names__field">
                <span className="pair-names__label">
                  {tr('Команда ')}
                  {t === 'A' ? 1 : 2}
                </span>
                <input
                  className="pair-names__input"
                  type="text"
                  maxLength={12}
                  placeholder={t === 'A' ? tr('Мы') : tr('Вы')}
                  value={draft.names[t]}
                  onChange={(e) =>
                    patchDraft({
                      names: { ...draft.names, [t]: e.target.value },
                    })
                  }
                />
              </label>
            ))}
          </div>

          {hasBackend() && <TablePlayers players={players} onChange={(next) => patchDraft({ players: next })} teamName={teamName} />}
        </>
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

        {!playersMode && (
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

type Players = NonNullable<NonNullable<ReturnType<typeof useStore.getState>['draft']>['players']>;
const EMPTY_PLAYERS: Players = {
  names: ['', '', '', ''],
  userIds: [null, null, null, null],
};

/**
 * «За столом»: ряд аватарок «С кем играл» (и «Я») — тап кладёт человека в свободное место; имя можно поправить.
 * Игроки с аккаунтом получат доступ редактора к партии. Без кэша «С кем играл» и без выбранных — карточки нет.
 */
function TablePlayers({ players, onChange, teamName }: { players: Players | undefined; onChange: (p: Players) => void; teamName: (t: TeamId) => string }) {
  const people = usePeopleWithMe();
  if (people.length === 0 && !players) return null;
  // «Я» — первым в ряду (usePeopleWithMe), только если есть с кем играть.
  const cur = players ?? EMPTY_PLAYERS;
  const byId = new Map(people.map((p) => [p.id, p]));
  const pick = (p: PlayedWith) => {
    const slot = cur.names.findIndex((n, i) => !n.trim() && cur.userIds[i] === null);
    if (slot < 0) return;
    haptic.tap();
    onChange({
      names: cur.names.map((n, i) => (i === slot ? playerName(p) : n)),
      userIds: cur.userIds.map((id, i) => (i === slot ? p.id : id)),
    });
  };
  const edit = (i: number, name: string) =>
    onChange({
      names: cur.names.map((n, j) => (j === i ? name : n)),
      // Стёрли имя — место свободно (и аккаунт не привязан).
      userIds: cur.userIds.map((id, j) => (j === i && !name.trim() ? null : id)),
    });
  return (
    <div className="card card--pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }} role="group" aria-label={tr('За столом')}>
      <span className="row-flex between">
        <b>{tr('За столом')}</b>
        <span className="muted small">{tr('необязательно')}</span>
      </span>
      <PeoplePicker people={people} chosen={cur.userIds} onPick={pick} meId={people[0]?.id} />
      <div className="player-slots">
        {[0, 1, 2, 3].map((i) => {
          const t: TeamId = i < 2 ? 'A' : 'B';
          const person = cur.userIds[i] !== null ? byId.get(cur.userIds[i]!) : undefined;
          return (
            <label key={i} className="label field">
              {tr(`${teamName(t)}: игрок ${(i % 2) + 1}`)}
              <span className="player-slot">
                <SlotAvatar person={person} />
                <input
                  className="input"
                  type="text"
                  maxLength={16}
                  aria-label={tr(`${teamName(t)}: игрок ${(i % 2) + 1}`)}
                  placeholder={tr('имя')}
                  value={cur.names[i] ?? ''}
                  onChange={(e) => edit(i, e.target.value)}
                />
              </span>
            </label>
          );
        })}
      </div>
      <span className="muted small">{tr('Игроки с аккаунтом получат доступ к записке — смогут записывать сдачи')}</span>
    </div>
  );
}

/** «С кем играл» и первым — я сам (тоже сижу за столом). */
export function usePeopleWithMe(): PlayedWith[] {
  const people = usePeople();
  const me = useStore((s) => s.account.profile);
  if (!me || people.length === 0) return people;
  return [
    {
      id: me.id,
      firstName: me.firstName,
      lastName: me.lastName,
      username: me.username,
      photoUrl: me.photoUrl,
      lastPlayedAt: null,
    },
    ...people,
  ];
}
