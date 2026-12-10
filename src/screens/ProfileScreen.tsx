import { tr } from '../i18n';
import { signIn, signOut, syncNow, useAccount, usePeople, useSync } from '../api';
import { syncedAt } from '../format';
import { Avatar, ConnectionStatus, fullName } from '../components/Avatar';
import { SecondaryButton, SoftButton } from '../components/Button';
import { ListSection, Row } from '../components/List';
import { Screen, TopBar } from '../components/Screen';
import { useStore } from '../store';
import { isInTelegram } from '../telegram';

/** Профиль: кто вошёл, режим онлайн/офлайн, выход. Открывается с аватарки на главной и из Настроек → Аккаунт. */
export function ProfileScreen() {
  const { profile, connection, signIn: signInState } = useAccount();
  const sync = useSync();
  const people = usePeople();

  const askSignOut = () =>
    useStore.getState().ask({
      title: 'Выйти на этом телефоне?',
      text: 'Партии останутся на телефоне. Войти снова можно здесь же, в профиле.',
      okLabel: 'Выйти',
      danger: true,
      onOk: signOut,
    });

  if (!profile) {
    return (
      <Screen>
        <TopBar title={tr('Профиль')} />
        <div className="card profile-card">
          <span className="avatar avatar--empty" style={{ width: 72, height: 72 }} aria-hidden="true" />
          {isInTelegram ? (
            <>
              <div className="profile-card__name">{tr('Вы не вошли')}</div>
              <p className="muted small center">
                {signInState === 'failed'
                  ? tr('Не получилось войти — проверьте интернет и попробуйте ещё раз.')
                  : tr('Партии хранятся на этом телефоне. Войдите, чтобы приложение знало, кто вы.')}
              </p>
            </>
          ) : (
            <p className="muted small center">{tr('Войти можно, открыв приложение в Telegram.')}</p>
          )}
        </div>
        {isInTelegram && (
          <SoftButton onClick={() => void signIn()} disabled={signInState === 'signing-in'}>
            {signInState === 'signing-in' ? tr('Входим…') : tr('Войти через Telegram')}
          </SoftButton>
        )}
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar title={tr('Профиль')} />
      <div className="card profile-card">
        <Avatar profile={profile} size={72} />
        <div className="profile-card__name">{fullName(profile)}</div>
        {profile.username && <div className="muted small">@{profile.username}</div>}
        <ConnectionStatus connection={connection} />
      </div>

      <ListSection>
        <Row
          label={tr('Последняя синхронизация')}
          hint={sync.pending > 0 ? tr(`не синхронизировано (${sync.pending})`) : undefined}
          value={sync.phase === 'syncing' ? tr('сейчас…') : sync.lastSyncAt !== null ? syncedAt(sync.lastSyncAt) : '—'}
        />
      </ListSection>
      <SoftButton onClick={() => void syncNow()} disabled={sync.phase === 'syncing'}>
        {tr('Синхронизировать сейчас')}
      </SoftButton>

      {people.length > 0 && (
        <>
          <div className="label">{tr(`С кем играл · ${people.length}`)}</div>
          <div className="card list" role="list" aria-label={tr('С кем играл')}>
            {people.map((p) => (
              <div key={p.id} role="listitem" className="list-row">
                <Avatar profile={p} size={36} />
                <span className="list-row__text">
                  {fullName(p)}
                  {p.username && <span className="list-row__hint">@{p.username}</span>}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      <p className="muted small center profile-note">
        {connection === 'online'
          ? tr('Партии хранятся на телефоне и синхронизируются между вашими телефонами.')
          : tr('Без связи приложение работает как обычно — всё сохраняется на телефоне и уйдёт на сервер, когда связь вернётся.')}
      </p>

      <SecondaryButton plain onClick={askSignOut}>
        {tr('Выйти на этом телефоне')}
      </SecondaryButton>
    </Screen>
  );
}
