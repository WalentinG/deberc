import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, waitFor } from '@testing-library/react';
import { startAccount, stopAccount } from '../api';
import { PROFILE_KEY, SESSION_KEY, SIGNED_OUT_KEY } from '../api/session';
import { setSettings } from '../test/store';
import { fakeServer, profile, session } from '../test/api';
import { button, currentScreen, freshApp, queryButton, renderApp, screen, store } from '../test/ui';

// Аккаунт вне Telegram (обычный браузер): без сервера, с сервером без входа и с сохранённым входом.
// Вход внутри Telegram — profile.telegram.test.tsx.

const API = 'https://api.test';
const now = () => Date.now();

/** Сохранённый вход на этом телефоне (как после входа в Telegram). */
function savedSignIn(name = 'Alice') {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session({}, now())));
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile({ firstName: name })));
}

beforeEach(() => {
  freshApp();
});
afterEach(() => {
  stopAccount();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('сервер не настроен (VITE_API_URL пуст)', () => {
  it('никакого сетевого кода и никакого UI входа — даже с сохранённым токеном', async () => {
    vi.stubEnv('VITE_API_URL', '');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    savedSignIn();
    expect(startAccount()).toBeNull();

    const user = renderApp();
    expect(queryButton('Профиль')).toBeNull();
    await user.click(button('Настройки'));
    expect(screen.queryByText('Аккаунт')).toBeNull();
    expect(queryButton(/^Профиль/)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect(store().account).toEqual({ profile: null, connection: 'offline', signIn: 'idle' });
  });
});

describe('сервер настроен, вне Telegram', () => {
  beforeEach(() => vi.stubEnv('VITE_API_URL', API));

  it('не вошли: запросов нет, на главной значок приложения; Настройки → Аккаунт → «откройте в Telegram»', async () => {
    const server = fakeServer();
    startAccount({ fetch: server.fetch });
    const user = renderApp();
    expect(queryButton('Профиль')).toBeNull();

    await user.click(button('Настройки'));
    expect(screen.getByText('Аккаунт')).toBeTruthy();
    const row = button(/^Профиль/);
    expect(row.textContent).toContain('не выполнен вход');
    await user.click(row);
    expect(currentScreen()).toEqual({ name: 'profile' });
    expect(screen.getByText('Войти можно, открыв приложение в Telegram.')).toBeTruthy();
    expect(queryButton('Войти через Telegram')).toBeNull();
    expect(queryButton('Выйти на этом телефоне')).toBeNull();
    expect(server.fetch).not.toHaveBeenCalled();
  });

  it('вошли раньше: аватарка с инициалами на главной вместо значка, профиль — имя, @username, «в сети»', async () => {
    savedSignIn();
    const server = fakeServer(profile(), now());
    startAccount({ fetch: server.fetch });
    const user = renderApp();
    const avatar = button('Профиль');
    expect(avatar.textContent).toBe('AD');
    expect(document.querySelector('.home-head .brand')).toBeNull();
    await waitFor(() => expect(avatar.querySelector('[data-connection="online"]')).toBeTruthy());

    await user.click(avatar);
    expect(currentScreen()).toEqual({ name: 'profile' });
    expect(screen.getByText('Alice Doe')).toBeTruthy();
    expect(screen.getByText('@alice')).toBeTruthy();
    expect(screen.getByTestId('connection-status').textContent).toBe('в сети');
    expect(button('Выйти на этом телефоне')).toBeTruthy();
    // Вошли — сразу первая синхронизация.
    await waitFor(() => expect(screen.getByText('Последняя синхронизация').parentElement!.textContent).toContain('только что'));
    expect(server.authPaths()).toEqual(['GET /v1/me']);
  });

  it('фото из Telegram; не загрузилось (нет сети) — инициалы', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session({}, now())));
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile({ photoUrl: 'https://t.me/i/userpic/320/alice.jpg' })));
    const server = fakeServer(profile({ photoUrl: 'https://t.me/i/userpic/320/alice.jpg' }), now());
    startAccount({ fetch: server.fetch });
    renderApp();
    const img = button('Профиль').querySelector('img')!;
    expect(img.getAttribute('src')).toBe('https://t.me/i/userpic/320/alice.jpg');
    act(() => {
      img.dispatchEvent(new Event('error'));
    });
    expect(button('Профиль').querySelector('img')).toBeNull();
    expect(button('Профиль').textContent).toBe('AD');
  });

  it('нет фото и фамилии — одна буква имени', async () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session({}, now())));
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile({ firstName: 'дима', lastName: null })));
    const server = fakeServer(profile({ firstName: 'дима', lastName: null }), now());
    startAccount({ fetch: server.fetch });
    renderApp();
    expect(button('Профиль').textContent).toBe('Д');
  });

  it('сервер не отвечает: профиль из кэша, «нет связи — изменения сохранятся»; игра работает', async () => {
    savedSignIn('Кэш');
    const server = fakeServer(profile(), now());
    server.down = true;
    startAccount({ fetch: server.fetch });
    const user = renderApp();
    await waitFor(() => expect(store().account.connection).toBe('online-no-network'));
    expect(button('Профиль').querySelector('[data-connection="online-no-network"]')).toBeTruthy();

    await user.click(button('Профиль'));
    expect(screen.getByText('Кэш Doe')).toBeTruthy();
    expect(screen.getByTestId('connection-status').textContent).toBe('нет связи — изменения сохранятся');
    expect(screen.getByText('Без связи приложение работает как обычно — всё сохраняется на телефоне и уйдёт на сервер, когда связь вернётся.')).toBeTruthy();

    // Назад на главную и новая партия — как без сервера.
    act(() => store().back());
    await user.click(button('+ Новая партия'));
    expect(currentScreen()).toEqual({ name: 'newMatch' });
  });

  it('Настройки → Аккаунт: имя и режим', async () => {
    savedSignIn();
    const server = fakeServer(profile(), now());
    startAccount({ fetch: server.fetch });
    renderApp({ name: 'settings' });
    await waitFor(() => expect(store().account.connection).toBe('online'));
    const row = button(/^Профиль/);
    expect(row.textContent).toContain('Alice Doe');
    expect(row.textContent).toContain('в сети');
  });

  it('«Выйти на этом телефоне» — с подтверждением; токен и профиль стёрты, на главной снова значок приложения', async () => {
    savedSignIn();
    const server = fakeServer(profile(), now());
    startAccount({ fetch: server.fetch });
    const user = renderApp({ name: 'profile' });
    await waitFor(() => expect(store().account.connection).toBe('online'));

    await user.click(button('Выйти на этом телефоне'));
    expect(screen.getByRole('alertdialog', { name: 'Выйти на этом телефоне?' })).toBeTruthy();
    await user.click(button('Отмена'));
    expect(localStorage.getItem(SESSION_KEY)).not.toBeNull();

    await user.click(button('Выйти на этом телефоне'));
    await user.click(button('Выйти'));
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(localStorage.getItem(PROFILE_KEY)).toBeNull();
    expect(localStorage.getItem(SIGNED_OUT_KEY)).toBe('1');
    expect(screen.getByText('Войти можно, открыв приложение в Telegram.')).toBeTruthy();

    act(() => store().back());
    expect(queryButton('Профиль')).toBeNull();
    expect(document.querySelector('.home-head .brand')).toBeTruthy();
  });

  it('токен не хранится в сторе партий (persist)', async () => {
    savedSignIn();
    const server = fakeServer(profile(), now());
    startAccount({ fetch: server.fetch });
    renderApp();
    await waitFor(() => expect(store().account.connection).toBe('online'));
    store().patchSettings({ haptics: false });
    expect(localStorage.getItem('deberts-notes')).not.toContain('old-token');
    expect(localStorage.getItem('deberts-notes')).not.toContain('Alice');
  });

  it('профиль по-украински', async () => {
    savedSignIn();
    const server = fakeServer(profile(), now());
    setSettings({ language: 'uk' });
    startAccount({ fetch: server.fetch });
    renderApp({ name: 'profile' });
    await waitFor(() => expect(screen.getByTestId('connection-status').textContent).toBe('в мережі'));
    expect(button('Вийти на цьому телефоні')).toBeTruthy();
    expect(screen.getByText('Остання синхронізація')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/[ыэъё]/);
  });
});
