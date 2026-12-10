// Адаптеры-заглушки: память (юнит-тесты) и массив в window (приёмочные тесты, см. e2e/analytics.spec.ts).

import type { Adapter, AnalyticsEvent, Props } from './core';

export interface Recorded {
  type: 'event' | 'screen' | 'user' | 'identify';
  name: string;
  props: Props;
}

/** Собирает всё, что ушло бы в сервис. */
export function memoryAdapter(sink: Recorded[] = []): Adapter & { events: Recorded[]; names(): string[]; clear(): void } {
  return {
    name: 'memory',
    events: sink,
    capture: (e: AnalyticsEvent) => void sink.push({ type: e.kind, name: e.kind === 'screen' ? 'screen_view' : e.name, props: e.props }),
    setUserProps: (props: Props) => void sink.push({ type: 'user', name: '$set', props }),
    identify: (ctx) => void sink.push({ type: 'identify', name: '$identify', props: { id: ctx.distinctId } }),
    names: () => sink.filter((r) => r.type === 'event' || r.type === 'screen').map((r) => r.name),
    clear: () => void sink.splice(0),
  };
}

/** Имя массива в window для приёмочных тестов: тест создаёт его до загрузки приложения (addInitScript). */
export const E2E_SINK = '__KLABOR_ANALYTICS__';

/** Заглушка для e2e: включается, только если массив уже лежит в window (в проде его нет). */
export function windowSinkAdapter(): Adapter | null {
  if (typeof window === 'undefined') return null;
  const sink = (window as unknown as Record<string, unknown>)[E2E_SINK];
  return Array.isArray(sink) ? memoryAdapter(sink as Recorded[]) : null;
}
