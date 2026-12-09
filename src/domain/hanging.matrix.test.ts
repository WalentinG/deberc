import { describe, expect, it } from 'vitest';
import { hand, hands, klabor } from '../test/builders';
import { applyHanging, DEFAULT_HANGING_MODE, HANGING_MODE_TITLES, HANGING_POLICIES, type HangingMode } from './hanging';
import { computeMatch } from './scoring';
import type { HandOutcome, TeamId } from './types';

const TEAMS = ['A', 'B'] as const;
const other = (t: TeamId): TeamId => (t === 'A' ? 'B' : 'A');
const raw = { A: 91, B: 91 };
const POINTS = 81;

describe('applyHanging carry: исход × чей висяк × кто играл', () => {
  // Кому достаются висячие очки: 'owner' — владельцу, 'opponent' — его соперникам, 'nobody' — никому.
  // sameTeam — висяк у тех, кто играл эту сдачу.
  const TABLE: { outcome: HandOutcome; sameTeam: boolean; gets: 'owner' | 'opponent' | 'nobody'; out: 'none' | 'kept' | 'grown' | 'new' }[] = [
    { outcome: 'made', sameTeam: true, gets: 'owner', out: 'none' },
    // Висяк у соперников играющих, играющие сыграли — сейчас висяк остаётся владельцу.
    { outcome: 'made', sameTeam: false, gets: 'owner', out: 'none' },
    { outcome: 'bait', sameTeam: true, gets: 'opponent', out: 'none' },
    { outcome: 'bait', sameTeam: false, gets: 'owner', out: 'none' },
    { outcome: 'hanging', sameTeam: true, gets: 'nobody', out: 'grown' },
    { outcome: 'hanging', sameTeam: false, gets: 'owner', out: 'new' },
    { outcome: 'closed', sameTeam: true, gets: 'owner', out: 'none' },
    { outcome: 'closed', sameTeam: false, gets: 'nobody', out: 'none' },
    { outcome: 'penalty', sameTeam: true, gets: 'nobody', out: 'kept' },
    { outcome: 'penalty', sameTeam: false, gets: 'nobody', out: 'kept' },
  ];

  it.each(TABLE)('$outcome, висяк у играющих: $sameTeam → очки: $gets, дальше: $out', ({ outcome, sameTeam, gets, out }) => {
    for (const playing of TEAMS) {
      const owner = sameTeam ? playing : other(playing);
      const hangingIn = { team: owner, points: POINTS };
      const e = applyHanging('carry', { outcome, playing, raw, hangingIn });

      const bonus = { A: 0, B: 0 };
      if (gets === 'owner') bonus[owner] = POINTS;
      if (gets === 'opponent') bonus[other(owner)] = POINTS;
      expect(e.bonus).toEqual(bonus);

      const expectedOut = {
        none: null,
        kept: hangingIn,
        grown: { team: playing, points: raw[playing] + POINTS },
        new: { team: playing, points: raw[playing] },
      }[out];
      expect(e.hangingOut).toEqual(expectedOut);
    }
  });

  it('без висяка бонусов нет при любом исходе', () => {
    for (const outcome of ['made', 'bait', 'closed', 'penalty'] as const) {
      for (const playing of TEAMS) {
        expect(applyHanging('carry', { outcome, playing, raw, hangingIn: null })).toEqual({ bonus: { A: 0, B: 0 }, hangingOut: null });
      }
    }
  });

  it('у каждого режима есть название и функция; неизвестный режим работает как режим по умолчанию', () => {
    expect(Object.keys(HANGING_POLICIES).sort()).toEqual(Object.keys(HANGING_MODE_TITLES).sort());
    expect(HANGING_POLICIES[DEFAULT_HANGING_MODE]).toBeTypeOf('function');
    const ctx = { outcome: 'made' as const, playing: 'A' as const, raw, hangingIn: { team: 'A' as const, points: 5 } };
    expect(applyHanging('что-то старое' as HangingMode, ctx)).toEqual(applyHanging(DEFAULT_HANGING_MODE, ctx));
  });
});

describe('цепочки висяков в партии', () => {
  const totals = (list: Parameters<typeof hand>[0][]) => {
    const s = computeMatch({ rules: klabor, hands: list.map((h) => hand(h)) });
    return { totals: s.totals, hanging: s.hanging, rows: s.rows };
  };

  it('висяк → сыграли: забирают висяк', () => {
    const s = totals([hands.hanging(), hands.made()]);
    expect(s.totals).toEqual({ A: 100 + 81, B: 81 + 62 });
    expect(s.hanging).toBeNull();
  });

  it('висяк → бэйт: висяк уходит соперникам', () => {
    const s = totals([hands.hanging(), hands.bait()]);
    expect(s.totals).toEqual({ A: 0, B: 81 + 162 + 81 });
    expect(s.hanging).toBeNull();
  });

  it('висяк → «Бэйт» кнопкой: то же самое', () => {
    expect(totals([hands.hanging(), hands.forcedBait()]).totals).toEqual({ A: 0, B: 81 + 162 + 81 });
  });

  it('три висяка подряд у одной команды копятся, потом уходят победителю', () => {
    const s = totals([hands.hanging(), hands.hanging(), hands.hanging()]);
    expect(s.hanging).toEqual({ team: 'A', points: 243 });
    expect(s.totals).toEqual({ A: 0, B: 243 });
    expect(totals([hands.hanging(), hands.hanging(), hands.hanging(), hands.made()]).totals).toEqual({ A: 243 + 100, B: 243 + 62 });
    expect(totals([hands.hanging(), hands.hanging(), hands.hanging(), hands.bait()]).totals).toEqual({ A: 0, B: 243 + 162 + 243 });
  });

  it('висяк у A, потом висяк у B: A получают своё, у B зависает новое', () => {
    const s = totals([hands.hanging(), hands.hanging({ playing: 'B' })]);
    expect(s.totals).toEqual({ A: 81 + 81, B: 81 });
    expect(s.hanging).toEqual({ team: 'B', points: 81 });
  });

  it('висяк у A, B играли и получили бэйт: A забирают всё', () => {
    const s = totals([hands.hanging(), { playing: 'B', cardsA: 100 }]);
    expect(s.totals).toEqual({ A: 162 + 81, B: 81 });
    expect(s.rows[1]!.result.scored.B).toBe(0);
  });

  it('штраф-пересдача между висяком и развязкой ничего не теряет', () => {
    const s = totals([hands.hanging(), hands.penalty(), hands.penalty({ penalty: { team: 'B', points: 50, withScore: false } }), hands.made()]);
    expect(s.rows[1]!.result.hangingOut).toEqual({ team: 'A', points: 81 });
    expect(s.totals).toEqual({ A: 100 + 81 - 100, B: 81 + 62 - 50 });
  });

  it('висяк с «за слово»: зависают карты вместе с комбинациями', () => {
    const s = totals([{ playing: 'A', cardsA: 71, combos: { A: ['terz'], B: [] } }]);
    expect(s.hanging).toEqual({ team: 'A', points: 91 });
    expect(s.totals).toEqual({ A: 0, B: 91 });
  });

  it('висяк не считается бэйтом', () => {
    const s = computeMatch({ rules: klabor, hands: [hand(hands.hanging()), hand(hands.hanging())] });
    expect(s.baits).toEqual({ A: 0, B: 0 });
    expect(s.rows.map((r) => r.baitNo)).toEqual([null, null]);
  });
});
