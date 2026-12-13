import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { waitFor } from '@testing-library/react';
import { startAccount, stopAccount } from '../api';
import { PROFILE_KEY, SESSION_KEY } from '../api/session';
import type { SyncChange } from '../api/client';
import { input } from '../test/builders';
import { fakeServer, profile, session } from '../test/api';
import { seedMatch, seedRoundRobin, setSettings } from '../test/store';
import { button, currentScreen, freshApp, matchById, queryButton, renderApp, screen, store, within } from '../test/ui';

// Общий доступ глазами игрока: «Общий доступ» (роль, QR, участники), приглашение, зритель, «За столом», «С кем играл».
// Сервер — заглушка fakeServer (src/test/syncServer.ts): Алиса (111) — этот телефон, Боб (222) — «другой телефон».

const API = 'https://api.test';
const ALICE = profile();
const BOB = { id: 222, firstName: 'Bob', lastName: null, username: 'bob', photoUrl: null };

function savedSignIn() {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session({}, Date.now())));
  localStorage.setItem(PROFILE_KEY, JSON.stringify(ALICE));
}

/** Сервер с Бобом. */
function serverWithBob() {
  const server = fakeServer(ALICE, Date.now());
  server.syncServer.addUser(ALICE);
  server.syncServer.addUser(BOB);
  return server;
}

const bobsMatch = (id = 'bm', names: [string, string] = ['Они', 'Мы']): SyncChange[] => [
  {
    type: 'match',
    id,
    updatedAt: 5,
    data: {
      createdAt: 5,
      teams: { A: { name: names[0], players: ['', ''] }, B: { name: names[1], players: ['', ''] } },
      rules: store().defaultRules,
      firstDealer: 'A',
      finishedAt: null,
    },
  },
  { type: 'hand', id: 'h1', matchId: id, updatedAt: 6, data: { createdAt: 6, input: input({ cardsA: 120 }) } },
];

/** Боб зовет Алису в свою партию и Алиса принимает (на сервере). */
function bobSharesWithAlice(server: ReturnType<typeof serverWithBob>, role: 'viewer' | 'editor', id = 'bm') {
  server.syncServer.handle({ cursor: '0', changes: bobsMatch(id) }, BOB.id);
  const inv = server.syncServer.route('POST', '/v1/invites', { entity: 'match', id, role }, BOB.id)!.body as { code: string };
  server.syncServer.route('POST', `/v1/invites/${inv.code}/accept`, undefined, ALICE.id);
  return inv.code;
}

