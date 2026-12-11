import { describe, expect, it } from 'vitest';
import { createGame, getPlayerView, type PlayerView } from '@property-deal/shared';
import { newlyTargeted, soundFor, yourTurnStarted } from './effects';

const seats = [
  { id: 'A', name: 'Ann' },
  { id: 'B', name: 'Ben' },
];

function base(you = 'A'): PlayerView {
  return getPlayerView(createGame('fx', seats), you);
}
const clone = (v: PlayerView): PlayerView => JSON.parse(JSON.stringify(v)) as PlayerView;

describe('sound effects from view changes', () => {
  it('plays nothing for the first view or no change', () => {
    const v = base();
    expect(soundFor(null, v)).toBeNull();
    expect(soundFor(v, clone(v))).toBeNull();
  });

  it('cheers for a win and groans for a loss', () => {
    const v = base();
    const won = clone(v);
    won.winner = 'A';
    expect(soundFor(v, won)).toBe('win');
    const lost = clone(v);
    lost.winner = 'B';
    expect(soundFor(v, lost)).toBe('lose');
  });

  it('chimes when your turn starts', () => {
    const v = base('B');
    const next = clone(v);
    next.turn = { ...next.turn, number: next.turn.number + 1, playerId: 'B' };
    expect(yourTurnStarted(v, next)).toBe(true);
    expect(soundFor(v, next)).toBe('turn');
  });

  it('alerts when you are targeted, then plays Say No sounds for the chain', () => {
    const v = base('B');
    const targeted = clone(v);
    targeted.pending = {
      actor: 'A',
      card: 99,
      surges: [],
      effect: { type: 'debt', amount: 5, reason: 'collect' },
      targets: [{ player: 'B', cancels: 0, awaiting: 'target' }],
      description: 'Ann charges Ben $5M',
    };
    expect(newlyTargeted(v, targeted)).toBe(true);
    expect(soundFor(v, targeted)).toBe('alert');

    const cancelled = clone(targeted);
    cancelled.pending!.targets[0] = { player: 'B', cancels: 1, awaiting: 'actor' };
    expect(newlyTargeted(targeted, cancelled)).toBe(false);
    expect(soundFor(targeted, cancelled)).toBe('noway');
  });

  it('jingles for a payment and swooshes for a steal', () => {
    const v = base();
    v.players[1]!.bank = [10];
    const debt = clone(v);
    debt.pending = {
      actor: 'A',
      card: 99,
      surges: [],
      effect: { type: 'debt', amount: 1, reason: 'collect' },
      targets: [{ player: 'B', cancels: 0, awaiting: 'pay' }],
      description: '',
    };
    const paid = clone(debt);
    paid.pending = null;
    paid.players[1]!.bank = [];
    paid.players[0]!.bank = [10];
    expect(soundFor(debt, paid)).toBe('coin');

    const steal = clone(debt);
    steal.pending!.effect = { type: 'steal_one', card: 10 };
    expect(soundFor(steal, paid)).toBe('steal');
  });

  it('distinguishes banking, placing and drawing', () => {
    const v = base();
    const banked = clone(v);
    banked.players[0]!.bank.push(5);
    banked.players[0]!.bankCount++;
    expect(soundFor(v, banked)).toBe('bank');

    // An opponent banking: their cards are hidden, only the count changes.
    const theyBanked = clone(v);
    theyBanked.players[1]!.bankCount++;
    expect(theyBanked.players[1]!.bank).toEqual([]);
    expect(soundFor(v, theyBanked)).toBe('bank');

    const placed = clone(v);
    placed.players[0]!.sets.push({ id: 's1', colour: 'red', cards: [40], house: null, hotel: null });
    expect(soundFor(v, placed)).toBe('place');

    const drew = clone(v);
    drew.hand.push(1, 2);
    expect(soundFor(v, drew)).toBe('draw');

    const acted = clone(v);
    acted.discardCount += 1;
    expect(soundFor(v, acted)).toBe('action');
  });
});
