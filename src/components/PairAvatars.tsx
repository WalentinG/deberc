import type { Team } from '../domain/types';
import type { Profile } from '../api';

type Person = Pick<Profile, 'id' | 'firstName' | 'lastName' | 'photoUrl'>;

/** Сколько мягких цветов у аватарок-букв (классы pair-ava--c0…). */
const COLORS = 5;

/** Цвет по имени: одно и то же имя — всегда один цвет. */
function colorOf(name: string): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) % 9973;
  return h % COLORS;
}

const letter = (name: string): string => Array.from(name.trim())[0]?.toUpperCase() ?? '?';

/**
 * Аватарки пары в строке партии на главной: два игрока — две буквы внахлёст (у игрока с аккаунтом — фото),
 * пара без имён игроков — одна буква названия. Победителю — золотой ободок.
 */
export function PairAvatars({ team, winner, people }: { team: Team; winner?: boolean; people?: Person[] }) {
  const players = (team.players ?? []).map((p) => p.trim());
  const named = players.length === 2 && players.every(Boolean);
  const slots = named ? players.map((name, i) => ({ name, userId: team.userIds?.[i] ?? null })) : [{ name: team.name, userId: null }];
  return (
    <span className={winner ? 'pair-avas pair-avas--winner' : 'pair-avas'} aria-hidden="true">
      {slots.map((s, i) => {
        const photo = s.userId !== null ? people?.find((p) => p.id === s.userId)?.photoUrl : null;
        return (
          <span key={i} className={`pair-ava pair-ava--c${colorOf(s.name)}`}>
            {photo ? <img src={photo} alt="" referrerPolicy="no-referrer" onError={(e) => e.currentTarget.remove()} /> : null}
            <span>{letter(s.name)}</span>
          </span>
        );
      })}
    </span>
  );
}
