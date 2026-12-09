import { describe, expect, it } from 'vitest';
import { applyHanging } from './hanging';

const raw = { A: 81, B: 81 };

describe('applyHanging: carry', () => {
  it('нет висяка — ничего не добавляет', () => {
    expect(applyHanging('carry', { outcome: 'made', playing: 'A', raw, hangingIn: null })).toEqual({
      bonus: { A: 0, B: 0 },
      hangingOut: null,
    });
  });

  it('ничья — очки играющих уходят в висяк', () => {
    expect(applyHanging('carry', { outcome: 'hanging', playing: 'B', raw, hangingIn: null }).hangingOut).toEqual({
      team: 'B',
      points: 81,
    });
  });

  it('выиграли после висяка — забирают его', () => {
    const e = applyHanging('carry', { outcome: 'made', playing: 'B', raw, hangingIn: { team: 'B', points: 81 } });
    expect(e.bonus).toEqual({ A: 0, B: 81 });
  });

  it('бэйт после висяка — висяк уходит соперникам', () => {
    const e = applyHanging('carry', { outcome: 'bait', playing: 'B', raw, hangingIn: { team: 'B', points: 81 } });
    expect(e.bonus).toEqual({ A: 81, B: 0 });
  });

  it('бэйт у ДРУГОЙ команды — висяк остаётся владельцу, получившим бэйт ничего', () => {
    // Висяк у B, следующую сдачу играли A и получили бэйт: A пишут 0, висяк забирают B.
    const e = applyHanging('carry', { outcome: 'bait', playing: 'A', raw, hangingIn: { team: 'B', points: 81 } });
    expect(e.bonus).toEqual({ A: 0, B: 81 });
    expect(e.hangingOut).toBeNull();
  });

  it('второй висяк подряд у той же команды — копится', () => {
    const e = applyHanging('carry', { outcome: 'hanging', playing: 'B', raw, hangingIn: { team: 'B', points: 81 } });
    expect(e.hangingOut).toEqual({ team: 'B', points: 162 });
  });

  it('режим не задан (старые партии) — работает как carry', () => {
    const e = applyHanging(undefined, { outcome: 'made', playing: 'A', raw, hangingIn: { team: 'A', points: 10 } });
    expect(e.bonus.A).toBe(10);
  });
});
