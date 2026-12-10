// Аналитика в тестах: заглушка-адаптер, собирающий события (вместо PostHog / GA4).

import { setAdapters, setContext } from '../analytics/core';
import { memoryAdapter, type Recorded } from '../analytics/memory';

/** Подключает заглушку и возвращает её: events — всё, что ушло бы в сервис. Снимается в setup.ts после теста. */
export function recordAnalytics() {
  const sink = memoryAdapter();
  setContext({ anonId: 'test-device', distinctId: 'test-device', sessionId: 'test-session' });
  setAdapters([sink]);
  return {
    sink,
    events: sink.events,
    names: () => sink.names(),
    /** Свойства всех событий с этим именем. */
    of: (name: string) => sink.events.filter((e: Recorded) => e.name === name).map((e) => e.props),
    /** Все строки, которые ушли бы наружу (значения свойств событий и пользователя). */
    strings: () => sink.events.flatMap((e) => Object.values(e.props)).filter((v): v is string => typeof v === 'string'),
  };
}
