import { card, COLOUR_INFO, isAction, isPropertyLike, type Colour } from '../cards.js';
import type { Action, GameState, PlayerId, PlayerState } from '../types.js';
import { createPending } from './pending.js';
import {
  findSet,
  isComplete,
  isOpen,
  isRentable,
  normaliseSets,
  placeProperty,
  removeFromSets,
  rentFor,
  setOfCard,
} from './sets.js';
import { drawCards } from './turn.js';
import { addLog, check, currentPlayer, fail, getPlayer, money, opponents, playsLeft, removeFrom } from './util.js';

/** The actor must be the active player, in the play phase, with nothing pending. */
export function requireOwnTurn(state: GameState, actorId: PlayerId): PlayerState {
  const p = currentPlayer(state);
  check(p.id === actorId, "It's not your turn");
  check(!state.pending, 'Waiting for other players to respond');
  check(state.turn.phase === 'play', 'Discard down to the hand limit first');
  return p;
}

function requirePlays(state: GameState, n: number): void {
  const left = playsLeft(state);
  check(left >= n, left === 0 ? 'No plays left this turn' : `That needs ${n} plays and you have ${left}`);
}

function takeFromHand(p: PlayerState, cardId: number): void {
  check(p.hand.includes(cardId), 'That card is not in your hand');
  removeFrom(p.hand, cardId);
}

function requireOpponent(state: GameState, actor: PlayerState, target: PlayerId | undefined): PlayerState {
  check(target, 'Choose a player');
  check(target !== actor.id, "You can't target yourself");
  return getPlayer(state, target);
}

export function playBank(state: GameState, actorId: PlayerId, cardId: number): void {
  const p = requireOwnTurn(state, actorId);
  requirePlays(state, 1);
  check(p.hand.includes(cardId), 'That card is not in your hand');
  check(!isPropertyLike(cardId), 'Properties cannot be put in the bank');
  takeFromHand(p, cardId);
  p.bank.push(cardId);
  state.turn.playsUsed++;
  const c = card(cardId);
  // The amount isn't logged: other players can't see how much money you have.
  addLog(state, `${p.name} put a card in their bank`, p.id);
}

export function playProperty(state: GameState, actorId: PlayerId, cardId: number, colour: Colour, setId?: string): void {
  const p = requireOwnTurn(state, actorId);
  requirePlays(state, 1);
  check(p.hand.includes(cardId), 'That card is not in your hand');
  check(isPropertyLike(cardId), 'That is not a property');
  placeProperty(state, p, cardId, colour, setId);
  takeFromHand(p, cardId);
  normaliseSets(state, p);
  state.turn.playsUsed++;
  addLog(state, `${p.name} played ${card(cardId).name}${card(cardId).kind === 'wild' ? ` as ${COLOUR_INFO[colour].name}` : ''}`, p.id);
}

export function playRent(
  state: GameState,
  actorId: PlayerId,
  cardId: number,
  setId: string,
  targetId: PlayerId | undefined,
  surges: number[],
): void {
  const p = requireOwnTurn(state, actorId);
  const rules = state.config.houseRules;
  const rentCard = card(cardId);
  check(p.hand.includes(cardId), 'That card is not in your hand');
  check(rentCard.kind === 'rent', 'That is not a Rent card');
  check(new Set(surges).size === surges.length && !surges.includes(cardId), 'Duplicate cards');
  check(surges.length <= rules.maxRentSurges, `At most ${rules.maxRentSurges} 2x Rent card(s) per rent`);
  for (const s of surges) {
    check(p.hand.includes(s), 'That 2x Rent is not in your hand');
    check(isAction(s, 'double_rent'), 'Only 2x Rent cards can boost rent');
  }
  requirePlays(state, 1 + surges.length);
  const set = findSet(p, setId);
  check(set, 'Choose one of your property sets');
  check(rentCard.colours.includes(set.colour), `This Rent card can't charge for ${COLOUR_INFO[set.colour].name}`);
  check(isRentable(set, rules), 'A set of only Rainbow wilds cannot be charged rent');

  let targets: PlayerState[];
  if (rentCard.any) {
    targets = [requireOpponent(state, p, targetId)];
  } else {
    targets = opponents(state, p.id);
  }
  const amount = rentFor(set, rules) * 2 ** surges.length;

  takeFromHand(p, cardId);
  state.discard.push(cardId);
  for (const s of surges) {
    takeFromHand(p, s);
    state.discard.push(s);
  }
  state.turn.playsUsed += 1 + surges.length;
  const who = rentCard.any ? targets[0]!.name : 'everyone';
  const boost = surges.length ? ` with ${surges.length === 1 ? '2x Rent' : `${surges.length} 2x Rent cards`}` : '';
  createPending(
    state,
    p.id,
    cardId,
    surges,
    { type: 'debt', amount, reason: 'rent' },
    targets.map((t) => t.id),
    `${p.name} charged ${who} ${money(amount)} rent for ${COLOUR_INFO[set.colour].name}${boost}`,
  );
}

