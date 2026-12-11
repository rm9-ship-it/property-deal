import { Rng } from '../rng.js';
import type { GameState, PlayerState } from '../types.js';
import { addLog, check, currentPlayer, removeFrom } from './util.js';

/** Draw n cards, reshuffling the discard pile into the deck if it runs out. */
export function drawCards(state: GameState, player: PlayerState, n: number): number {
  let drawn = 0;
  for (let i = 0; i < n; i++) {
    if (state.deck.length === 0) {
      if (state.discard.length === 0) break;
      const rng = new Rng(state.rng);
      state.deck = rng.shuffle([...state.discard]);
      state.rng = rng.state;
      state.discard = [];
      addLog(state, 'The draw pile ran out: the discard pile was shuffled into a new draw pile');
    }
    player.hand.push(state.deck.pop()!);
    drawn++;
  }
  return drawn;
}

export function startTurn(state: GameState, playerIndex: number): void {
  state.turn = { player: playerIndex, playsUsed: 0, phase: 'play', number: state.turn.number + 1 };
  const p = currentPlayer(state);
  const n = p.hand.length === 0 ? state.config.drawWhenEmpty : state.config.drawPerTurn;
  const drawn = drawCards(state, p, n);
  addLog(state, `${p.name}'s turn: drew ${drawn} card${drawn === 1 ? '' : 's'}`, p.id);
}

function advanceTurn(state: GameState): void {
  startTurn(state, (state.turn.player + 1) % state.players.length);
}

export function excessCards(state: GameState, player: PlayerState): number {
  return Math.max(0, player.hand.length - state.config.handLimit);
}

/** END_TURN: go to the discard phase if over the hand limit, otherwise pass to the next player. */
export function endTurn(state: GameState): void {
  const p = currentPlayer(state);
  const plays = state.turn.playsUsed;
  if (excessCards(state, p) > 0) {
    state.turn.phase = 'discard';
    addLog(state, `${p.name} must discard down to ${state.config.handLimit} cards`, p.id);
    return;
  }
  addLog(state, `${p.name} ended their turn${plays < state.config.playsPerTurn ? ` after ${plays} play${plays === 1 ? '' : 's'}` : ''}`, p.id);
  advanceTurn(state);
}

export function discardCards(state: GameState, cards: number[]): void {
  const p = currentPlayer(state);
  const excess = excessCards(state, p);
  check(new Set(cards).size === cards.length, 'Duplicate cards');
  check(cards.length === excess, `Discard exactly ${excess} card${excess === 1 ? '' : 's'}`);
  for (const c of cards) check(p.hand.includes(c), 'You can only discard cards from your hand');
  for (const c of cards) {
    removeFrom(p.hand, c);
    state.discard.push(c);
  }
  addLog(state, `${p.name} discarded ${cards.length} card${cards.length === 1 ? '' : 's'} and ended their turn`, p.id);
  advanceTurn(state);
}

/** Timer ran out with nothing pending: end the turn, auto-discarding the newest cards if needed. */
export function timeoutTurn(state: GameState): void {
  const p = currentPlayer(state);
  addLog(state, `${p.name} ran out of time`, p.id);
  if (state.turn.phase === 'play') {
    endTurn(state);
    if (state.turn.phase === 'play') return; // turn already passed
  }
  discardCards(state, p.hand.slice(p.hand.length - excessCards(state, p)));
}
