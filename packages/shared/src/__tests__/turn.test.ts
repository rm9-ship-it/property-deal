import { describe, expect, it } from 'vitest';
import { DECK_SIZE } from '../cards.js';
import { makeConfig } from '../config.js';
import { applyAction } from '../engine/apply.js';
import { createGame } from '../engine/setup.js';
import { SYSTEM } from '../types.js';
import { bad, Cards, checkInvariants, ok, player, scenario } from './helpers.js';

const seats = [
  { id: 'A', name: 'Alex' },
  { id: 'B', name: 'Sam' },
  { id: 'C', name: 'Jo' },
];

describe('setup', () => {
  it('deals 5 to each player and the first player draws 2', () => {
    const s = createGame('seed-1', seats);
    checkInvariants(s);
    expect(s.players.map((p) => p.hand.length)).toEqual([7, 5, 5]);
    expect(s.deck.length).toBe(DECK_SIZE - 17);
    expect(s.turn).toMatchObject({ player: 0, playsUsed: 0, phase: 'play', number: 1 });
  });

  it('is reproducible from the seed', () => {
    expect(createGame('same', seats)).toEqual(createGame('same', seats));
    expect(createGame('one', seats).deck).not.toEqual(createGame('two', seats).deck);
  });

  it('rejects bad seat lists', () => {
    expect(() => createGame(1, [seats[0]!])).toThrow();
    expect(() => createGame(1, [seats[0]!, seats[0]!])).toThrow();
  });

  it('accepts a custom config', () => {
    const s = createGame(1, seats, makeConfig({ maxRentSurges: 1 }));
    expect(s.config.houseRules.maxRentSurges).toBe(1);
  });
});

