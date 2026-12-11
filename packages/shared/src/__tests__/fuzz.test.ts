import { describe, expect, it } from 'vitest';
import { makeConfig, type HouseRules } from '../config.js';
import { applyAction } from '../engine/apply.js';
import { legalActions } from '../engine/legal.js';
import { createGame } from '../engine/setup.js';
import { Rng } from '../rng.js';
import { SYSTEM, type Action, type GameState } from '../types.js';
import { checkInvariants } from './helpers.js';

const STEP_CAP = 4000;

/** Weight actions so random games make progress instead of ending turns immediately. */
function weight(a: Action): number {
  switch (a.type) {
    case 'END_TURN':
      return 1;
    case 'MOVE_WILD':
      return 0.5;
    case 'PLAY_PROPERTY':
      return 8;
    case 'PLAY_RENT':
    case 'PLAY_ACTION':
      return 5;
    default:
      return 3;
  }
}

function pick(rng: Rng, options: { player: string; action: Action }[]) {
  const total = options.reduce((s, o) => s + weight(o.action), 0);
  let r = rng.next() * total;
  for (const o of options) {
    r -= weight(o.action);
    if (r <= 0) return o;
  }
  return options[options.length - 1]!;
}

function playRandomGame(seed: number, players: number, rules: Partial<HouseRules> = {}) {
  const seats = Array.from({ length: players }, (_, i) => ({ id: `P${i}`, name: `Player ${i}` }));
  let state: GameState = createGame(seed, seats, makeConfig(rules));
  const rng = new Rng(seed ^ 0xabcdef);
  let steps = 0;
  const seen = new Set<string>();
  for (; steps < STEP_CAP && !state.winner; steps++) {
    // Occasionally simulate the timer firing.
    if (rng.next() < 0.01) {
      const r = applyAction(state, { type: 'TIMEOUT' }, SYSTEM);
      if (!r.ok) throw new Error(`TIMEOUT failed: ${r.error}`);
      state = r.state;
      checkInvariants(state);
      continue;
    }
    const options = state.players.flatMap((p) => legalActions(state, p.id).map((action) => ({ player: p.id, action })));
    if (options.length === 0) throw new Error(`No legal actions at step ${steps} (seed ${seed})`);
    const choice = pick(rng, options);
    seen.add(choice.action.type === 'PLAY_ACTION' ? `ACTION` : choice.action.type);
    const r = applyAction(state, choice.action, choice.player);
    if (!r.ok) {
      throw new Error(`legalActions offered an illegal ${JSON.stringify(choice.action)} for ${choice.player}: ${r.error} (seed ${seed}, step ${steps})`);
    }
    state = r.state;
    checkInvariants(state);
  }
  return { state, steps, seen };
}

describe('fuzz: random legal games', () => {
  it('500 seeded games keep every invariant and mostly finish', () => {
    let finished = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const { state } = playRandomGame(seed, 2 + (seed % 3));
      if (state.winner) finished++;
    }
    expect(finished).toBeGreaterThan(450);
  }, 120_000);

  it.each([
    { orphanBuildings: 'discard' as const },
    { orphanBuildings: 'keep' as const },
    { buildingsPayable: false },
    { cancelOnOwnTurnCostsPlay: true },
    { rainbowOnlySets: true },
    { maxRentSurges: 0 as const },
  ])('house rules %o stay consistent', (rules) => {
    for (let seed = 1000; seed < 1060; seed++) playRandomGame(seed, 4, rules);
  }, 60_000);

  it('random play is reproducible from the seed', () => {
    const a = playRandomGame(77, 4);
    const b = playRandomGame(77, 4);
    expect(a.state).toEqual(b.state);
  });
});
