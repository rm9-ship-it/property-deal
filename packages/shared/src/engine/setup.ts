import { DECK_SIZE } from '../cards.js';
import { DEFAULT_CONFIG, type GameConfig } from '../config.js';
import { Rng, seedFrom } from '../rng.js';
import type { GameState, PlayerId } from '../types.js';
import { drawCards, startTurn } from './turn.js';
import { addLog } from './util.js';

export interface SeatInfo {
  id: PlayerId;
  name: string;
}

/** Shuffle, deal 5 each, and start the first player's turn (who draws 2). */
export function createGame(seed: string | number, seats: SeatInfo[], config: GameConfig = DEFAULT_CONFIG): GameState {
  if (seats.length < 2 || seats.length > 5) throw new Error('A game needs 2 to 5 players');
  if (new Set(seats.map((s) => s.id)).size !== seats.length) throw new Error('Player ids must be unique');
  const numericSeed = seedFrom(seed);
  const rng = new Rng(numericSeed);
  const deck = rng.shuffle(Array.from({ length: DECK_SIZE }, (_, i) => i));
  const state: GameState = {
    version: 0,
    seed: numericSeed,
    rng: rng.state,
    config,
    players: seats.map((s) => ({ id: s.id, name: s.name, hand: [], bank: [], sets: [] })),
    deck,
    discard: [],
    turn: { player: 0, playsUsed: 0, phase: 'play', number: 0 },
    pending: null,
    winner: null,
    log: [],
    nextSetId: 1,
  };
  addLog(state, `New game for ${seats.map((s) => s.name).join(', ')}`);
  for (let i = 0; i < config.startingHand; i++) {
    for (const p of state.players) drawCards(state, p, 1);
  }
  startTurn(state, 0);
  return state;
}
