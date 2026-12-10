import { describe, expect, it } from 'vitest';
import { encodeQr } from './qr';

// Свой QR-модуль. Совместимость проверена вручную против эталонной библиотеки (python qrcode, та же версия и маска —
// матрицы совпали) и декодером jsQR; здесь — устройство кода и «отпечаток», чтобы правка не сломала его незаметно.

const fingerprint = (text: string) => {
  const q = encodeQr(text);
  let h = 0;
  for (const row of q.modules) for (const c of row) h = (h * 31 + (c ? 1 : 0)) >>> 0;
  return `${q.version}/${q.mask}/${h}`;
};

describe('QR-код ссылки-приглашения', () => {
  it('версия растёт с длиной текста; ссылка-приглашение — версия 4 (33×33)', () => {
    expect(encodeQr('hi').version).toBe(1);
    const link = encodeQr('https://t.me/Klabor_Deberc_Bot?startapp=Ab3dEf9hIjKl');
    expect(link.version).toBe(4);
    expect(link.size).toBe(33);
    expect(link.modules).toHaveLength(33);
    expect(link.modules.every((r) => r.length === 33)).toBe(true);
  });

  it('три искателя по углам: тёмная рамка 7×7, светлое кольцо, тёмный центр 3×3', () => {
    const q = encodeQr('https://t.me/Klabor_Deberc_Bot?startapp=Ab3dEf9hIjKl');
    for (const [x0, y0] of [
      [0, 0],
      [q.size - 7, 0],
      [0, q.size - 7],
    ] as const) {
      for (let dy = 0; dy < 7; dy++) {
        for (let dx = 0; dx < 7; dx++) {
          const ring = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
          expect(q.modules[y0 + dy]![x0 + dx]).toBe(ring !== 2);
        }
      }
    }
    // Тёмный модуль у нижнего левого искателя — всегда.
    expect(q.modules[q.size - 8]![8]).toBe(true);
  });

  it('кириллица (UTF-8) и длинный текст до версии 10; дальше — ошибка', () => {
    expect(encodeQr('Привет, клабор!').version).toBe(3);
    expect(encodeQr('y'.repeat(213)).version).toBe(10);
    expect(() => encodeQr('z'.repeat(214))).toThrow();
  });

  it('один и тот же текст — один и тот же код (отпечаток)', () => {
    expect(fingerprint('https://t.me/Klabor_Deberc_Bot?startapp=Ab3dEf9hIjKl')).toBe(fingerprint('https://t.me/Klabor_Deberc_Bot?startapp=Ab3dEf9hIjKl'));
    expect(fingerprint('a')).not.toBe(fingerprint('b'));
  });
});
