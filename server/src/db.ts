// Минимальное подмножество API Cloudflare D1, которым пользуется сервер.
// В проде сюда приходит настоящий D1Database (binding DB), в тестах и локально —
// обёртка над node:sqlite (см. sqlite.ts). Своих типов вместо @cloudflare/workers-types —
// чтобы не тянуть зависимость ради трёх методов.

export type SqlValue = string | number | null

export interface DbStatement {
  bind(...values: SqlValue[]): DbStatement
  first<T = Record<string, unknown>>(): Promise<T | null>
  run(): Promise<unknown>
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
}

export interface Db {
  prepare(sql: string): DbStatement
}
