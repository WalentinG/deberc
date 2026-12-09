// Telegram CloudStorage (колбэки) → KeyValueCloud (промисы). Любая ошибка или молчание Telegram — reject:
// sync покажет «облако недоступно» и попробует позже.

import type { TelegramCloudStorage } from '../telegram';
import type { KeyValueCloud } from './sync';

export function telegramCloud(storage: TelegramCloudStorage, timeoutMs = 15_000): KeyValueCloud {
  function call<T>(run: (cb: (error: string | null, result?: T) => void) => void): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CloudStorage timeout')), timeoutMs);
      const done = (error: string | null, result?: T) => {
        clearTimeout(timer);
        if (error || result === undefined || result === null) reject(new Error(error || 'CloudStorage: empty answer'));
        else resolve(result);
      };
      // SDK бросает исключение сразу, если ключ или значение не проходят по ограничениям.
      try {
        run(done);
      } catch (e) {
        done(String(e));
      }
    });
  }

  return {
    keys: () => call<string[]>((cb) => storage.getKeys(cb)),
    get: async (keys) => {
      const values = await call<Record<string, string>>((cb) => storage.getItems(keys, cb));
      // Для ключа, которого нет, Telegram отдаёт пустую строку.
      return Object.fromEntries(Object.entries(values).filter(([, v]) => typeof v === 'string' && v !== ''));
    },
    set: async (key, value) => {
      if (!(await call<boolean>((cb) => storage.setItem(key, value, cb)))) throw new Error('CloudStorage: not stored');
    },
    remove: async (keys) => {
      if (!(await call<boolean>((cb) => storage.removeItems(keys, cb)))) throw new Error('CloudStorage: not removed');
    },
  };
}
