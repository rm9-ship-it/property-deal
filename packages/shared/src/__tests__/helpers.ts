import { expect } from 'vitest';
import { CARDS, DECK_SIZE, type ActionKind, type Colour } from '../cards.js';
import { makeConfig, type HouseRules } from '../config.js';
import { applyAction } from '../engine/apply.js';
import type { Action, GameState, PlayerId, PropertySet } from '../types.js';

/** Hands out specific, unused cards for building test scenarios. */
export class Cards {
  private used = new Set<number>();

  private take(pred: (id: number) => boolean, what: string): number {
    const found = CARDS.find((c) => !this.used.has(c.id) && pred(c.id));
    if (!found) throw new Error(`No unused card: ${what}`);
    this.used.add(found.id);
    return found.id;
  }

  money(value: number) {
    return this.take((id) => CARDS[id]!.kind === 'money' && CARDS[id]!.value === value, `money ${value}`);
  }
  prop(colour: Colour) {
    return this.take((id) => {
      const c = CARDS[id]!;
      return c.kind === 'property' && c.colour === colour;
    }, `property ${colour}`);
  }
  props(colour: Colour, n: number) {
    return Array.from({ length: n }, () => this.prop(colour));
  }
  wild(colours: [Colour, Colour] | 'any') {
    return this.take((id) => {
      const c = CARDS[id]!;
      if (c.kind !== 'wild') return false;
      if (colours === 'any') return c.any;
      return !c.any && colours.every((col) => c.colours.includes(col));
    }, `wild ${colours}`);
  }
  rent(colours: [Colour, Colour] | 'any') {
    return this.take((id) => {
      const c = CARDS[id]!;
      if (c.kind !== 'rent') return false;
      if (colours === 'any') return c.any;
      return !c.any && colours.every((col) => c.colours.includes(col));
    }, `rent ${colours}`);
  }
  action(kind: ActionKind) {
    return this.take((id) => {
      const c = CARDS[id]!;
      return c.kind === 'action' && c.action === kind;
    }, `action ${kind}`);
  }
  isUsed(id: number) {
    return this.used.has(id);
  }
}

export interface SetSpec {
  colour: Colour;
  cards: number[];
  house?: number;
  hotel?: number;
}

export interface PlayerSpec {
  hand?: number[];
  bank?: number[];
  sets?: SetSpec[];
}

export interface ScenarioOptions {
  players: PlayerSpec[];
  turn?: number;
  playsUsed?: number;
  rules?: Partial<HouseRules>;
  /** Cards placed on top of the deck (drawn first, in order). */
  deckTop?: number[];
  /** Put every remaining card in the discard pile instead of the deck. */
  emptyDeck?: boolean;
}

export const IDS = ['A', 'B', 'C', 'D', 'E'];

/** Build a game state directly, bypassing the deal. Unused cards go to the deck. */
export function scenario(cards: Cards, opts: ScenarioOptions): GameState {
  let setId = 1;
  const placed = new Set<number>();
  const players = opts.players.map((p, i) => {
    const sets: PropertySet[] = (p.sets ?? []).map((s) => ({
      id: `s${setId++}`,
      colour: s.colour,
      cards: [...s.cards],
      house: s.house ?? null,
      hotel: s.hotel ?? null,
    }));
    const all = [...(p.hand ?? []), ...(p.bank ?? []), ...sets.flatMap((s) => [...s.cards, s.house, s.hotel])];
    for (const c of all) if (c !== null) placed.add(c);
    return { id: IDS[i]!, name: `P${IDS[i]}`, hand: [...(p.hand ?? [])], bank: [...(p.bank ?? [])], sets };
  });
  const top = opts.deckTop ?? [];
  for (const c of top) placed.add(c);
  const rest = CARDS.map((c) => c.id).filter((id) => !placed.has(id));
  // The deck is drawn from the end of the array.
  const deck = opts.emptyDeck ? [...top].reverse() : [...rest, ...[...top].reverse()];
  const discard = opts.emptyDeck ? rest : [];
  return {
    version: 0,
    seed: 1,
    rng: 1,
    config: makeConfig(opts.rules),
    players,
    deck,
    discard,
    turn: { player: opts.turn ?? 0, playsUsed: opts.playsUsed ?? 0, phase: 'play', number: 1 },
    pending: null,
    winner: null,
    log: [],
    nextSetId: setId,
  };
}

export function ok(state: GameState, actor: PlayerId, action: Action): GameState {
  const r = applyAction(state, action, actor);
  if (!r.ok) throw new Error(`Expected ${action.type} by ${actor} to succeed, got: ${r.error}`);
  checkInvariants(r.state);
  return r.state;
}

export function bad(state: GameState, actor: PlayerId, action: Action, message?: RegExp): string {
  const r = applyAction(state, action, actor);
  expect(r.ok, `Expected ${action.type} by ${actor} to fail`).toBe(false);
  if (r.ok) throw new Error('unreachable');
  if (message) expect(r.error).toMatch(message);
  return r.error;
}

export function player(state: GameState, id: PlayerId) {
  return state.players.find((p) => p.id === id)!;
}

export function bankTotal(state: GameState, id: PlayerId): number {
  return player(state, id).bank.reduce((s, c) => s + CARDS[c]!.value, 0);
}

export function setOf(state: GameState, id: PlayerId, colour: Colour, index = 0): PropertySet | undefined {
  return player(state, id).sets.filter((s) => s.colour === colour)[index];
}

/** Every card exists exactly once, and structural rules hold. */
export function checkInvariants(state: GameState): void {
  const seen: number[] = [...state.deck, ...state.discard];
  for (const p of state.players) {
    seen.push(...p.hand, ...p.bank);
    for (const s of p.sets) {
      seen.push(...s.cards);
      if (s.house !== null) seen.push(s.house);
      if (s.hotel !== null) seen.push(s.hotel);
      if (s.hotel !== null && s.house === null && !state.config.houseRules.bigHouseWithoutHouse)
        throw new Error(`Big House without House in ${s.id}`);
      if (s.cards.length === 0) throw new Error(`Empty set ${s.id}`);
      for (const c of s.cards) {
        const def = CARDS[c]!;
        const ok =
          (def.kind === 'property' && def.colour === s.colour) || (def.kind === 'wild' && def.colours.includes(s.colour));
        if (!ok) throw new Error(`Card ${def.name} cannot be in a ${s.colour} set`);
      }
      if ((s.house !== null || s.hotel !== null) && (s.colour === 'transit' || s.colour === 'utility')) {
        throw new Error('Building on transit/utility');
      }
    }
  }
  if (seen.length !== DECK_SIZE) throw new Error(`Card count ${seen.length} != ${DECK_SIZE}`);
  if (new Set(seen).size !== DECK_SIZE) throw new Error('Duplicate card in state');
  if (state.turn.playsUsed > state.config.playsPerTurn) throw new Error('Too many plays');
}
