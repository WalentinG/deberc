import type { AchievementIcon } from '../domain/achievements';
import { ICONS } from './marks/icons';

// Значки ачивок — в том же стиле, что линейные пометки записки (marks/icons.ts): контур 24×24, currentColor.
// Лыжа, белла, полтина, сотня, висяк и болт — те же значки, что в записке (иногда с модификатором).
const L = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';

/** Значок записки поменьше и со сдвигом — чтобы рядом поместился модификатор. */
const scaled = (svg: string, k: number, x: number, y: number) => `<g transform="translate(${x} ${y}) scale(${k})">${svg}</g>`;

export const ACHIEVEMENT_ICONS: Record<AchievementIcon, string> = {
  ski: ICONS.line.ski,
  // Лыжа и флажок инструктора.
  skiInstructor:
    scaled(ICONS.line.ski, 0.82, 4.3, 4.3) + `<g ${L}><path d="M4 11V2.8"/><path d="M4 3.2l4.6 1.6L4 6.6"/></g>`,
  bella: ICONS.line.bella,
  fifty: ICONS.line.fifty,
  hundred: ICONS.line.hundred,
  // Терц и три искры над ним.
  terzVolley: scaled(ICONS.line.terz, 0.85, 1.8, 4.6) + `<g ${L}><path d="M6 4.5v-2M12 4.2V1.8M18 4.5v-2"/></g>`,
  // Облачко речи со звёздочкой.
  word: `<g ${L}><path d="M4 5.5h16v10.5h-8.5L7 20v-4H4z"/><path d="M12 7.8v5.4M9.6 9.1l4.8 2.8M14.4 9.1l-4.8 2.8"/></g>`,
  // Облачко речи с многоточием.
  talker: `<g ${L}><path d="M4 5.5h16v10.5h-8.5L7 20v-4H4z"/></g><g fill="currentColor"><circle cx="8.5" cy="10.8" r="1.2"/><circle cx="12" cy="10.8" r="1.2"/><circle cx="15.5" cy="10.8" r="1.2"/></g>`,
  hanging: ICONS.line.hanging,
  bolt: ICONS.line.bait,
  // Два болта рядом.
  twoBolts: scaled(ICONS.line.bait, 0.72, -1, 3.4) + scaled(ICONS.line.bait, 0.72, 8.4, 3.4),
  // Планета с кольцом.
  mars: `<g ${L}><circle cx="12" cy="12" r="5.5"/><path d="M7 14.8c-2.6 1.6-4.1 3-3.6 3.8.8 1.2 5.3-.3 10.1-3.4s8-6.5 7.2-7.7c-.5-.8-2.5-.5-5.1.6"/></g>`,
  // Перечёркнутая капля.
  dry: `<g ${L}><path d="M12 3.5c3 3.6 5.5 6.6 5.5 10a5.5 5.5 0 0 1-11 0c0-3.4 2.5-6.4 5.5-10z"/><path d="M5 5l14 14"/></g>`,
  // Щит с галочкой.
  shield: `<g ${L}><path d="M12 3l7 2.5V11c0 4.4-2.9 7.9-7 10-4.1-2.1-7-5.6-7-10V5.5z"/><path d="M8.8 12l2.3 2.3 4.2-4.6"/></g>`,
  // Просели и поднялись.
  comeback: `<g ${L}><path d="M3 7l5 9.5 5-4.5 7-6"/><path d="M15.5 6H20v4.5"/></g>`,
  // Подкова.
  lucky: `<g ${L}><path d="M6 20.5h3.2V12a2.8 2.8 0 0 1 5.6 0v8.5H18V12a6 6 0 0 0-12 0z"/></g>`,
  // Прицел.
  sniper: `<g ${L}><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></g>`,
  // Молния.
  fast: `<g ${L}><path d="M13.5 2.5 5.5 13.5h6l-1 8 8-11h-6z"/></g>`,
  // Финишный флажок в клетку.
  marathon: `<g ${L}><path d="M5 21.5V3"/><path d="M5 4h14v9H5"/><path d="M5 8.5h14M9.7 4v9M14.3 4v9"/></g><g fill="currentColor" opacity=".55"><path d="M5 4h4.7v4.5H5zM14.3 4H19v4.5h-4.7zM9.7 8.5h4.6V13H9.7z"/></g>`,
  // Волна.
  wave: `<g ${L}><path d="M2.5 15c2.2 0 2.6-3 4.8-3s2.6 3 4.7 3 2.6-3 4.7-3 2.6 3 4.8 3"/><path d="M2.5 19.5c2.2 0 2.6-3 4.8-3s2.6 3 4.7 3 2.6-3 4.7-3 2.6 3 4.8 3"/><path d="M5 9.5c1.4-4.3 5.3-6.5 9.5-6 2.7.3 4.6 2 4.9 4.2-1.7-.9-3.6-.6-4.6.8"/></g>`,
  // Карта с короной.
  trumpAce: `<g ${L}><rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M8.5 15.5 8 9.5l2.3 1.7L12 8.5l1.7 2.7L16 9.5l-.5 6z"/></g>`,
  // Три звезды.
  stars: `<g ${L}><path d="M12 2.5l1.6 3.4 3.6.4-2.7 2.5.8 3.6L12 10.6l-3.3 1.8.8-3.6-2.7-2.5 3.6-.4z"/><path d="M6 13.5l1.1 2.3 2.4.3-1.8 1.6.5 2.4L6 18.9l-2.2 1.2.5-2.4-1.8-1.6 2.4-.3z"/><path d="M18 13.5l1.1 2.3 2.4.3-1.8 1.6.5 2.4-2.2-1.2-2.2 1.2.5-2.4-1.8-1.6 2.4-.3z"/></g>`,
  medal: `<g ${L}><circle cx="12" cy="14.5" r="5.5"/><path d="M8.5 3.5L11 9M15.5 3.5L13 9"/></g>`,
};
