import { useEffect, useState, type ReactNode } from 'react';
import { tr } from '../i18n';
import { sharing, ShareError, useAccount, type InvitePreview, type ShareEntity } from '../api';
import { Avatar, fullName } from '../components/Avatar';
import { PrimaryButton, SoftButton } from '../components/Button';
import { Screen, TopBar } from '../components/Screen';
import { matchScreen, useStore, type Screen as AppScreen } from '../store';
import { haptic, isInTelegram } from '../telegram';

/** Что за сущность — словами: партия «Вв — Жж», серия «Мы — Вы», круговая: Аня, Боря… */
export function inviteWhat(p: Pick<InvitePreview, 'entity' | 'teams' | 'players'>): string {
  const pair = p.teams ? `«${p.teams[0]} — ${p.teams[1]}»` : '';
  if (p.entity === 'roundRobin') return tr(`круговая: ${(p.players ?? []).join(', ')}`);
  if (p.entity === 'series') return tr(`серия ${pair}`);
  return tr(`партия ${pair}`);
}

/** Роль словами — что можно делать. */
export const roleText = (role: 'owner' | 'editor' | 'viewer'): string =>
  role === 'owner' ? tr('владелец') : role === 'editor' ? tr('редактор — может записывать сдачи') : tr('зритель — только смотрит');

/** Ошибка приглашения словами. */
export function inviteErrorText(code: string): string {
  switch (code) {
    case 'invite_expired':
      return tr('Срок приглашения истёк — попросите новую ссылку.');
    case 'invite_revoked':
      return tr('Приглашение отозвали — попросите новую ссылку.');
    case 'invite_not_found':
    case 'not_found':
      return tr('Приглашение не найдено — проверьте ссылку.');
    case 'offline':
      return tr('Нет связи с сервером — присоединиться можно, когда появится интернет.');
    default:
      return tr('Не получилось — попробуйте ещё раз.');
  }
}

/** Куда открыть после «Присоединиться». */
export function entityScreen(entity: ShareEntity, id: string): AppScreen {
  if (entity === 'series') return { name: 'series', seriesId: id };
  if (entity === 'roundRobin') return { name: 'roundRobin', id };
  const match = useStore.getState().matches.find((m) => m.id === id);
  return match ? matchScreen(match) : { name: 'scoresheet', matchId: id };
}

/** Приглашение по ссылке или QR: кто зовёт, во что, с какой ролью — и «Присоединиться». */
export function InviteScreen({ code }: { code: string }) {
  const { profile, connection, signIn } = useAccount();
  const reset = useStore((s) => s.reset);
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const online = connection === 'online' && profile !== null;

  useEffect(() => {
    if (!online) return;
    let alive = true;
    setError(null);
    sharing
      .preview(code)
      .then((p) => alive && setPreview(p))
      .catch((e: unknown) => alive && setError(e instanceof ShareError ? e.code : 'internal'));
    return () => {
      alive = false;
    };
  }, [code, online, attempt]);

  const join = async () => {
    setBusy(true);
    try {
      const r = await sharing.accept(code);
      haptic.success();
      reset(entityScreen(r.entity, r.id));
    } catch (e) {
      setError(e instanceof ShareError ? e.code : 'internal');
    } finally {
      setBusy(false);
    }
  };

  let body: ReactNode;
  let footer: ReactNode = null;
  if (!isInTelegram && !profile) {
    body = <p className="muted small center">{tr('Откройте ссылку-приглашение в Telegram — там приложение узнает, кто вы.')}</p>;
  } else if (!profile) {
    body = (
      <p className="muted small center">
        {signIn === 'failed' ? tr('Не получилось войти — проверьте интернет и попробуйте ещё раз.') : tr('Входим…')}
      </p>
    );
  } else if (!online) {
    body = <p className="muted small center">{inviteErrorText('offline')}</p>;
  } else if (error) {
    body = (
      <p className="muted small center" role="alert">
        {inviteErrorText(error)}
      </p>
    );
    if (error === 'internal' || error === 'offline') footer = <SoftButton onClick={() => setAttempt((n) => n + 1)}>{tr('Попробовать ещё раз')}</SoftButton>;
  } else if (!preview) {
    body = <p className="muted small center">{tr('Загружаем приглашение…')}</p>;
  } else {
    const by = preview.invitedBy;
    body = (
      <div className="card invite-card">
        {by && <Avatar profile={by} size={64} />}
        <div className="muted small">{by ? tr(`${fullName(by)} зовёт вас`) : tr('Вас зовут')}</div>
        <div className="invite-card__what">{inviteWhat(preview)}</div>
        <div className="muted small">{tr(`Роль: ${roleText(preview.myRole && preview.myRole !== 'viewer' ? preview.myRole : preview.role)}`)}</div>
        {preview.entity === 'roundRobin' && <div className="muted small">{tr('Доступ ко всем партиям круговой, и к будущим тоже')}</div>}
        {preview.entity === 'series' && <div className="muted small">{tr('Доступ ко всем партиям серии, и к будущим тоже')}</div>}
        {preview.myRole && <div className="muted small">{tr('У вас уже есть доступ')}</div>}
      </div>
    );
    footer = (
      <PrimaryButton onClick={() => void join()} disabled={busy}>
        {preview.myRole ? tr('Открыть') : busy ? tr('Присоединяемся…') : tr('Присоединиться')}
      </PrimaryButton>
    );
  }

  return (
    <Screen footer={footer}>
      <TopBar title={tr('Приглашение')} />
      {body}
    </Screen>
  );
}
