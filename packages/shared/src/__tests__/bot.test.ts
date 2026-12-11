import { describe, expect, it } from 'vitest';
import { chooseBotAction } from '../bot.js';
import { card } from '../cards.js';
import { makeConfig } from '../config.js';
import { applyAction } from '../engine/apply.js';
import { legalActions } from '../engine/legal.js';
import { createGame } from '../engine/setup.js';
import { getPlayerView } from '../engine/view.js';
import { Rng } from '../rng.js';
import type { Action, GameState, PlayerId } from '../types.js';
import { bad, Cards, checkInvariants, ok, scenario } from './helpers.js';

const STEP_CAP = 3000;

/** A random legal move, for a weak opponent. */
function randomMove(state: GameState, id: PlayerId, rng: Rng): Action | null {
  const legal = legalActions(state, id);
  if (legal.length === 0) return null;
  // Random players still have to finish their turns: prefer anything but END_TURN.
  const plays = legal.filter((a) => a.type !== 'END_TURN');
  const pool = plays.length && rng.next() < 0.8 ? plays : legal;
  return pool[Math.floor(rng.next() * pool.length)]!;
}

/** Plays a game where `isBot(id)` players use the bot and the others play randomly. */
function play(seed: number, n: number, isBot: (id: PlayerId) => boolean) {
  const seats = Array.from({ length: n }, (_, i) => ({ id: `P${i}`, name: `Player ${i}` }));
  let state = createGame(seed, seats, makeConfig());
  const rng = new Rng(seed * 7 + 1);
  let steps = 0;
  for (; steps < STEP_CAP && !state.winner; steps++) {
    let moved = false;
    for (const p of state.players) {
      const action = isBot(p.id) ? chooseBotAction(getPlayerView(state, p.id), legalActions(state, p.id)) : randomMove(state, p.id, rng);
      if (!action) continue;
      const r = applyAction(state, action, p.id);
      if (!r.ok) throw new Error(`${isBot(p.id) ? 'Bot' : 'Random'} ${p.id} chose an illegal ${JSON.stringify(action)}: ${r.error} (seed ${seed})`);
      state = r.state;
      checkInvariants(state);
      moved = true;
      break;
    }
    if (!moved) throw new Error(`Nobody can move at step ${steps} (seed ${seed})`);
  }
  return { state, steps };
}

describe('computer player', () => {
  it('only ever makes legal moves, and bot-only games finish', () => {
    let finished = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const n = 2 + (seed % 3);
      const { state } = play(seed, n, () => true);
      if (state.winner) finished++;
    }
    // A few games can stall when every useful card is stuck; nearly all should end with a winner.
    expect(finished).toBeGreaterThanOrEqual(55);
  });

  it('beats a random player most of the time', () => {
    let botWins = 0;
    let decided = 0;
    for (let seed = 100; seed < 140; seed++) {
      // Alternate who goes first.
      const botId = seed % 2 === 0 ? 'P0' : 'P1';
      const { state } = play(seed, 2, (id) => id === botId);
      if (!state.winner) continue;
      decided++;
      if (state.winner === botId) botWins++;
    }
    expect(decided).toBeGreaterThan(30);
    expect(botWins / decided).toBeGreaterThan(0.75);
  });

  it('completes a set when it can, and plays Say No against a Deal Break', () => {
    const c = new Cards();
    const [r1, r2] = c.props('red', 2);
    const r3 = c.prop('red');
    const money = c.money(1);
    let s = scenario(c, { players: [{ hand: [money, r3], sets: [{ colour: 'red', cards: [r1!, r2!] }] }, {}] });
    const move = chooseBotAction(getPlayerView(s, 'A'), legalActions(s, 'A'));
    expect(move).toMatchObject({ type: 'PLAY_PROPERTY', card: r3 });

    const c2 = new Cards();
    const [g1, g2, g3] = c2.props('green', 3);
    const dealBreak = c2.action('steal_set');
    const sayNo = c2.action('cancel');
    s = scenario(c2, { players: [{ hand: [dealBreak] }, { hand: [sayNo], sets: [{ colour: 'green', cards: [g1!, g2!, g3!] }] }] });
    s = ok(s, 'A', { type: 'PLAY_ACTION', card: dealBreak, target: 'B', setId: 's1' });
    const answer = chooseBotAction(getPlayerView(s, 'B'), legalActions(s, 'B'));
    expect(answer).toEqual({ type: 'RESPOND', cancel: true });
  });

  it('keeps Say No and properties when discarding', () => {
    const c = new Cards();
    const keep = [c.action('cancel'), c.prop('red'), c.prop('green')];
    const junk = [c.money(1), c.action('party'), c.money(2), c.action('draw2'), c.money(1), c.money(1), c.money(2)];
    const s = scenario(c, { players: [{ hand: [...keep, ...junk] }, {}] });
    s.turn.phase = 'discard';
    const move = chooseBotAction(getPlayerView(s, 'A'), legalActions(s, 'A'));
    expect(move?.type).toBe('DISCARD');
    const discarded = (move as Extract<Action, { type: 'DISCARD' }>).cards;
    expect(discarded).toHaveLength(3);
    for (const k of keep) expect(discarded).not.toContain(k);
    // And the engine accepts it.
    ok(s, 'A', move!);
  });

  it('never looks at hidden cards: its view has no other hands or opponent bank cards', () => {
    const state = createGame(5, [
      { id: 'A', name: 'A' },
      { id: 'B', name: 'B' },
    ]);
    state.players[1]!.bank = [state.players[1]!.hand.pop()!];
    const view = getPlayerView(state, 'A');
    expect(view.players[1]!.bank).toEqual([]);
    expect(JSON.stringify(view)).not.toContain('"hand":[' + state.players[1]!.hand.join(','));
    expect(card(view.hand[0]!)).toBeDefined();
  });

  it('rejects nothing it chooses even with no plays left (ends the turn)', () => {
    const c = new Cards();
    const s = scenario(c, { playsUsed: 3, players: [{ hand: [c.money(5)] }, {}] });
    expect(chooseBotAction(getPlayerView(s, 'A'), legalActions(s, 'A'))).toEqual({ type: 'END_TURN' });
    bad(s, 'A', { type: 'PLAY_BANK', card: s.players[0]!.hand[0]! }, /play/i);
  });
});
