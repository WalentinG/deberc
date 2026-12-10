// Продуктовая аналитика: см. docs/ANALYTICS.md.
export { track, screen, identify, setUserProps, setEnabled, isEnabled, flush } from './core';
export type { EventName, EventProps } from './events';
export { uiKey } from './uiKey';
