import { SYSTEM, type Action, type ApplyResult, type GameState, type PlayerId } from '../types.js';
import { pay, respond, timeoutPending } from './pending.js';
import { moveWild, playAction, playBank, playProperty, playRent } from './play.js';
import { checkWinner } from './sets.js';
import { discardCards, endTurn, timeoutTurn } from './turn.js';
import { check, currentPlayer, getPlayer, RuleError } from './util.js';

/** GameState is plain JSON data, so a JSON round-trip is a safe, portable deep copy. */
function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/**
 * The single entry point for changing game state. Pure: the input state is
 * never modified. Returns the new state, or an error if the intent is illegal.
 */
export function applyAction(state: GameState, action: Action, actorId: PlayerId): ApplyResult {
  try {
    if (state.winner) return { ok: false, error: 'The game is over' };
    const draft = clone(state);
    if (action.type === 'TIMEOUT') {
      check(actorId === SYSTEM, 'Only the server can time out a turn');
    } else {
      getPlayer(draft, actorId);
    }
    dispatch(draft, action, actorId);
    checkWinner(draft);
    draft.version++;
    return { ok: true, state: draft };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, error: e.message };
    throw e;
  }
}

function dispatch(state: GameState, action: Action, actorId: PlayerId): void {
  switch (action.type) {
    case 'PLAY_BANK':
      return playBank(state, actorId, action.card);
    case 'PLAY_PROPERTY':
      return playProperty(state, actorId, action.card, action.colour, action.setId);
    case 'PLAY_RENT':
      return playRent(state, actorId, action.card, action.setId, action.target, action.surges ?? []);
    case 'PLAY_ACTION':
      return playAction(state, actorId, action);
    case 'MOVE_WILD':
      return moveWild(state, actorId, action.card, action.colour, action.setId);
    case 'RESPOND':
      return respond(state, actorId, action.cancel, action.target);
    case 'PAY':
      return pay(state, actorId, action.cards);
    case 'DISCARD':
      check(currentPlayer(state).id === actorId, "It's not your turn");
      check(state.turn.phase === 'discard', 'You only discard at the end of your turn');
      return discardCards(state, action.cards);
    case 'END_TURN':
      check(currentPlayer(state).id === actorId, "It's not your turn");
      check(!state.pending, 'Waiting for other players to respond');
      check(state.turn.phase === 'play', 'Discard down to the hand limit first');
      return endTurn(state);
    case 'TIMEOUT':
      if (state.pending) return timeoutPending(state);
      return timeoutTurn(state);
    default: {
      const never: never = action;
      throw new RuleError(`Unknown action ${(never as { type: string }).type}`);
    }
  }
}
