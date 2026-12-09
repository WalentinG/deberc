import type { CombinationKind, TeamId } from './types';

// Разбор сдачи, продиктованной голосом (через диктовку клавиатуры телефона) или набранной текстом:
//   «мы сто двенадцать терц», «Вы 56 бэйт», «мы 90 два терца белла», «ми сто дванадцять терц».
// Чистая функция без React: экран сам применяет результат к форме и показывает, что понял.
//
// Как читаем фразу:
// - первая названная команда — «играли»; дальше слова относятся к последней названной команде;
// - число — то, что ввели бы в поле очков: очки команды вместе с «за слово»;
// - «два терца», «2 терца» — количество комбинаций;
// - бэйт / лыжа / партия — особые случаи.

export interface VoiceParse {
  /** Кто играл — первая названная команда. */
  playing: TeamId | null;
  /** Очки (как в поле ввода — вместе с «за слово») и чьи они. */
  points: { team: TeamId; value: number } | null;
  combos: Record<TeamId, CombinationKind[]>;
  bella: TeamId | null;
  ski: TeamId | null;
  bait: boolean;
  closing: TeamId | null;
  /** Слова, которые не поняли (показываем пользователю). */
  unknown: string[];
}

const UNITS: Record<string, number> = {
  ноль: 0, нуль: 0,
  один: 1, одна: 1, одно: 1,
  два: 2, две: 2, дві: 2, дви: 2,
  три: 3,
  четыре: 4, чотири: 4,
  пять: 5,
  шесть: 6, шість: 6,
  семь: 7, сім: 7,
  восемь: 8, вісім: 8,
  девять: 9,
  десять: 10,
  одиннадцать: 11, одинадцять: 11,
  двенадцать: 12, дванадцять: 12,
  тринадцать: 13, тринадцять: 13,
  четырнадцать: 14, чотирнадцять: 14,
  пятнадцать: 15, пятнадцять: 15,
  шестнадцать: 16, шістнадцять: 16,
  семнадцать: 17, сімнадцять: 17,
  восемнадцать: 18, вісімнадцять: 18,
  девятнадцать: 19, девятнадцять: 19,
};
const TENS: Record<string, number> = {
  двадцать: 20, двадцять: 20,
  тридцать: 30, тридцять: 30,
  сорок: 40,
  пятьдесят: 50, пятдесят: 50,
  шестьдесят: 60, шістдесят: 60,
  семьдесят: 70, сімдесят: 70,
  восемьдесят: 80, вісімдесят: 80,
  девяносто: 90, девяносто_: 90,
};
const HUNDREDS: Record<string, number> = { сто: 100, двести: 200, двісті: 200, триста: 300 };

const COMBO_WORDS: Record<string, CombinationKind> = {};
for (const w of ['терц', 'терца', 'терцы', 'терцов', 'терци', 'терців', 'терцом']) COMBO_WORDS[w] = 'terz';
for (const w of ['полтина', 'полтины', 'полтинник', 'полтинника', 'полтинники', 'полтос', 'полтишка', 'берц', 'берца', 'полтинник_'])
  COMBO_WORDS[w] = 'fifty';
for (const w of ['сотня', 'сотни', 'сотку', 'сотка', 'соток']) COMBO_WORDS[w] = 'hundred';

const BELLA = new Set(['белла', 'бела', 'бэлла', 'бэла', 'белу', 'беллу', 'белла_']);
const BAIT = new Set(['бэйт', 'бейт', 'байт', 'бэйд', 'байд', 'бейд', 'болт', 'бэйта', 'байта']);
const SKI = new Set(['лыжа', 'лыжу', 'лыжи', 'лижа', 'лижу', 'лижі']);
const CLOSING = new Set(['партия', 'партію', 'партию', 'партія']);
/** Слова-связки, которые можно пропускать. */
const FILLER = new Set([
  'и', 'і', 'й', 'а', 'плюс', 'еще', 'ещё', 'ще', 'у', 'в', 'с', 'со', 'з', 'за', 'слово', 'очков', 'очки', 'очка',
  'играли', 'играл', 'грали', 'грав', 'сыграли', 'зіграли', 'играют', 'было', 'было_', 'на', 'это', 'то', 'вот',
  'карт', 'картах', 'взятках', 'итого', 'всего', 'разом', 'и_',
]);

