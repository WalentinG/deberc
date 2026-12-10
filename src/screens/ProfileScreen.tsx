import { tr } from '../i18n';
import { signIn, signOut, useAccount } from '../api';
import { Avatar, ConnectionStatus, fullName } from '../components/Avatar';
import { SecondaryButton, SoftButton } from '../components/Button';
import { ListSection, Row } from '../components/List';
import { Screen, TopBar } from '../components/Screen';
import { useStore } from '../store';
import { isInTelegram } from '../telegram';

/** Профиль: кто вошёл, режим онлайн/офлайн, выход. Открывается с аватарки на главной и из Настроек → Аккаунт. */
export function ProfileScreen() {
  const { profile, connection, signIn: signInState } = useAccount();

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
        {/* Синхронизация партий с сервером — следующий этап; пока прочерк. */}
        <Row label={tr('Последняя синхронизация')} value="—" />
      </ListSection>

      <p className="muted small center profile-note">
        {connection === 'online'
          ? tr('Вы вошли через Telegram. Партии хранятся на телефоне, как и раньше.')
          : tr('Без связи приложение работает как обычно — всё сохраняется на телефоне.')}
      </p>

      <SecondaryButton plain onClick={askSignOut}>
        {tr('Выйти на этом телефоне')}
      </SecondaryButton>
    </Screen>
  );
}
