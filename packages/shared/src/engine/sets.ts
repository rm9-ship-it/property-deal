import {
  card,
  COLOUR_INFO,
  COLOURS,
  HOTEL_RENT,
  HOUSE_RENT,
  isRainbow,
  placeableColours,
  type Colour,
} from '../cards.js';
import type { HouseRules } from '../config.js';
import type { GameState, PlayerId, PlayerState, PropertySet } from '../types.js';
import { addLog, check, fail, playerName } from './util.js';

export function setSize(colour: Colour): number {
  return COLOUR_INFO[colour].setSize;
}

/** A set has room for another card. */
export function isOpen(set: PropertySet): boolean {
  return set.cards.length < setSize(set.colour);
}

function hasRealCard(set: PropertySet): boolean {
  return set.cards.some((c) => !isRainbow(c));
}

export function isComplete(set: PropertySet, rules: HouseRules): boolean {
  return set.cards.length >= setSize(set.colour) && (rules.rainbowOnlySets || hasRealCard(set));
}

/** Rent can be charged on this set. */
export function isRentable(set: PropertySet, rules: HouseRules): boolean {
  return set.cards.length > 0 && (rules.rainbowOnlySets || hasRealCard(set));
}

export function rentFor(set: PropertySet, rules: HouseRules): number {
  if (!isRentable(set, rules)) return 0;
  const info = COLOUR_INFO[set.colour];
  const n = Math.min(set.cards.length, info.setSize);
  let rent = info.rent[n - 1]!;
  if (isComplete(set, rules)) {
    if (set.house !== null) rent += HOUSE_RENT;
    if (set.hotel !== null) rent += HOTEL_RENT;
  }
  return rent;
}

export function completeSets(player: PlayerState, rules: HouseRules): PropertySet[] {
  return player.sets.filter((s) => isComplete(s, rules));
}

/** Number of distinct colours with a complete set. */
export function completeColourCount(player: PlayerState, rules: HouseRules): number {
  return new Set(completeSets(player, rules).map((s) => s.colour)).size;
}

export function findSet(player: PlayerState, setId: string): PropertySet | undefined {
  return player.sets.find((s) => s.id === setId);
}

export function setOfCard(player: PlayerState, cardId: number): PropertySet | undefined {
  return player.sets.find((s) => s.cards.includes(cardId) || s.house === cardId || s.hotel === cardId);
}

export function newSet(state: GameState, player: PlayerState, colour: Colour): PropertySet {
  const set: PropertySet = { id: `s${state.nextSetId++}`, colour, cards: [], house: null, hotel: null };
  player.sets.push(set);
  return set;
}

/**
 * Put a property/wild into a player's property area.
 * setId: a specific open set of that colour, 'new' for a fresh set, or undefined to auto-pick.
 */
export function placeProperty(
  state: GameState,
  player: PlayerState,
  cardId: number,
  colour: Colour,
  setId?: string,
): PropertySet {
  check(placeableColours(cardId).includes(colour), `${card(cardId).name} can't be used as ${COLOUR_INFO[colour].name}`);
  let target: PropertySet | undefined;
  if (setId && setId !== 'new') {
    target = findSet(player, setId);
    check(target, 'That set does not exist');
    check(target.colour === colour, 'That set is a different colour');
    check(isOpen(target), 'That set is already full');
  } else if (setId !== 'new') {
    target = player.sets.find((s) => s.colour === colour && isOpen(s));
  }
  if (!target) target = newSet(state, player, colour);
  target.cards.push(cardId);
  return target;
}

/** Choose the best colour for a card arriving without a choice (payment, steal, swap). */
export function bestColourFor(player: PlayerState, cardId: number): Colour {
  const options = placeableColours(cardId);
  check(options.length > 0, 'Not a property');
  let best = options[0]!;
  let bestScore = -1;
  for (const colour of options) {
    const open = player.sets.find((s) => s.colour === colour && isOpen(s));
    // Prefer joining the open set closest to completion; otherwise a colour already owned.
    const score = open ? 1 + open.cards.length / setSize(colour) : player.sets.some((s) => s.colour === colour) ? 0.5 : 0;
    if (score > bestScore) {
      best = colour;
      bestScore = score;
    }
  }
  return best;
}

export function autoPlace(state: GameState, player: PlayerState, cardId: number): PropertySet {
  return placeProperty(state, player, cardId, bestColourFor(player, cardId));
}

/** Remove a property/wild/building from wherever it sits in a player's sets. Caller must normalise. */
export function removeFromSets(player: PlayerState, cardId: number): PropertySet {
  const set = setOfCard(player, cardId);
  if (!set) fail('That card is not in the property area');
  if (set.house === cardId) {
    check(set.hotel === null, 'Remove the Big House before the House');
    set.house = null;
  } else if (set.hotel === cardId) {
    set.hotel = null;
  } else {
    set.cards.splice(set.cards.indexOf(cardId), 1);
  }
  return set;
}

function orphanBuilding(state: GameState, player: PlayerState, cardId: number, forceBank: boolean): void {
  const mode = state.config.houseRules.orphanBuildings;
  if (mode === 'discard' && !forceBank) {
    state.discard.push(cardId);
    addLog(state, `${player.name}'s ${card(cardId).name} was discarded (set no longer complete)`);
  } else {
    player.bank.push(cardId);
    addLog(state, `${player.name}'s ${card(cardId).name} moved to their bank (set no longer complete)`);
  }
}

function stripBuildings(state: GameState, player: PlayerState, set: PropertySet, forceBank: boolean): void {
  if (set.hotel !== null) orphanBuilding(state, player, set.hotel, forceBank);
  if (set.house !== null) orphanBuilding(state, player, set.house, forceBank);
  set.hotel = null;
  set.house = null;
}

/**
 * Restore the set invariants after anything leaves or joins a property area:
 *  1. empty sets are removed (their buildings are orphaned);
 *  2. open sets of the same colour are merged;
 *  3. buildings on sets that are no longer complete follow the orphanBuildings house rule.
 */
export function normaliseSets(state: GameState, player: PlayerState): void {
  const rules = state.config.houseRules;
  const dropEmpty = () => {
    for (const s of [...player.sets]) {
      if (s.cards.length === 0) {
        // 'keep' can't keep a building on a set that no longer exists: bank it.
        stripBuildings(state, player, s, rules.orphanBuildings === 'keep');
        player.sets.splice(player.sets.indexOf(s), 1);
      }
    }
  };
  dropEmpty();
  for (const colour of COLOURS) {
    for (;;) {
      const open = player.sets.filter((s) => s.colour === colour && isOpen(s));
      if (open.length < 2) break;
      const [a, b] = open as [PropertySet, PropertySet];
      while (b.cards.length > 0 && isOpen(a)) a.cards.push(b.cards.shift()!);
      dropEmpty();
    }
  }
  if (rules.orphanBuildings !== 'keep') {
    for (const s of player.sets) {
      if ((s.house !== null || s.hotel !== null) && !isComplete(s, rules)) stripBuildings(state, player, s, false);
    }
  }
}

/** Check every player for a win; the active player is checked first. */
export function checkWinner(state: GameState): PlayerId | null {
  if (state.winner) return state.winner;
  const n = state.players.length;
  for (let i = 0; i < n; i++) {
    const p = state.players[(state.turn.player + i) % n]!;
    if (completeColourCount(p, state.config.houseRules) >= state.config.setsToWin) {
      state.winner = p.id;
      state.pending = null;
      addLog(state, `${playerName(state, p.id)} wins with ${state.config.setsToWin} complete sets!`, p.id);
      return p.id;
    }
  }
  return null;
}
