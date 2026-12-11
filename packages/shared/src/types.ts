import type { Colour } from './cards.js';
import type { GameConfig } from './config.js';

export type PlayerId = string;

export interface PropertySet {
  id: string;
  colour: Colour;
  /** Property and wild card ids. A wild's current colour is the set's colour. */
  cards: number[];
  house: number | null;
  hotel: number | null;
}

export interface PlayerState {
  id: PlayerId;
  name: string;
  hand: number[];
  bank: number[];
  sets: PropertySet[];
}

export type Effect =
  | { type: 'debt'; amount: number; reason: 'rent' | 'collect' | 'party' }
  | { type: 'steal_one'; card: number }
  | { type: 'swap'; take: number; give: number }
  | { type: 'steal_set'; setId: string };

/**
 * One target's progress through an action:
 *  - target: the target may play Say No or accept
 *  - actor:  the target cancelled; the actor may counter with Say No or accept
 *  - pay:    the effect stands and the target must choose cards to pay
 *  - done:   resolved
 */
export interface PendingTarget {
  player: PlayerId;
  /** Say No cards played so far in this target's chain. Odd = currently cancelled. */
  cancels: number;
  awaiting: 'target' | 'actor' | 'pay' | 'done';
  result?: 'cancelled' | 'applied' | 'paid' | 'nothing';
  /** Cards paid, for debts. */
  paid?: number[];
}

export interface Pending {
  actor: PlayerId;
  /** The rent/action card that started this. */
  card: number;
  /** 2x Rent cards played with a rent card. */
  surges: number[];
  effect: Effect;
  targets: PendingTarget[];
  description: string;
}

export interface LogEntry {
  seq: number;
  turn: number;
  text: string;
  actor?: PlayerId;
}

export interface TurnState {
  /** Index into players. */
  player: number;
  playsUsed: number;
  phase: 'play' | 'discard';
  /** 1-based turn counter. */
  number: number;
}

export interface GameState {
  version: number;
  seed: number;
  rng: number;
  config: GameConfig;
  players: PlayerState[];
  deck: number[];
  discard: number[];
  turn: TurnState;
  pending: Pending | null;
  winner: PlayerId | null;
  log: LogEntry[];
  nextSetId: number;
}

export type Action =
  /** Put a money, action or rent card into your bank. */
  | { type: 'PLAY_BANK'; card: number }
  /** Put a property or wild into your property area. setId: an incomplete set of that colour, or 'new'. */
  | { type: 'PLAY_PROPERTY'; card: number; colour: Colour; setId?: string }
  /** Charge rent on one of your sets, optionally with 2x Rent cards. target is required for any-colour rent. */
  | { type: 'PLAY_RENT'; card: number; setId: string; target?: PlayerId; surges?: number[] }
  /**
   * Play an action card for its effect.
   *  - draw2:        no extra fields
   *  - collect:      target
   *  - party:        no extra fields
   *  - steal_one:    target, targetCard
   *  - swap:         target, targetCard, giveCard
   *  - steal_set:    target, setId (the target's set)
   *  - house/hotel:  setId (your set)
   */
  | {
      type: 'PLAY_ACTION';
      card: number;
      target?: PlayerId;
      targetCard?: number;
      giveCard?: number;
      setId?: string;
    }
  /** Move a wild in your property area to another colour/set (free, own turn only). */
  | { type: 'MOVE_WILD'; card: number; colour: Colour; setId?: string }
  /** Respond to a pending action. target: which chain, needed when the actor responds. */
  | { type: 'RESPOND'; cancel: boolean; target?: PlayerId }
  /** Pay a debt with cards from your bank / property area. */
  | { type: 'PAY'; cards: number[] }
  /** Discard down to the hand limit. */
  | { type: 'DISCARD'; cards: number[] }
  | { type: 'END_TURN' }
  /** Server-only: the turn or response timer ran out. */
  | { type: 'TIMEOUT' };

export type ActionType = Action['type'];

export const SYSTEM: PlayerId = '__system__';

export type ApplyResult = { ok: true; state: GameState } | { ok: false; error: string };

export interface PublicPlayer {
  id: PlayerId;
  name: string;
  handCount: number;
  /** Your own bank cards. Empty for opponents until the game is over: money is hidden. */
  bank: number[];
  /** Number of cards in this player's bank (always visible). */
  bankCount: number;
  sets: PropertySet[];
}

/** What one player is allowed to see. */
export interface PlayerView {
  you: PlayerId;
  version: number;
  config: GameConfig;
  players: PublicPlayer[];
  hand: number[];
  deckCount: number;
  discardCount: number;
  discardTop: number | null;
  turn: TurnState & { playerId: PlayerId; playsLeft: number };
  pending: Pending | null;
  winner: PlayerId | null;
  log: LogEntry[];
}
