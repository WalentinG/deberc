import { describe, expect, it } from 'vitest';
import { checkSession, PROFILE_KEY, SESSION_KEY, SIGNED_OUT_KEY, sessionStore } from './session';
import { DAY, memoryStorage, NOW, profile, session } from '../test/api';

describe('проверка сохранённой сессии', () => {
  it.each([
    ['нет сессии', null, undefined, 'none'],
    ['20 дней до конца — годна', session({ expiresAt: new Date(NOW + 20 * DAY).toISOString() }), 111, 'valid'],
    ['ровно 7 дней — ещё годна', session({ expiresAt: new Date(NOW + 7 * DAY).toISOString() }), 111, 'valid'],
    ['меньше 7 дней — перевойти заранее', session({ expiresAt: new Date(NOW + 6 * DAY).toISOString() }), 111, 'renew'],
    ['срок вышел', session({ expiresAt: new Date(NOW - 1).toISOString() }), 111, 'expired'],
    ['испорченная дата — как истёкшая', session({ expiresAt: 'когда-нибудь' }), 111, 'expired'],
    ['другой аккаунт Telegram на этом телефоне', session({ userId: 111 }), 222, 'other-user'],
    ['вне Telegram (id неизвестен) — не сравниваем', session(), undefined, 'valid'],
  ] as const)('%s', (_, s, tgId, expected) => {
    expect(checkSession(s, NOW, tgId)).toBe(expected);
  });
});

describe('хранение сессии в localStorage', () => {
  it('отдельные ключи: dn-auth — только token, expiresAt, userId', () => {
    const storage = memoryStorage();
    const store = sessionStore(storage);
    store.save({ ...session(), extra: 'x' } as ReturnType<typeof session>);
    expect(JSON.parse(storage.data.get(SESSION_KEY)!)).toEqual(session());
    expect(store.load()).toEqual(session());
    store.clear();
    expect(store.load()).toBeNull();
  });

  it('профиль кэшируется для показа без сети', () => {
    const store = sessionStore(memoryStorage());
    expect(store.loadProfile()).toBeNull();
    store.saveProfile(profile({ firstName: 'Дима' }));
    expect(store.loadProfile()?.firstName).toBe('Дима');
    store.clearProfile();
    expect(store.loadProfile()).toBeNull();
  });

  it('мусор в ключах — как будто сессии нет', () => {
    const storage = memoryStorage();
    storage.setItem(SESSION_KEY, '{нет');
    storage.setItem(PROFILE_KEY, JSON.stringify({ id: 'x' }));
    const store = sessionStore(storage);
    expect(store.load()).toBeNull();
    expect(store.loadProfile()).toBeNull();
    storage.setItem(SESSION_KEY, JSON.stringify({ token: '', expiresAt: 'x', userId: 1 }));
    expect(store.load()).toBeNull();
  });

  it('«вышел на этом телефоне» — флаг ставится и снимается', () => {
    const storage = memoryStorage();
    const store = sessionStore(storage);
    expect(store.signedOut()).toBe(false);
    store.setSignedOut(true);
    expect(storage.data.get(SIGNED_OUT_KEY)).toBe('1');
    expect(store.signedOut()).toBe(true);
    store.setSignedOut(false);
    expect(store.signedOut()).toBe(false);
  });

  it('localStorage недоступен — без исключений, просто без сессии', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    const store = sessionStore(broken);
    expect(() => store.save(session())).not.toThrow();
    expect(store.load()).toBeNull();
    expect(store.signedOut()).toBe(false);
  });
});
