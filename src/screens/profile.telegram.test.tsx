import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { startAccount, stopAccount } from '../api';
import { SESSION_KEY, SIGNED_OUT_KEY } from '../api/session';
import { fakeServer, profile, replies, session } from '../test/api';
import { button, freshApp, queryButton, renderApp, screen, store } from '../test/ui';

// Вход внутри Telegram: тихий вход при запуске, «Войти через Telegram» после выхода, неудачный вход.
// Обёртка telegram.ts читает window.Telegram при загрузке модуля, поэтому «Telegram» подставляем до импортов.

const INIT_DATA = 'query_id=1&user=%7B%22id%22%3A111%7D&auth_date=1&hash=abc';

vi.hoisted(() => {
  (window as unknown as { Telegram: unknown }).Telegram = {
    WebApp: {
      initData: 'query_id=1&user=%7B%22id%22%3A111%7D&auth_date=1&hash=abc',
      initDataUnsafe: { user: { id: 111, first_name: 'Alice' } },
      colorScheme: 'light',
      themeParams: {},
      ready: () => {},
      expand: () => {},
      isVersionAtLeast: () => false,
      onEvent: () => {},
      offEvent: () => {},
      BackButton: { show: () => {}, hide: () => {}, onClick: () => {}, offClick: () => {} },
      HapticFeedback: { impactOccurred: () => {}, notificationOccurred: () => {}, selectionChanged: () => {} },
    },
  };
});

beforeEach(() => {
  freshApp();
  vi.stubEnv('VITE_API_URL', 'https://api.test');
});
afterEach(() => {
  stopAccount();
  vi.unstubAllEnvs();
});

describe('вход в Telegram', () => {
  it('при запуске — тихо входим по initData: аватарка на главной, токен сохранён', async () => {
    const server = fakeServer(profile(), Date.now());
    startAccount({ fetch: server.fetch });
    renderApp();
    await waitFor(() => expect(button('Профиль').textContent).toBe('AD'));
    expect(server.calls[0]).toMatchObject({ method: 'POST', path: '/v1/auth/telegram', body: { initData: INIT_DATA } });
    expect(JSON.parse(localStorage.getItem(SESSION_KEY)!)).toMatchObject({ token: 'new-token', userId: 111 });
    expect(store().account.connection).toBe('online');
  });

  it('вышли на этом телефоне — при запуске не входим; «Войти через Telegram» входит', async () => {
    localStorage.setItem(SIGNED_OUT_KEY, '1');
    const server = fakeServer(profile(), Date.now());
    startAccount({ fetch: server.fetch });
    const user = renderApp({ name: 'profile' });
    expect(screen.getByText('Вы не вошли')).toBeTruthy();
    expect(server.fetch).not.toHaveBeenCalled();

    await user.click(button('Войти через Telegram'));
    await waitFor(() => expect(screen.getByText('Alice Doe')).toBeTruthy());
    expect(localStorage.getItem(SIGNED_OUT_KEY)).toBeNull();
    expect(screen.getByTestId('connection-status').textContent).toBe('в сети');
  });

  it('вход не удался — мягкое «не получилось», кнопка входа остаётся', async () => {
    const server = fakeServer(profile(), Date.now());
    server.reply.auth = () => replies.error(500, 'misconfigured');
    startAccount({ fetch: server.fetch });
    renderApp({ name: 'profile' });
    await waitFor(() => expect(screen.getByText('Не получилось войти — проверьте интернет и попробуйте ещё раз.')).toBeTruthy());
    expect(button('Войти через Telegram')).toBeTruthy();
    expect(queryButton('Выйти на этом телефоне')).toBeNull();
  });

  it('токен другого аккаунта Telegram на этом телефоне — входим своим', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session({ userId: 999 }, Date.now())));
    const server = fakeServer(profile(), Date.now());
    startAccount({ fetch: server.fetch });
    renderApp();
    await waitFor(() => expect(store().account.profile?.id).toBe(111));
    expect(server.authPaths()).toEqual(['POST /v1/auth/telegram']);
  });
});
