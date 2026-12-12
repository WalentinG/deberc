// Українська. Ключ — російський рядок з коду, {0}, {1}… — змінні частини.
// Терміни: сдача → роздача, бэйт → бейт (болт), лыжа → лижа, белла → бела, висяк → висяк, терц, полтина, сотня.
//
// Словарь разбит по разделам интерфейса: новую строку добавляй в файл своего раздела (ищи соседние строки поиском).
// Один ключ — в одном разделе: повтор ловит i18n.test.ts.

import type { Dict } from './dict';
import { common } from './common';
import { confirm } from './confirm';
import { home } from './home';
import { ledger } from './ledger';
import { hand } from './hand';
import { errors } from './errors';
import { rules } from './rules';
import { ledgerView } from './ledgerView';
import { newMatch } from './newMatch';
import { end } from './end';
import { settings } from './settings';
import { achievements } from './achievements';
import { stake } from './stake';
import { series } from './series';
import { roundRobin } from './roundRobin';
import { account } from './account';
import { sharing } from './sharing';
import { matchSettings } from './matchSettings';

/** Разделы словаря по именам файлов. */
export const UK_SECTIONS: Record<string, Dict> = { common, confirm, home, ledger, hand, errors, rules, ledgerView, newMatch, end, settings, achievements, stake, series, roundRobin, account, sharing, matchSettings };

export const UK: Dict = Object.assign({}, ...Object.values(UK_SECTIONS));
