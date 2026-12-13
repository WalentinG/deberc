import { useLayoutEffect, useRef, useState } from 'react';
import { hasBackend, usePeople, type PlayedWith } from '../api';
import { playerName } from '../api/shareModel';
import { knownPlayers, suggestPlayers } from '../domain/players';
import { shortDate } from '../format';
import { t, tr } from '../i18n';
import { useStore } from '../store';
import { haptic } from '../telegram';
import { Avatar } from './Avatar';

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

export interface PlayerSuggestion {
  name: string;
  userId: number | null;
  /** Человек с аккаунтом («С кем играл») — тогда с аватаркой. */
  person?: PlayedWith;
  lastPlayedAt: number | null;
  me: boolean;
}

/**
 * Кого предложить в поле игрока: имена из сохраненных партий (свежие — первыми), а с сервером — еще и люди
 * из «С кем играл» (и я сам), которых в партиях на этом устройстве нет.
 */
export function usePlayerSuggestions(): PlayerSuggestion[] {
  const matches = useStore((s) => s.matches);
  const meId = useStore((s) => s.account.profile?.id ?? null);
  const withMe = usePeopleWithMe();
  const people = hasBackend() ? withMe : [];
  const byId = new Map(people.map((p) => [p.id, p]));
  const used = new Set<number>();
  const list: PlayerSuggestion[] = knownPlayers(matches).map((k) => {
    const person = (k.userId !== null ? byId.get(k.userId) : undefined) ?? people.find((p) => playerName(p).toLocaleLowerCase() === k.name.toLocaleLowerCase());
    if (person) used.add(person.id);
    return { name: k.name, userId: person?.id ?? k.userId, person, lastPlayedAt: k.lastPlayedAt, me: person?.id === meId && meId !== null };
  });
  for (const p of people) {
    if (used.has(p.id)) continue;
    const at = p.lastPlayedAt ? Date.parse(p.lastPlayedAt) : NaN;
    list.push({ name: playerName(p), userId: p.id, person: p, lastPlayedAt: Number.isNaN(at) ? null : at, me: p.id === meId });
  }
  return list;
}

const subOf = (s: PlayerSuggestion) => (s.me ? tr('я') : s.lastPlayedAt !== null ? shortDate(s.lastPlayedAt).toLocaleLowerCase() : '');

/**
 * Карточка «Игроки» — одна и для партии, и для круговой: две пары по два места. Нажали на поле — под ним выпадает
 * список тех, с кем уже играли (кроме уже вписанных); имя можно и просто набрать — список сужается по первым буквам.
 * teams — названия пар можно поправить (обычная партия); нет — подписи «Пара 1 / Пара 2» (круговая).
 */
export function PlayersCard({
  names,
  userIds,
  onChange,
  teams,
  invalid,
}: {
  names: readonly string[];
  userIds: readonly (number | null)[];
  onChange: (names: string[], userIds: (number | null)[]) => void;
  teams?: { values: [string, string]; placeholders: [string, string]; onChange: (team: 0 | 1, value: string) => void };
  invalid?: boolean;
}) {
  const all = usePlayerSuggestions();
  const [focus, setFocus] = useState<number | null>(null);
  const [top, setTop] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const personOf = (i: number) => (userIds[i] != null ? all.find((s) => s.userId === userIds[i])?.person : undefined);

  // Список — сразу под полем, во всю ширину карточки.
  useLayoutEffect(() => {
    const el = focus === null ? null : inputs.current[focus];
    if (el && root.current) setTop(el.getBoundingClientRect().bottom - root.current.getBoundingClientRect().top + 6);
  }, [focus]);

  const list =
    focus === null
      ? []
      : suggestPlayers(all, names[focus] ?? '', { names: names.filter((_, i) => i !== focus), userIds: userIds.filter((_, i) => i !== focus) });

  const put = (i: number, name: string, userId: number | null) => {
    const next = [0, 1, 2, 3].map((j) => (j === i ? name : (names[j] ?? '')));
    onChange(
      next,
      [0, 1, 2, 3].map((j) => (j === i ? userId : (userIds[j] ?? null))),
    );
    return next;
  };
  const pick = (s: PlayerSuggestion) => {
    if (focus === null) return;
    haptic.tap();
    const next = put(focus, s.name, s.userId);
    // Дальше — следующее пустое место; все заняты — убираем клавиатуру.
    const free = [1, 2, 3].map((k) => (focus + k) % 4).find((j) => !next[j]!.trim());
    if (free === undefined) inputs.current[focus]?.blur();
    else inputs.current[free]?.focus();
  };

  return (
    <div className="players-card" ref={root}>
      <div className="card pair-names" role="group" aria-label={tr('Игроки')}>
        {([0, 1] as const).map((team) => (
          <div key={team} className="pair-names__field">
            {teams ? (
              <input
                className="pair-names__team"
                type="text"
                maxLength={12}
                aria-label={tr(`Команда ${team + 1}`)}
                placeholder={teams.placeholders[team]}
                value={teams.values[team]}
                onChange={(e) => teams.onChange(team, e.target.value)}
              />
            ) : (
              <span className="pair-names__label">
                {tr('Пара ')}
                {team + 1}
              </span>
            )}
            <span className="pair-players">
              {[0, 1].map((k) => {
                const i = team * 2 + k;
                const person = personOf(i);
                return (
                  <span key={i} className="pair-slot">
                    {person && <Avatar profile={person} size={22} />}
                    <input
                      ref={(el) => {
                        inputs.current[i] = el;
                      }}
                      className={invalid ? 'pair-names__input pair-names__input--error' : 'pair-names__input'}
                      type="text"
                      maxLength={16}
                      autoComplete="off"
                      aria-label={tr(`Игрок ${i + 1}`)}
                      placeholder={tr(`Игрок ${i + 1}`)}
                      value={names[i] ?? ''}
                      onFocus={() => setFocus(i)}
                      onBlur={() => setFocus((f) => (f === i ? null : f))}
                      // Стерли имя — место свободно (и аккаунт не привязан).
                      onChange={(e) => put(i, e.target.value, e.target.value.trim() ? (userIds[i] ?? null) : null)}
                    />
                  </span>
                );
              })}
            </span>
          </div>
        ))}
      </div>
      {list.length > 0 && (
        <div className="card players-drop" role="listbox" aria-label={t('С кем играл')} style={{ top }}>
          {list.map((s) => (
            <button
              key={`${s.userId ?? ''}:${s.name}`}
              type="button"
              role="option"
              aria-selected={false}
              aria-label={s.name}
              className="players-drop__row"
              // Поле не теряет фокус — список не закрывается раньше нажатия.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(s)}
            >
              <Avatar profile={s.person ?? { firstName: s.name, lastName: null, photoUrl: null }} size={28} />
              <span className="players-drop__name">{s.name}</span>
              <span className="players-drop__sub">{subOf(s)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
