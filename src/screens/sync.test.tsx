import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { startAccount, stopAccount } from '../api';
import { PROFILE_KEY, SESSION_KEY } from '../api/session';
import { SYNC_KEY } from '../api/sync';
import { input } from '../test/builders';
import { fakeServer, profile, session } from '../test/api';
import { seedMatch, setSettings } from '../test/store';
import { button, freshApp, matchById, renderApp, screen, store } from '../test/ui';

// Синхронизация партий с сервером глазами игрока: профиль («Последняя синхронизация», «не синхронизировано (N)»,
// «Синхронизировать сейчас»), партии с другого телефона, без сервера — ничего.

const API = 'https://api.test';

function savedSignIn() {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session({}, Date.now())));
  localStorage.setItem(PROFILE_KEY, JSON.stringify(profile()));
}

const syncRow = () => screen.getByText('Последняя синхронизация').closest('.list-row')!;

beforeEach(() => freshApp());
afterEach(() => {
  stopAccount();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('сервер не настроен', () => {
  it('ни очереди, ни запросов — партии только на телефоне', () => {
    vi.stubEnv('VITE_API_URL', '');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    savedSignIn();
    startAccount();
    const id = seedMatch({ hands: [{ cardsA: 100 }] });
    store().addHand(id, input({ cardsA: 70 }));
    expect(localStorage.getItem(SYNC_KEY)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    expect(store().sync.enabled).toBe(false);
  });
});

describe('сервер настроен, вошли', () => {
  beforeEach(() => vi.stubEnv('VITE_API_URL', API));

  it('первый вход: партии, сыгранные до входа, уезжают на сервер; в профиле — время синхронизации', async () => {
    const id = seedMatch({ hands: [{ cardsA: 100 }, { cardsA: 50 }] });
    savedSignIn();
    const server = fakeServer(profile(), Date.now());
    startAccount({ fetch: server.fetch });
    renderApp({ name: 'profile' });
    await waitFor(() => expect(syncRow().textContent).toContain('только что'));
    expect(server.syncServer.matches().map((m) => m.id)).toEqual([id]);
    expect(server.syncServer.hands(id)).toHaveLength(2);
    expect(syncRow().textContent).not.toContain('не синхронизировано');
  });

  it('партия с другого телефона появляется на этом', async () => {
    savedSignIn();
    const server = fakeServer(profile(), Date.now());
    server.syncServer.handle({
      cursor: '0',
      changes: [
        { type: 'match', id: 'other', updatedAt: 5, data: { createdAt: 5, teams: { A: { name: 'Они', players: ['', ''] }, B: { name: 'Мы', players: ['', ''] } }, rules: store().defaultRules, firstDealer: 'A', finishedAt: null } },
        { type: 'hand', id: 'h1', matchId: 'other', updatedAt: 6, data: { createdAt: 6, input: input({ cardsA: 120 }) } },
      ],
    });
    startAccount({ fetch: server.fetch });
    renderApp();
    await waitFor(() => expect(store().matches.map((m) => m.id)).toEqual(['other']));
    expect(matchById('other').hands.map((h) => h.input.cardsA)).toEqual([120]);
    expect(await screen.findByText('Они')).toBeTruthy();
  });

  it('нет связи: «не синхронизировано (N)»; связь вернулась — «Синхронизировать сейчас» отправляет всё', async () => {
    savedSignIn();
    const server = fakeServer(profile(), Date.now());
    startAccount({ fetch: server.fetch, sync: { debounceMs: 60_000 } });
    const user = renderApp({ name: 'profile' });
    await waitFor(() => expect(syncRow().textContent).toContain('только что'));

    server.down = true;
    const id = seedMatch();
    store().addHand(id, input({ cardsA: 100 }));
    store().addHand(id, input({ cardsA: 80 }));
    await waitFor(() => expect(syncRow().textContent).toContain('не синхронизировано (3)'));

    server.down = false;
    await user.click(button('Синхронизировать сейчас'));
    await waitFor(() => expect(syncRow().textContent).not.toContain('не синхронизировано'));
    expect(server.syncServer.hands(id)).toHaveLength(2);
  });

  it('по-украински', async () => {
    savedSignIn();
    setSettings({ language: 'uk' });
    const server = fakeServer(profile(), Date.now());
    startAccount({ fetch: server.fetch });
    renderApp({ name: 'profile' });
    await waitFor(() => expect(screen.getByText('Остання синхронізація').closest('.list-row')!.textContent).toContain('щойно'));
    expect(button('Синхронізувати зараз')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/[ыэъё]/);
  });
});
