import { useCallback, useEffect, useState } from 'react';
import { t, tr } from '../i18n';
import { sharing, ShareError, syncNow, useAccount, type AccessInfo, type Invite, type InviteRole, type Member, type ShareEntity } from '../api';
import { inviteLink } from '../api/config';
import { ActionSheet, type SheetAction } from '../components/ActionSheet';
import { Avatar, fullName } from '../components/Avatar';
import { SecondaryButton, SoftButton } from '../components/Button';
import { QrCode } from '../components/QrCode';
import { Screen, TopBar } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { formatDate } from '../format';
import { useStore } from '../store';
import { haptic, shareViaTelegram } from '../telegram';
import { inviteErrorText } from './InviteScreen';
import { track } from '../analytics';

const ENTITY_TITLE: Record<ShareEntity, string> = { match: 'Партия', series: 'Серия', roundRobin: 'Круговая' };

/** Подпись к ссылке в чате. */
const shareText = (entity: ShareEntity, role: InviteRole) =>
  role === 'editor'
    ? t(entity === 'roundRobin' ? 'Присоединяйся к круговой — будем вести записку вместе' : entity === 'series' ? 'Присоединяйся к серии — будем вести записку вместе' : 'Присоединяйся к партии — будем вести записку вместе')
    : t(entity === 'roundRobin' ? 'Смотри нашу круговую в записке' : entity === 'series' ? 'Смотри нашу серию в записке' : 'Смотри нашу партию в записке');

const roleName = (role: Member['role']) => (role === 'owner' ? tr('владелец') : role === 'editor' ? tr('редактор') : tr('зритель'));

/**
 * Общий доступ к партии, серии или круговой: роль новых участников («Редактор / Зритель»), «Отправить в Telegram»,
 * «Показать QR», участники (владелец меняет роль и убирает). Ссылка на круговую или серию открывает все их партии.
 */