export function playAction(state: GameState, actorId: PlayerId, a: Extract<Action, { type: 'PLAY_ACTION' }>): void {
  const p = requireOwnTurn(state, actorId);
  const rules = state.config.houseRules;
  const c = card(a.card);
  check(p.hand.includes(a.card), 'That card is not in your hand');
  check(c.kind === 'action', 'That is not an action card');
  requirePlays(state, 1);

  const discardIt = () => {
    takeFromHand(p, a.card);
    state.discard.push(a.card);
    state.turn.playsUsed++;
  };

  switch (c.action) {
    case 'cancel':
      fail('Say No can only be played in response to an action');
    // eslint-disable-next-line no-fallthrough
    case 'double_rent':
      fail('2x Rent is played together with a Rent card');
    // eslint-disable-next-line no-fallthrough
    case 'draw2': {
      discardIt();
      const n = drawCards(state, p, 2);
      addLog(state, `${p.name} played Pickup 2 and drew ${n} card${n === 1 ? '' : 's'}`, p.id);
      return;
    }
    case 'collect': {
      const t = requireOpponent(state, p, a.target);
      discardIt();
      createPending(state, p.id, a.card, [], { type: 'debt', amount: 5, reason: 'collect' }, [t.id], `${p.name} played Collections: ${t.name} owes ${money(5)}`);
      return;
    }
    case 'party': {
      discardIt();
      createPending(
        state,
        p.id,
        a.card,
        [],
        { type: 'debt', amount: 2, reason: 'party' },
        opponents(state, p.id).map((o) => o.id),
        `${p.name} played Party Time: everyone owes ${money(2)}`,
      );
      return;
    }
    case 'steal_one': {
      const t = requireOpponent(state, p, a.target);
      check(a.targetCard !== undefined, 'Choose a property to take');
      const set = setOfCard(t, a.targetCard);
      check(set && set.cards.includes(a.targetCard), `${t.name} doesn't have that property`);
      check(!isComplete(set, rules), "You can't take a property from a complete set");
      discardIt();
      createPending(state, p.id, a.card, [], { type: 'steal_one', card: a.targetCard }, [t.id], `${p.name} played Steal on ${t.name}'s ${card(a.targetCard).name}`);
      return;
    }
    case 'swap': {
      const t = requireOpponent(state, p, a.target);
      check(a.targetCard !== undefined && a.giveCard !== undefined, 'Choose a property to give and one to take');
      const theirs = setOfCard(t, a.targetCard);
      check(theirs && theirs.cards.includes(a.targetCard), `${t.name} doesn't have that property`);
      check(!isComplete(theirs, rules), "You can't take a property from a complete set");
      const mine = setOfCard(p, a.giveCard);
      check(mine && mine.cards.includes(a.giveCard), "You don't have that property");
      check(!isComplete(mine, rules), "You can't give a property from a complete set");
      discardIt();
      createPending(
        state,
        p.id,
        a.card,
        [],
        { type: 'swap', take: a.targetCard, give: a.giveCard },
        [t.id],
        `${p.name} played Swap: ${card(a.giveCard).name} for ${t.name}'s ${card(a.targetCard).name}`,
      );
      return;
    }
    case 'steal_set': {
      const t = requireOpponent(state, p, a.target);
      check(a.setId, 'Choose a set to take');
      const set = findSet(t, a.setId);
      check(set, `${t.name} doesn't have that set`);
      check(isComplete(set, rules), 'Deal Break only works on a complete set');
      discardIt();
      createPending(
        state,
        p.id,
        a.card,
        [],
        { type: 'steal_set', setId: set.id },
        [t.id],
        `${p.name} played Deal Break on ${t.name}'s ${COLOUR_INFO[set.colour].name} set`,
      );
      return;
    }
    case 'house':
    case 'hotel': {
      check(a.setId, 'Choose one of your complete sets');
      const set = findSet(p, a.setId);
      check(set, 'Choose one of your complete sets');
      check(isComplete(set, rules), 'Buildings can only go on a complete set');
      check(COLOUR_INFO[set.colour].buildable, `No buildings on ${COLOUR_INFO[set.colour].name}`);
      if (c.action === 'house') {
        check(set.house === null, 'That set already has a House');
        set.house = a.card;
      } else {
        check(rules.bigHouseWithoutHouse || set.house !== null, 'A Big House needs a House first');
        check(set.hotel === null, 'That set already has a Big House');
        set.hotel = a.card;
      }
      takeFromHand(p, a.card);
      state.turn.playsUsed++;
      addLog(state, `${p.name} built a ${c.name} on ${COLOUR_INFO[set.colour].name}`, p.id);
      return;
    }
  }
}

export function moveWild(state: GameState, actorId: PlayerId, cardId: number, colour: Colour, setId?: string): void {
  const p = requireOwnTurn(state, actorId);
  const c = card(cardId);
  check(c.kind === 'wild', 'Only wild properties can be moved');
  const from = setOfCard(p, cardId);
  check(from, 'That card is not in your property area');
  check(c.colours.includes(colour), `That wild can't be ${COLOUR_INFO[colour].name}`);
  if (setId && setId !== 'new') {
    check(setId !== from.id, 'It is already in that set');
    const to = findSet(p, setId);
    check(to && to.colour === colour && isOpen(to), 'You can only move a wild into an incomplete set of that colour');
  } else if (!setId) {
    check(colour !== from.colour || p.sets.some((s) => s !== from && s.colour === colour && isOpen(s)), 'It is already that colour');
  }
  const costsPlay = state.config.houseRules.wildMoveCostsPlay;
  if (costsPlay) check(playsLeft(state) > 0, 'Moving a wild uses a play, and you have none left');
  removeFromSets(p, cardId);
  // Pick the destination before normalising, so an emptied source set doesn't confuse auto-selection.
  const dest = setId ?? p.sets.find((s) => s !== from && s.colour === colour && isOpen(s))?.id ?? 'new';
  placeProperty(state, p, cardId, colour, dest);
  normaliseSets(state, p);
  if (costsPlay) state.turn.playsUsed++;
  addLog(state, `${p.name} moved ${c.name} to ${COLOUR_INFO[colour].name}`, p.id);
}
