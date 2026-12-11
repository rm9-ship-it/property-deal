import { describe, expect, it } from 'vitest';
import { createGame } from '../engine/setup.js';
import { getPlayerView } from '../engine/view.js';

describe('player view', () => {
  const state = createGame('view', [
    { id: 'A', name: 'Alex' },
    { id: 'B', name: 'Sam' },
    { id: 'C', name: 'Jo' },
  ]);

  it('shows your own hand and only counts for opponents', () => {
    const v = getPlayerView(state, 'B');
    expect(v.you).toBe('B');
    expect(v.hand).toEqual(state.players[1]!.hand);
    expect(v.players.map((p) => p.handCount)).toEqual([7, 5, 5]);
    for (const p of v.players) expect(p).not.toHaveProperty('hand');
  });

  it('never contains other hands or the deck order', () => {
    const v = getPlayerView(state, 'B');
    const json = JSON.stringify(v);
    expect(json).not.toContain('"deck"');
    expect(json).not.toContain('"rng"');
    expect(json).not.toContain('"seed"');
    expect(v.deckCount).toBe(state.deck.length);
    // No card from A's or C's hand appears anywhere except possibly as public info (none at game start).
    const hidden = [...state.players[0]!.hand, ...state.players[2]!.hand];
    const visibleIds = new Set([...v.hand, ...v.players.flatMap((p) => [...p.bank, ...p.sets.flatMap((s) => s.cards)])]);
    for (const id of hidden) expect(visibleIds.has(id)).toBe(false);
  });

  it("hides opponents' bank cards (only the count) until the game is over", () => {
    const s = structuredClone(state);
    s.players[0]!.bank = [s.players[0]!.hand.pop()!];
    s.players[1]!.bank = [s.players[1]!.hand.pop()!];
    const v = getPlayerView(s, 'B');
    const alex = v.players.find((p) => p.id === 'A')!;
    expect(alex.bank).toEqual([]);
    expect(alex.bankCount).toBe(1);
    expect(JSON.stringify(v)).not.toContain(`"bank":[${s.players[0]!.bank[0]}]`);
    expect(v.players.find((p) => p.id === 'B')!.bank).toEqual(s.players[1]!.bank);
    s.winner = 'A';
    expect(getPlayerView(s, 'B').players.find((p) => p.id === 'A')!.bank).toEqual(s.players[0]!.bank);
  });

  it('includes turn info and the discard top', () => {
    const v = getPlayerView(state, 'A');
    expect(v.turn).toMatchObject({ playerId: 'A', playsLeft: 3, phase: 'play' });
    expect(v.discardTop).toBeNull();
    expect(v.discardCount).toBe(0);
  });

  it('a spectator view has an empty hand', () => {
    expect(getPlayerView(state, 'nobody').hand).toEqual([]);
  });
});