export function ShareScreen({ entity, id }: { entity: ShareEntity; id: string }) {
  const { profile, connection } = useAccount();
  const online = connection === 'online' && profile !== null;
  const goHome = useStore((s) => s.goHome);
  const [access, setAccess] = useState<AccessInfo | null>(null);
  const [role, setRole] = useState<InviteRole>('viewer');
  const [invites, setInvites] = useState<Partial<Record<InviteRole, Invite>>>({});
  const [qr, setQr] = useState<Invite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<{ title: string; actions: SheetAction[] } | null>(null);

  const load = useCallback(() => {
    if (!online) return;
    sharing
      .access(entity, id)
      .catch(async (e: unknown) => {
        // Партию только что начали и она ещё не ушла на сервер (пауза перед отправкой) — отправим сейчас и спросим снова.
        if (!(e instanceof ShareError) || e.code !== 'not_found') throw e;
        await syncNow();
        return sharing.access(entity, id);
      })
      .then((a) => {
        setAccess(a);
        setError(null);
        // Кто-то присоединился — роли и аватарки на телефоне тоже обновим.
        void sharing.refresh();
      })
      .catch((e: unknown) => setError(e instanceof ShareError ? e.code : 'internal'));
  }, [entity, id, online]);
  useEffect(load, [load]);

  const myRole = access?.myRole ?? null;
  const canInvite = myRole === 'owner' || myRole === 'editor';
  // Редактор зовёт только зрителей.
  const inviteRole: InviteRole = myRole === 'owner' ? role : 'viewer';

  const ensureInvite = async (): Promise<Invite | null> => {
    const have = invites[inviteRole];
    if (have) return have;
    setBusy(true);
    setError(null);
    try {
      const inv = await sharing.createInvite(entity, id, inviteRole);
      setInvites((cur) => ({ ...cur, [inviteRole]: inv }));
      load();
      return inv;
    } catch (e) {
      setError(e instanceof ShareError ? e.code : 'internal');
      return null;
    } finally {
      setBusy(false);
    }
  };
  const linkOf = (inv: Invite) => inv.url ?? inviteLink(inv.code);

  const send = async () => {
    const inv = await ensureInvite();
    if (!inv) return;
    haptic.tap();
    // Вне Telegram — показываем QR и ссылку: её можно скопировать.
    const sent = shareViaTelegram(shareText(entity, inviteRole), linkOf(inv));
    track('invite_sent', { entity, via: sent ? 'telegram' : 'qr' });
    if (!sent) setQr(inv);
  };
  const showQr = async () => {
    const inv = await ensureInvite();
    if (inv) {
      track('invite_sent', { entity, via: 'qr' });
      setQr(inv);
    }
  };

  const run = (fn: () => Promise<unknown>) => {
    setError(null);
    fn()
      .then(load)
      .catch((e: unknown) => setError(e instanceof ShareError ? e.code : 'internal'));
  };

  const memberActions = (m: Member): { title: string; actions: SheetAction[] } | null => {
    const me = profile?.id;
    if (m.role === 'owner' || m.via !== 'direct') return null;
    if (myRole === 'owner') {
      return {
        title: fullName(m.user),
        actions: [
          m.role === 'viewer'
            ? { label: 'Сделать редактором', hint: 'сможет записывать сдачи', onClick: () => run(() => sharing.setRole(entity, id, m.userId, 'editor')) }
            : { label: 'Сделать зрителем', hint: 'будет только смотреть', onClick: () => run(() => sharing.setRole(entity, id, m.userId, 'viewer')) },
          {
            label: 'Убрать из участников',
            danger: true,
            onClick: () =>
              useStore.getState().ask({
                title: tr(`Убрать ${m.user.firstName}?`),
                text: tr('Больше не увидит новые сдачи. Позвать снова можно новой ссылкой.'),
                okLabel: tr('Убрать'),
                danger: true,
                onOk: () => run(() => sharing.remove(entity, id, m.userId)),
              }),
          },
        ],
      };
    }
    if (m.userId === me) {
      return {
        title: fullName(m.user),
        actions: [
          {
            label: 'Выйти',
            hint: 'партии пропадут с этого телефона',
            danger: true,
            onClick: () =>
              useStore.getState().ask({
                title: tr('Выйти из общей записки?'),
                text: tr('Партии пропадут с вашего телефона. Вернуться можно по новой ссылке.'),
                okLabel: tr('Выйти'),
                danger: true,
                onOk: () =>
                  void sharing
                    .remove(entity, id, m.userId)
                    .then(goHome)
                    .catch((e: unknown) => setError(e instanceof ShareError ? e.code : 'internal')),
              }),
          },
        ],
      };
    }
    return null;
  };

  const subtitle = tr(entity === 'match' ? 'по ссылке или QR' : entity === 'series' ? 'все партии серии, и будущие тоже' : 'все партии круговой, и будущие тоже');

  return (
    <Screen>
      <TopBar title={tr('Общий доступ')} subtitle={`${tr(ENTITY_TITLE[entity])} · ${subtitle}`} />

      {!online ? (
        <p className="muted small center">{tr('Поделиться можно, когда есть связь с сервером. Записка тем временем работает как обычно.')}</p>
      ) : (
        <>
          {canInvite && (
            <>
              <div className="label">{tr('Пригласить как')}</div>
              {myRole === 'owner' ? (
                <SegmentedControl<InviteRole>
                  label={tr('Пригласить как')}
                  value={role}
                  options={[
                    { value: 'editor', label: tr('Редактор') },
                    { value: 'viewer', label: tr('Зритель') },
                  ]}
                  onChange={(v) => {
                    setRole(v);
                    setQr(null);
                  }}
                />
              ) : null}
              <p className="muted small center">
                {inviteRole === 'editor' ? tr('Редактор записывает и правит сдачи.') : tr('Зритель видит счёт и сдачи, но ничего не меняет.')}
              </p>
              <SoftButton onClick={() => void send()} disabled={busy}>
                {tr('Отправить в Telegram')}
              </SoftButton>
              <SecondaryButton onClick={() => void showQr()} disabled={busy}>
                {tr('Показать QR')}
              </SecondaryButton>
            </>
          )}

          {qr && (
            <div className="card qr-card" data-testid="invite-qr">
              <QrCode text={linkOf(qr)} label={tr('QR-код приглашения')} />
              <span className="muted small">{tr('Наведите камеру телефона или сканер в Telegram')}</span>
              <span className="invite-code small" data-testid="invite-link">
                {linkOf(qr)}
              </span>
              <span className="muted small">
                {tr(`Код: ${qr.code} · действует до ${formatDate(Date.parse(qr.expiresAt))}`)}
              </span>
            </div>
          )}

          {error && (
            <p className="small danger center" role="alert">
              {error === 'forbidden' ? tr('Нет прав на это действие.') : inviteErrorText(error)}
            </p>
          )}

          {access && (
            <>
              <div className="label">{tr(`Участники · ${access.members.length}`)}</div>
              <div className="card list" role="list" aria-label={tr('Участники')}>
                {access.members.map((m) => {
                  const actions = memberActions(m);
                  const content = (
                    <>
                      <Avatar profile={m.user} size={36} />
                      <span className="list-row__text">
                        {fullName(m.user)}
                        {m.userId === profile?.id ? tr(' (вы)') : ''}
                        <span className="list-row__hint member-row__role">
                          {roleName(m.role)}
                          {m.via === 'group' ? tr(entity === 'match' ? ' · через серию или круговую' : '') : ''}
                        </span>
                      </span>
                    </>
                  );
                  return actions ? (
                    <button key={m.userId} role="listitem" className="list-row" onClick={() => setSheet(actions)} aria-label={`${fullName(m.user)}, ${roleName(m.role)}`}>
                      {content}
                    </button>
                  ) : (
                    <div key={m.userId} role="listitem" className="list-row" aria-label={`${fullName(m.user)}, ${roleName(m.role)}`}>
                      {content}
                    </div>
                  );
                })}
              </div>

              {access.invites.length > 0 && (
                <>
                  <div className="label">{tr('Действующие ссылки')}</div>
                  <div className="card list">
                    {access.invites.map((i) => (
                      <button
                        key={i.code}
                        className="list-row"
                        onClick={() =>
                          setSheet({
                            title: tr(`Ссылка: ${roleName(i.role)}`),
                            actions: [
                              {
                                label: 'Отозвать ссылку',
                                hint: 'по ней больше нельзя присоединиться',
                                danger: true,
                                onClick: () =>
                                  run(async () => {
                                    await sharing.revoke(i.code);
                                    setInvites((cur) => Object.fromEntries(Object.entries(cur).filter(([, v]) => v?.code !== i.code)));
                                    setQr((cur) => (cur?.code === i.code ? null : cur));
                                  }),
                              },
                            ],
                          })
                        }
                      >
                        <span className="list-row__text">
                          {roleName(i.role)}
                          <span className="list-row__hint">{tr(`до ${formatDate(Date.parse(i.expiresAt))}`)}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}

      {sheet && <ActionSheet title={sheet.title} actions={sheet.actions} onClose={() => setSheet(null)} />}
    </Screen>
  );
}
