import { useState } from 'react';
import { tr } from '../i18n';
import type { Connection, Profile } from '../api';

/** Инициалы для кружка без фото: «Alice Doe» → «AD», «Дима» → «Д». */
export function initials(p: Pick<Profile, 'firstName' | 'lastName'>): string {
  const letters = [p.firstName, p.lastName ?? '']
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => Array.from(s)[0]!.toUpperCase());
  return letters.join('').slice(0, 2) || '?';
}

/** Имя целиком: «Alice Doe». */
export const fullName = (p: Pick<Profile, 'firstName' | 'lastName'>): string => [p.firstName, p.lastName].filter(Boolean).join(' ');

/** Режим соединения словами — для профиля и настроек. */
export const connectionText = (c: Connection): string =>
  c === 'online' ? tr('в сети') : c === 'online-no-network' ? tr('нет связи — изменения сохранятся') : tr('офлайн');

/**
 * Аватар пользователя: фото из Telegram, а если его нет или оно не загрузилось (нет сети) — кружок с инициалами.
 * status — маленькая точка режима соединения в углу.
 */
export function Avatar({ profile, size = 40, status }: { profile: Profile; size?: number; status?: Connection }) {
  const [broken, setBroken] = useState<string | null>(null);
  const photo = profile.photoUrl && broken !== profile.photoUrl ? profile.photoUrl : null;
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }} aria-hidden="true">
      {photo ? (
        <img className="avatar__img" src={photo} alt="" referrerPolicy="no-referrer" onError={() => setBroken(photo)} />
      ) : (
        <span className="avatar__initials">{initials(profile)}</span>
      )}
      {status && <ConnectionDot connection={status} />}
    </span>
  );
}

/** Маленький индикатор режима: в сети — зелёная точка, нет связи — жёлтая, офлайн — серая. */
export function ConnectionDot({ connection }: { connection: Connection }) {
  return <span className={`conn-dot conn-dot--${connection}`} data-connection={connection} aria-hidden="true" />;
}

/** Индикатор со словами: «● в сети». */
export function ConnectionStatus({ connection }: { connection: Connection }) {
  return (
    <span className="conn-status" data-testid="connection-status">
      <ConnectionDot connection={connection} />
      {connectionText(connection)}
    </span>
  );
}
