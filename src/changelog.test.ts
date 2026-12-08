import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHANGELOG } from './changelog';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

describe('changelog', () => {
  it('верхняя запись — текущая версия из package.json (каждый релиз описан)', () => {
    expect(CHANGELOG[0]?.version).toBe(pkg.version);
  });

  it('версии идут по убыванию и не повторяются', () => {
    const key = (v: string) => v.split('.').map((n) => n.padStart(4, '0')).join('.');
    const versions = CHANGELOG.map((r) => key(r.version));
    expect([...versions].sort().reverse()).toEqual(versions);
    expect(new Set(versions).size).toBe(versions.length);
  });

  it('скриншоты лежат в public/', () => {
    for (const r of CHANGELOG) {
      for (const img of r.images ?? []) {
        expect(() => readFileSync(new URL(`../public/${img.src}`, import.meta.url))).not.toThrow();
      }
    }
  });
});
