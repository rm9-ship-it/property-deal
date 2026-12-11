import { card, COLOUR_INFO, isAction, placeableColours, type Colour } from '../cards.js';
import type { Action, Effect, GameState, PlayerId } from '../types.js';
import { payableCards, suggestPayment } from './pending.js';
import { isComplete, isOpen, isRentable } from './sets.js';
import { currentPlayer, getPlayer, opponents, playsLeft } from './util.js';

/**
 * Enumerate the legal intents for a player right now. Payment and discard
 * choices are combinatorial, so only representative options are listed
 * (a suggested payment and "pay everything"; discarding the newest cards).
 * Used by the fuzz tests and by the UI to enable/disable controls.
 */
export function legalActions(state: GameState, playerId: PlayerId): Action[] {
  if (state.winner) return [];
  const me = getPlayer(state, playerId);
  const rules = state.config.houseRules;
  const out: Action[] = [];
  const hasNoWay = me.hand.some((c) => isAction(c, 'cancel'));

  if (state.pending) {
    const pending = state.pending;
    for (const t of pending.targets) {
      if (t.player === playerId && t.awaiting === 'target') {
        out.push({ type: 'RESPOND', cancel: false });
        if (hasNoWay) out.push({ type: 'RESPOND', cancel: true });
      }
      if (t.player === playerId && t.awaiting === 'pay') {
        const amount = (pending.effect as Extract<Effect, { type: 'debt' }>).amount;
        out.push({ type: 'PAY', cards: suggestPayment(state, me, amount) });
        out.push({ type: 'PAY', cards: payableCards(state, me) });
      }
      if (pending.actor === playerId && t.awaiting === 'actor') {
        out.push({ type: 'RESPOND', cancel: false, target: t.player });
        const canAfford = !rules.cancelOnOwnTurnCostsPlay || playsLeft(state) > 0;
        if (hasNoWay && canAfford) out.push({ type: 'RESPOND', cancel: true, target: t.player });
      }
    }
    return out;
  }

  if (currentPlayer(state).id !== playerId) return out;

  if (state.turn.phase === 'discard') {
    const excess = me.hand.length - state.config.handLimit;
    out.push({ type: 'DISCARD', cards: me.hand.slice(me.hand.length - excess) });
    return out;
  }

  out.push({ type: 'END_TURN' });

  // Wild moves: free, or one play each under the wildMoveCostsPlay house rule.
  const canMoveWild = !state.config.houseRules.wildMoveCostsPlay || playsLeft(state) > 0;
  for (const set of canMoveWild ? me.sets : []) {
    for (const c of set.cards) {
      const def = card(c);
      if (def.kind !== 'wild') continue;
      for (const colour of def.colours) {
        if (colour !== set.colour) out.push({ type: 'MOVE_WILD', card: c, colour });
        for (const s of me.sets) {
          if (s !== set && s.colour === colour && isOpen(s)) out.push({ type: 'MOVE_WILD', card: c, colour, setId: s.id });
        }
      }
    }
  }

  const left = playsLeft(state);
  if (left <= 0) return out;
  const others = opponents(state, playerId);
  const surgeCards = me.hand.filter((c) => isAction(c, 'double_rent'));

  for (const c of new Set(me.hand)) {
    const def = card(c);
    switch (def.kind) {
      case 'money':
        out.push({ type: 'PLAY_BANK', card: c });
        break;
      case 'property':
      case 'wild':
        for (const colour of placeableColours(c)) out.push({ type: 'PLAY_PROPERTY', card: c, colour });
        break;
      case 'rent': {
        out.push({ type: 'PLAY_BANK', card: c });
        const maxSurges = Math.min(rules.maxRentSurges, surgeCards.length, left - 1);
        for (const set of me.sets) {
          if (!def.colours.includes(set.colour) || !isRentable(set, rules)) continue;
          for (let n = 0; n <= maxSurges; n++) {
            const surges = surgeCards.slice(0, n);
            if (def.any) {
              for (const o of others) out.push({ type: 'PLAY_RENT', card: c, setId: set.id, target: o.id, surges });
            } else {
              out.push({ type: 'PLAY_RENT', card: c, setId: set.id, surges });
            }
          }
        }
        break;
      }
      case 'action': {
        out.push({ type: 'PLAY_BANK', card: c });
        switch (def.action) {
          case 'draw2':
          case 'party':
            out.push({ type: 'PLAY_ACTION', card: c });
            break;
          case 'collect':
            for (const o of others) out.push({ type: 'PLAY_ACTION', card: c, target: o.id });
            break;
          case 'steal_one':
            for (const o of others)
              for (const s of o.sets)
                if (!isComplete(s, rules))
                  for (const tc of s.cards) out.push({ type: 'PLAY_ACTION', card: c, target: o.id, targetCard: tc });
            break;
          case 'swap': {
            const mine = me.sets.filter((s) => !isComplete(s, rules)).flatMap((s) => s.cards);
            for (const o of others)
              for (const s of o.sets)
                if (!isComplete(s, rules))
                  for (const tc of s.cards)
                    for (const give of mine) out.push({ type: 'PLAY_ACTION', card: c, target: o.id, targetCard: tc, giveCard: give });
            break;
          }
          case 'steal_set':
            for (const o of others)
              for (const s of o.sets) if (isComplete(s, rules)) out.push({ type: 'PLAY_ACTION', card: c, target: o.id, setId: s.id });
            break;
          case 'house':
          case 'hotel':
            for (const s of me.sets) {
              if (!isComplete(s, rules) || !buildable(s.colour)) continue;
              if (def.action === 'house' ? s.house === null : (rules.bigHouseWithoutHouse || s.house !== null) && s.hotel === null)
                out.push({ type: 'PLAY_ACTION', card: c, setId: s.id });
            }
            break;
          case 'cancel':
          case 'double_rent':
            break;
        }
        break;
      }
    }
  }
  return out;
}

function buildable(colour: Colour): boolean {
  return COLOUR_INFO[colour].buildable;
}