const US = new Set(['мы', 'нас', 'наши', 'наша', 'нам', 'ми', 'наші', 'мы_']);
const THEM = new Set(['вы', 'вас', 'ваши', 'ваша', 'вам', 'ви', 'ваші', 'они', 'їх', 'вони', 'соперники', 'суперники']);

export function normalize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/['’ʼ`]/g, '')
    .replace(/[.,!?;:«»"()–—-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/** Пытается прочитать число с позиции i (цифрами или словами). Возвращает значение и сколько слов съели. */
function readNumber(words: string[], i: number): { value: number; used: number } | null {
  const w = words[i]!;
  if (/^\d{1,3}$/.test(w)) return { value: Number(w), used: 1 };
  let value = 0;
  let used = 0;
  let stage = 0; // 0 — ждём сотни, 1 — десятки, 2 — единицы
  for (let j = i; j < words.length; j++) {
    const x = words[j]!;
    if (stage === 0 && x in HUNDREDS) {
      value += HUNDREDS[x]!;
      stage = 1;
    } else if (stage <= 1 && x in TENS) {
      value += TENS[x]!;
      stage = 2;
    } else if (stage <= 2 && x in UNITS) {
      value += UNITS[x]!;
      stage = 3;
    } else break;
    used++;
    if (stage === 3) break;
  }
  return used > 0 ? { value, used } : null;
}

/** Команда по слову: «мы/вы» или название команды (первое слово названия). */
function teamOf(word: string, names: Record<TeamId, string>): TeamId | null {
  for (const t of ['A', 'B'] as const) {
    const first = normalize(names[t])[0];
    if (first && first === word) return t;
  }
  if (US.has(word)) return 'A';
  if (THEM.has(word)) return 'B';
  return null;
}

export function parseVoice(text: string, names: Record<TeamId, string>): VoiceParse {
  const words = normalize(text);
  const res: VoiceParse = {
    playing: null,
    points: null,
    combos: { A: [], B: [] },
    bella: null,
    ski: null,
    bait: false,
    closing: null,
    unknown: [],
  };
  let current: TeamId | null = null;
  const team = (): TeamId => current ?? res.playing ?? 'A';

  for (let i = 0; i < words.length; ) {
    const w = words[i]!;
    const t = teamOf(w, names);
    if (t) {
      current = t;
      if (res.playing === null) res.playing = t;
      i++;
      continue;
    }
    const num = readNumber(words, i);
    if (num) {
      const next = words[i + num.used];
      // «два терца» — количество комбинаций.
      if (next && next in COMBO_WORDS && num.value >= 1 && num.value <= 3) {
        for (let k = 0; k < num.value; k++) res.combos[team()].push(COMBO_WORDS[next]!);
        i += num.used + 1;
        continue;
      }
      res.points = { team: team(), value: num.value };
      i += num.used;
      continue;
    }
    if (w in COMBO_WORDS) res.combos[team()].push(COMBO_WORDS[w]!);
    else if (BELLA.has(w)) res.bella = team();
    else if (BAIT.has(w)) res.bait = true;
    else if (SKI.has(w)) res.ski = team();
    else if (CLOSING.has(w)) res.closing = team();
    else if (!FILLER.has(w)) res.unknown.push(w);
    i++;
  }
  return res;
}

/** Ничего полезного не распознали. */
export const isEmptyParse = (p: VoiceParse) =>
  p.playing === null &&
  p.points === null &&
  p.combos.A.length + p.combos.B.length === 0 &&
  p.bella === null &&
  p.ski === null &&
  !p.bait &&
  p.closing === null;
