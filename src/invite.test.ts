import { describe, expect, it } from 'vitest';
import { inviteCode } from './invite';

describe('код приглашения из start_param и QR', () => {
  it.each([
    ['Ab3dEf9hIjKl', 'Ab3dEf9hIjKl'],
    ['  Ab3dEf9hIjKl  ', 'Ab3dEf9hIjKl'],
    ['https://t.me/Klabor_Deberc_Bot?startapp=Ab3dEf9hIjKl', 'Ab3dEf9hIjKl'],
    ['https://t.me/klabor_bot/app?startapp=Ab3dEf9hIjKl', 'Ab3dEf9hIjKl'],
    ['https://example.com/?tgWebAppStartParam=Ab3dEf9hIjKl', 'Ab3dEf9hIjKl'],
  ])('%s → код', (text, code) => expect(inviteCode(text)).toBe(code));

  it.each(['', null, undefined, 'abc', 'https://t.me/Klabor_Deberc_Bot?startapp', 'https://t.me/x?startapp=../../etc', 'просто текст'])(
    '%s — не приглашение',
    (text) => expect(inviteCode(text)).toBeNull(),
  );
});
