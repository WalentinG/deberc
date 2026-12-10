// Сервер запускается как `node src/main.ts` без сборки: Node только стирает типы (strip-only).
// enum, namespace, parameter properties и т.п. там падают при старте, хотя tsc и vitest их пропускают.
import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { readdirSync, readFileSync } from 'node:fs'

const { stripTypeScriptTypes } = createRequire(import.meta.url)('node:module') as {
  stripTypeScriptTypes: (code: string, opts?: { mode?: 'strip' | 'transform' }) => string
}

describe('src/*.ts — только стираемый синтаксис TypeScript', () => {
  const dir = new URL('../src/', import.meta.url)
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts'))) {
    it(file, () => {
      expect(() => stripTypeScriptTypes(readFileSync(new URL(file, dir), 'utf8'), { mode: 'strip' })).not.toThrow()
    })
  }
})
