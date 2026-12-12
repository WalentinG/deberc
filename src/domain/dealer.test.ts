import { describe, expect, it } from 'vitest';
import { matchDealers } from './dealer';
import { hands, match } from '../test/builders';

describe('matchDealers: партия игроками', () => {
  it('сдают по часовой от того, кто сдаёт первым; без посадки — только пары', () => {
    const teams = { A: { name: 'В·П', players: ['Валик', 'Петя'] as [string, string] }, B: { name: 'К·С', players: ['Костя', 'Саша'] as [string, string] } };
    // По часовой: Валик, Костя, Петя, Саша; первым сдаёт Костя.
    const m = match([hands.made(), hands.made()], { teams, firstDealer: 'B', seating: { table: [0, 2, 1, 3], dealer: 2 } });
    expect(matchDealers(m).players).toEqual({ perHand: ['Костя', 'Петя'], next: 'Саша' });
    expect(matchDealers({ ...m, seating: undefined }).players).toBeNull();
  });
});
