import type { GameState, PlayerId, PlayerView } from '../types.js';
import { playsLeft } from './util.js';

export const VIEW_LOG_LIMIT = 100;

/**
 * Personalised view for one player: their own hand and bank, opponents' hand and bank
 * card counts, and everything public on the table. Opponents' bank cards (so how much money
 * they have) are only revealed once the game is over. The deck order is never included.
 */
export function getPlayerView(state: GameState, playerId: PlayerId): PlayerView {
  const me = state.players.find((p) => p.id === playerId);
  return {
    you: playerId,
    version: state.version,
    config: state.config,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      handCount: p.hand.length,
      bank: p.id === playerId || state.winner ? [...p.bank] : [],
      bankCount: p.bank.length,
      sets: p.sets.map((s) => ({ ...s, cards: [...s.cards] })),
    })),
    hand: me ? [...me.hand] : [],
    deckCount: state.deck.length,
    discardCount: state.discard.length,
    discardTop: state.discard[state.discard.length - 1] ?? null,
    turn: {
      ...state.turn,
      playerId: state.players[state.turn.player]!.id,
      playsLeft: playsLeft(state),
    },
    pending: state.pending ? (JSON.parse(JSON.stringify(state.pending)) as typeof state.pending) : null,
    winner: state.winner,
    log: state.log.slice(-VIEW_LOG_LIMIT),
  };
}