describe('turn flow', () => {
  it('draws 2 at the start of the next turn', () => {
    const c = new Cards();
    const s = scenario(c, { players: [{ hand: [c.money(1)] }, { hand: [c.money(2)] }] });
    const next = ok(s, 'A', { type: 'END_TURN' });
    expect(next.turn.player).toBe(1);
    expect(player(next, 'B').hand.length).toBe(3);
  });

  it('draws 5 when the hand is empty at the start of a turn', () => {
    const c = new Cards();
    const s = scenario(c, { players: [{ hand: [c.money(1)] }, { hand: [] }] });
    const next = ok(s, 'A', { type: 'END_TURN' });
    expect(player(next, 'B').hand.length).toBe(5);
  });

  it('wraps around to the first player', () => {
    const c = new Cards();
    let s = scenario(c, { players: [{}, {}, {}] });
    s = ok(s, 'A', { type: 'END_TURN' });
    s = ok(s, 'B', { type: 'END_TURN' });
    s = ok(s, 'C', { type: 'END_TURN' });
    expect(s.turn.player).toBe(0);
    expect(s.turn.number).toBe(4);
  });

  it('allows at most 3 plays, and ending the turn early', () => {
    const c = new Cards();
    const hand = [c.money(1), c.money(1), c.money(1), c.money(1)];
    let s = scenario(c, { players: [{ hand }, {}] });
    s = ok(s, 'A', { type: 'PLAY_BANK', card: hand[0]! });
    expect(s.turn.playsUsed).toBe(1);
    const early = ok(s, 'A', { type: 'END_TURN' });
    expect(early.turn.player).toBe(1);
    s = ok(s, 'A', { type: 'PLAY_BANK', card: hand[1]! });
    s = ok(s, 'A', { type: 'PLAY_BANK', card: hand[2]! });
    bad(s, 'A', { type: 'PLAY_BANK', card: hand[3]! }, /No plays left/);
  });

  it('rejects plays out of turn', () => {
    const c = new Cards();
    const m = c.money(1);
    const s = scenario(c, { players: [{}, { hand: [m] }] });
    bad(s, 'B', { type: 'PLAY_BANK', card: m }, /not your turn/);
    bad(s, 'B', { type: 'END_TURN' }, /not your turn/);
    bad(s, 'Z', { type: 'END_TURN' }, /Unknown player/);
  });

  it('forces a discard down to 7 at the end of the turn', () => {
    const c = new Cards();
    const hand = c.props('green', 3);
    hand.push(c.money(1), c.money(1), c.money(1), c.money(1), c.money(1), c.money(1));
    let s = scenario(c, { players: [{ hand }, {}] });
    s = ok(s, 'A', { type: 'END_TURN' });
    expect(s.turn.phase).toBe('discard');
    expect(s.turn.player).toBe(0);
    bad(s, 'A', { type: 'PLAY_BANK', card: hand[3]! }, /Discard/);
    bad(s, 'A', { type: 'END_TURN' }, /Discard/);
    bad(s, 'A', { type: 'DISCARD', cards: [hand[0]!] }, /exactly 2/);
    bad(s, 'A', { type: 'DISCARD', cards: [hand[0]!, hand[0]!] }, /Duplicate/);
    bad(s, 'A', { type: 'DISCARD', cards: [hand[0]!, 105] }, /from your hand/);
    bad(s, 'B', { type: 'DISCARD', cards: [hand[0]!, hand[1]!] }, /not your turn/);
    s = ok(s, 'A', { type: 'DISCARD', cards: [hand[0]!, hand[1]!] });
    expect(player(s, 'A').hand.length).toBe(7);
    expect(s.turn.player).toBe(1);
    expect(s.discard).toContain(hand[0]);
  });

  it('rejects discarding outside the discard phase', () => {
    const c = new Cards();
    const m = c.money(1);
    const s = scenario(c, { players: [{ hand: [m] }, {}] });
    bad(s, 'A', { type: 'DISCARD', cards: [m] }, /only discard/);
  });

  it('reshuffles the discard pile into a new deck when it runs out', () => {
    const c = new Cards();
    const top = c.money(10);
    const s = scenario(c, { players: [{ hand: [c.money(1)] }, { hand: [c.money(2)] }], deckTop: [top], emptyDeck: true });
    expect(s.deck).toEqual([top]);
    const next = ok(s, 'A', { type: 'END_TURN' });
    expect(player(next, 'B').hand).toContain(top);
    expect(player(next, 'B').hand.length).toBe(3);
    expect(next.discard.length).toBe(0);
    expect(next.log.some((l) => l.text.includes('shuffled'))).toBe(true);
  });

  it('draws what it can when deck and discard are both empty', () => {
    const c = new Cards();
    const s = scenario(c, { players: [{ hand: [c.money(1)] }, { hand: [] }] });
    // Move every remaining card into A's bank to empty the deck.
    s.players[0]!.bank.push(...s.deck);
    s.deck = [];
    const next = ok(s, 'A', { type: 'END_TURN' });
    expect(player(next, 'B').hand.length).toBe(0);
  });

  it('timeout ends the turn and auto-discards the newest cards', () => {
    const c = new Cards();
    const hand = Array.from({ length: 6 }, () => c.money(1));
    hand.push(c.money(2), c.money(2), c.money(2));
    const s = scenario(c, { players: [{ hand }, {}] });
    bad(s, 'A', { type: 'TIMEOUT' }, /server/);
    const r = applyAction(s, { type: 'TIMEOUT' }, SYSTEM);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.turn.player).toBe(1);
    expect(player(r.state, 'A').hand).toEqual(hand.slice(0, 7));
  });

  it('timeout during the discard phase discards and passes', () => {
    const c = new Cards();
    const hand = [c.money(1), c.money(1), c.money(1), c.money(1), c.money(1), c.money(1), c.money(2), c.money(2)];
    let s = scenario(c, { players: [{ hand }, {}] });
    s = ok(s, 'A', { type: 'END_TURN' });
    s = ok(s, '__system__', { type: 'TIMEOUT' });
    expect(s.turn.player).toBe(1);
    expect(player(s, 'A').hand.length).toBe(7);
  });

  it('timeout with a small hand just passes the turn', () => {
    const c = new Cards();
    const s = ok(scenario(c, { players: [{}, {}] }), '__system__', { type: 'TIMEOUT' });
    expect(s.turn.player).toBe(1);
  });

  it('does not mutate the input state', () => {
    const c = new Cards();
    const m = c.money(1);
    const s = scenario(c, { players: [{ hand: [m] }, {}] });
    const snapshot = JSON.stringify(s);
    ok(s, 'A', { type: 'PLAY_BANK', card: m });
    expect(JSON.stringify(s)).toBe(snapshot);
  });

  it('increments the version on every successful action', () => {
    const c = new Cards();
    const m = c.money(1);
    const s = scenario(c, { players: [{ hand: [m] }, {}] });
    expect(ok(s, 'A', { type: 'PLAY_BANK', card: m }).version).toBe(1);
  });
});