beforeEach(() => freshApp());
afterEach(() => {
  stopAccount();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('сервер не настроен', () => {
  it('ни «Общего доступа», ни «За столом» — все как раньше', async () => {
    vi.stubEnv('VITE_API_URL', '');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    savedSignIn();
    startAccount();
    const id = seedMatch();
    const user = renderApp({ name: 'scoresheet', matchId: id });
    await user.click(button('Еще'));
    expect(queryButton(/Общий доступ/)).toBeNull();
    expect(screen.queryByText('Зритель · только смотрите')).toBeNull();
    store().startDraft();
    store().go({ name: 'newMatch' });
    expect(await screen.findByText('Новая партия')).toBeTruthy();
    expect(screen.queryByText('За столом')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('сервер настроен, вошли', () => {
  beforeEach(() => vi.stubEnv('VITE_API_URL', API));

  it('владелец делится круговой как зритель: одна ссылка на всю круговую, QR со ссылкой startapp', async () => {
    savedSignIn();
    const server = serverWithBob();
    const { id: rrId } = seedRoundRobin(['Аня', 'Боря', 'Вера', 'Гена'], [{ layout: 0 }]);
    startAccount({ fetch: server.fetch });
    const user = renderApp({ name: 'roundRobin', id: rrId });
    await waitFor(() => expect(server.syncServer.matches()).toHaveLength(1));
    // Три действия — три значка (без «⋯»): «Поделиться», «Общий доступ», «Закончить круговую».
    await user.click(button('Общий доступ'));
    expect(currentScreen()).toEqual({ name: 'share', entity: 'roundRobin', id: rrId });

    await user.click(await screen.findByRole('button', { name: 'Зритель' }));
    await user.click(button('Показать QR'));
    const qr = await screen.findByRole('img', { name: 'QR-код приглашения' });
    const link = qr.getAttribute('data-qr-text')!;
    expect(link).toMatch(/^https:\/\/t\.me\/Klabor_Deberc_Bot\?startapp=INV\d{9}$/);
    expect(screen.getByTestId('invite-link').textContent).toBe(link);
    const code = link.split('=')[1]!;
    expect(server.syncServer.invites.get(code)).toMatchObject({ entity: 'roundRobin', id: rrId, role: 'viewer' });
    // Ссылка появилась в «Действующих ссылках».
    expect(await screen.findByText('Действующие ссылки')).toBeTruthy();
  });

  it('участники: Боб принял ссылку зрителя — владелец делает его редактором и убирает', async () => {
    savedSignIn();
    const server = serverWithBob();
    const id = seedMatch({ names: { A: 'Вв', B: 'Жж' } });
    startAccount({ fetch: server.fetch });
    await waitFor(() => expect(server.syncServer.matches()).toHaveLength(1));
    const inv = server.syncServer.route('POST', '/v1/invites', { entity: 'match', id, role: 'viewer' }, ALICE.id)!.body as { code: string };
    server.syncServer.route('POST', `/v1/invites/${inv.code}/accept`, undefined, BOB.id);

    const user = renderApp({ name: 'share', entity: 'match', id });
    const members = await screen.findByRole('list', { name: 'Участники' });
    await waitFor(() => expect(within(members).getAllByRole('listitem')).toHaveLength(2));
    expect(members.textContent).toContain('Alice Doe (вы)');
    expect(members.textContent).toContain('владелец');
    await user.click(within(members).getByRole('listitem', { name: 'Bob, зритель' }));
    await user.click(button(/Сделать редактором/));
    await waitFor(() => expect(server.syncServer.roleFor('match', id, BOB.id)).toBe('editor'));
    await waitFor(() => expect(screen.getByRole('listitem', { name: 'Bob, редактор' })).toBeTruthy());

    await user.click(screen.getByRole('listitem', { name: 'Bob, редактор' }));
    await user.click(button(/Убрать из участников/));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Убрать' }));
    await waitFor(() => expect(server.syncServer.roleFor('match', id, BOB.id)).toBeNull());
  });

  it('зритель: партия Боба видна, но без «+ Сдача», правки и удаления; метка «Зритель»', async () => {
    savedSignIn();
    const server = serverWithBob();
    bobSharesWithAlice(server, 'viewer');
    startAccount({ fetch: server.fetch });
    const user = renderApp();
    await waitFor(() => expect(store().shared.matches.bm?.role).toBe('viewer'));
    store().go({ name: 'scoresheet', matchId: 'bm' });
    expect(await screen.findByText('Зритель · только смотрите')).toBeTruthy();
    expect(queryButton('+ Сдача')).toBeNull();
    expect(queryButton('Отменить последнюю сдачу')).toBeNull();
    // Зрителю — «Вид записки» и «Поделиться» значками; «Общий доступ» и «Настройки» — в «⋯». Удалить и завершить нельзя.
    expect(queryButton('Вид записки')).toBeTruthy();
    await user.click(button('Еще'));
    expect(queryButton(/Удалить партию/)).toBeNull();
    expect(queryButton(/Завершить партию/)).toBeNull();
    expect(queryButton(/^Общий доступ/)).toBeTruthy();
  });

  it('редактор: пишет сдачи в партию Боба — сдача уходит на сервер', async () => {
    savedSignIn();
    const server = serverWithBob();
    bobSharesWithAlice(server, 'editor');
    startAccount({ fetch: server.fetch, sync: { debounceMs: 10 } });
    renderApp();
    await waitFor(() => expect(store().shared.matches.bm?.role).toBe('editor'));
    store().go({ name: 'scoresheet', matchId: 'bm' });
    expect(await screen.findByRole('button', { name: '+ Сдача' })).toBeTruthy();
    expect(screen.queryByText('Зритель · только смотрите')).toBeNull();
    store().addHand('bm', input({ cardsA: 70 }));
    await waitFor(() => expect(server.syncServer.hands('bm')).toHaveLength(2));
  });

  it('владелец убрал из участников — партия пропадает с телефона', async () => {
    savedSignIn();
    const server = serverWithBob();
    bobSharesWithAlice(server, 'viewer');
    startAccount({ fetch: server.fetch });
    renderApp();
    await waitFor(() => expect(store().shared.matches.bm).toBeTruthy());
    expect(store().matches.map((m) => m.id)).toEqual(['bm']);
    server.syncServer.route('DELETE', `/v1/members/match/bm/${ALICE.id}`, undefined, BOB.id);
    const { sharing } = await import('../api');
    await sharing.refresh();
    await waitFor(() => expect(store().matches).toEqual([]));
    // Отметки об удалении нет: на сервере партия жива, удалять ее никто не просил.
    expect(store().deleted.bm).toBeUndefined();
  });

  it('приглашение: кто зовет, что за партия, роль — «Присоединиться» открывает записку', async () => {
    savedSignIn();
    const server = serverWithBob();
    server.syncServer.handle({ cursor: '0', changes: bobsMatch() }, BOB.id);
    const inv = server.syncServer.route('POST', '/v1/invites', { entity: 'match', id: 'bm', role: 'editor' }, BOB.id)!.body as { code: string };
    startAccount({ fetch: server.fetch });
    const user = renderApp({ name: 'invite', code: inv.code });
    expect(await screen.findByText('Bob зовет вас')).toBeTruthy();
    expect(screen.getByText('партия «Они — Мы»')).toBeTruthy();
    expect(screen.getByText('Роль: редактор — может записывать сдачи')).toBeTruthy();
    await user.click(button('Присоединиться'));
    await waitFor(() => expect(currentScreen()).toEqual({ name: 'scoresheet', matchId: 'bm' }));
    expect(matchById('bm').hands).toHaveLength(1);
    expect(server.syncServer.roleFor('match', 'bm', ALICE.id)).toBe('editor');
  });

  it('просроченное или отозванное приглашение — понятное пояснение', async () => {
    savedSignIn();
    const server = serverWithBob();
    server.syncServer.handle({ cursor: '0', changes: bobsMatch() }, BOB.id);
    const inv = server.syncServer.route('POST', '/v1/invites', { entity: 'match', id: 'bm', role: 'viewer' }, BOB.id)!.body as { code: string };
    server.syncServer.invites.get(inv.code)!.expiresAt = 0;
    startAccount({ fetch: server.fetch });
    renderApp({ name: 'invite', code: inv.code });
    expect(await screen.findByText('Срок приглашения истек — попросите новую ссылку.')).toBeTruthy();
    expect(queryButton('Присоединиться')).toBeNull();
  });

  it('игроки: в списке под полем — «С кем играл» с аватарками; выбрали — у партии его userId; в профиле — список', async () => {
    savedSignIn();
    const server = serverWithBob();
    bobSharesWithAlice(server, 'viewer', 'old');
    startAccount({ fetch: server.fetch });
    store().startDraft();
    const user = renderApp({ name: 'newMatch' });
    await user.click(screen.getByLabelText('Игрок 1'));
    const picker = await screen.findByRole('listbox', { name: 'С кем играл' });
    await user.click(await within(picker).findByRole('option', { name: 'Alice' }));
    await user.click(screen.getByRole('option', { name: 'Bob' }));
    // Выбранного второй раз не предлагают.
    expect(screen.queryByRole('option', { name: 'Bob' })).toBeNull();
    expect((screen.getByLabelText('Игрок 2') as HTMLInputElement).value).toBe('Bob');
    expect(screen.getByText('Игроки с аккаунтом получат доступ к записке — смогут записывать сдачи')).toBeTruthy();
    await user.click(button('Начать партию'));
    const created = store().matches.find((m) => m.id !== 'old')!;
    expect(created.teams.A).toMatchObject({ name: 'Alice·Bob', players: ['Alice', 'Bob'], userIds: [ALICE.id, BOB.id] });
    expect(created.teams.B.userIds).toBeUndefined();

    store().go({ name: 'profile' });
    const list = await screen.findByRole('list', { name: 'С кем играл' });
    expect(list.textContent).toContain('Bob');
    expect(list.textContent).toContain('@bob');
  });

  it('нет связи: поделиться нельзя (мягкое пояснение), а выбор из кэша «С кем играл» работает', async () => {
    savedSignIn();
    const server = serverWithBob();
    store();
    const id = seedMatch();
    // Кэш с прошлого раза.
    const { useStore } = await import('../store');
    useStore.setState({ people: { userId: ALICE.id, list: [{ ...BOB, lastPlayedAt: null }] } });
    server.down = true;
    startAccount({ fetch: server.fetch });
    renderApp({ name: 'share', entity: 'match', id });
    expect(await screen.findByText(/Поделиться можно, когда есть связь с сервером/)).toBeTruthy();
    expect(queryButton('Показать QR')).toBeNull();
    store().startDraft();
    store().go({ name: 'newMatch' });
    const field = await screen.findByLabelText('Игрок 1');
    field.focus();
    expect(await screen.findByRole('option', { name: 'Bob' })).toBeTruthy();
  });

  it('по-украински: «Спільний доступ», участники, приглашение — без непереведенных строк', async () => {
    savedSignIn();
    setSettings({ language: 'uk' });
    const server = serverWithBob();
    server.syncServer.handle({ cursor: '0', changes: bobsMatch('bm', ['Одеса', 'Київ']) }, BOB.id);
    const inv = server.syncServer.route('POST', '/v1/invites', { entity: 'match', id: 'bm', role: 'viewer' }, BOB.id)!.body as { code: string };
    const id = seedMatch();
    startAccount({ fetch: server.fetch });
    const user = renderApp({ name: 'share', entity: 'match', id });
    await user.click(await screen.findByRole('button', { name: 'Показати QR' }));
    await screen.findByRole('img', { name: 'QR-код запрошення' });
    await screen.findByRole('list', { name: 'Учасники' });
    const text = document.body.textContent!;
    expect(text.match(/.{0,30}[ыэъё].{0,30}/g)).toBeNull();
    store().go({ name: 'invite', code: inv.code });
    expect(await screen.findByText('Bob кличе вас')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/[ыэъё]/);
  });

  it('партия круговой: «Общий доступ» в записке зовет сразу во всю круговую', async () => {
    savedSignIn();
    const server = serverWithBob();
    const { ids, id: rrId } = seedRoundRobin(['Аня', 'Боря', 'Вера', 'Гена'], [{ layout: 0 }]);
    startAccount({ fetch: server.fetch });
    const user = renderApp({ name: 'scoresheet', matchId: ids[0]! });
    await user.click(button('Еще'));
    await user.click(button(/Общий доступ/));
    expect(currentScreen()).toEqual({ name: 'share', entity: 'roundRobin', id: rrId });
  });

  it('открыли по ссылке (startapp) — сразу «Приглашение»', async () => {
    savedSignIn();
    const server = serverWithBob();
    vi.stubGlobal('location', { ...window.location, search: '?startapp=Ab3dEf9hIjKl' });
    startAccount({ fetch: server.fetch });
    renderApp();
    await waitFor(() => expect(currentScreen()).toEqual({ name: 'invite', code: 'Ab3dEf9hIjKl' }));
    expect(await screen.findByText('Приглашение не найдено — проверьте ссылку.')).toBeTruthy();
  });
});
