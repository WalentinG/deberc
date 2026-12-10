import { useParticipants, type ShareEntity } from '../api';
import { AvatarStack } from './Avatar';
import { tr } from '../i18n';
import type { Screen } from '../store';
import type { BarAction } from './ActionBar';

/** «Общий доступ» в меню «⋯» записки, серии и круговой (только когда сервер настроен). */
export const shareAction = (entity: ShareEntity, id: string, go: (s: Screen) => void): BarAction => ({
  icon: 'users',
  label: tr('Общий доступ'),
  hint:
    entity === 'roundRobin'
      ? tr('ссылка или QR на всю круговую, участники')
      : entity === 'series'
        ? tr('ссылка или QR на всю серию, участники')
        : tr('ссылка или QR, участники'),
  onClick: () => go({ name: 'share', entity, id }),
});

/** Маленькие аватарки участников общей партии (на главной и в истории). Своя партия без участников — ничего. */
export function SharedAvatars({ matchId }: { matchId: string }) {
  const people = useParticipants(matchId);
  if (people.length === 0) return null;
  return <AvatarStack people={people} size={18} label={tr(`Общая партия: ${people.map((p) => p.firstName).join(', ')}`)} />;
}
