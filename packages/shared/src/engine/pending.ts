import { card, cardValue, COLOUR_INFO, isAction, isPropertyLike, isRainbow } from '../cards.js';
import type { Effect, GameState, Pending, PendingTarget, PlayerId, PlayerState } from '../types.js';
import { autoPlace, checkWinner, findSet, isComplete, normaliseSets, removeFromSets, setOfCard } from './sets.js';
import { addLog, check, fail, getPlayer, money, playsLeft, removeFrom } from './util.js';

// ---------------------------------------------------------------------------
// Payment helpers
// ---------------------------------------------------------------------------

/** Every card a player could hand over to pay a debt. Hand cards never count. */
export function payableCards(state: GameState, player: PlayerState): number[] {
  const rules = state.config.houseRules;
  const out = [...player.bank];
  for (const s of player.sets) {
    for (const c of s.cards) if (!isRainbow(c)) out.push(c);
    if (rules.buildingsPayable) {
      if (s.house !== null) out.push(s.house);
      if (s.hotel !== null) out.push(s.hotel);
    }
  }
  return out;
}

export function payableTotal(state: GameState, player: PlayerState): number {
  return payableCards(state, player).reduce((sum, c) => sum + cardValue(c), 0);
}

const sum = (cards: number[]) => cards.reduce((s, c) => s + cardValue(c), 0);

/**
 * Choose cards to pay `amount` with the smallest possible overpayment,
 * preferring bank cards over properties, then fewer cards. Used for timeouts
 * and to suggest a payment in the UI.
 */
export function suggestPayment(state: GameState, player: PlayerState, amount: number): number[] {
  const all = payableCards(state, player);
  if (sum(all) <= amount) return all;
  // A House under a Big House can't be paid alone; leave both houses-under-towers out of the search.
  const housesUnderTowers = new Set(player.sets.filter((s) => s.hotel !== null && s.house !== null).map((s) => s.house!));
  const candidates = all.filter((c) => !housesUnderTowers.has(c));
  if (sum(candidates) < amount) return all;

  interface Best {
    props: number;
    picks: number[];
  }
  const better = (a: Best, b: Best | undefined) =>
    !b || a.props < b.props || (a.props === b.props && a.picks.length < b.picks.length);
  let dp = new Map<number, Best>([[0, { props: 0, picks: [] }]]);
  for (const c of candidates) {
    const next = new Map(dp);
    const isProp = isPropertyLike(c) ? 1 : 0;
    for (const [s, best] of dp) {
      const cand: Best = { props: best.props + isProp, picks: [...best.picks, c] };
      const key = s + cardValue(c);
      if (better(cand, next.get(key))) next.set(key, cand);
    }
    dp = next;
  }
  const sums = [...dp.keys()].filter((s) => s >= amount).sort((a, b) => a - b);
  return dp.get(sums[0]!)!.picks;
}

const towersFirst = (cards: number[]) =>
  [...cards].sort((a, b) => (isAction(a, 'hotel') ? -1 : 0) - (isAction(b, 'hotel') ? -1 : 0));

function transferPayment(state: GameState, from: PlayerState, to: PlayerState, cards: number[]): void {
  for (const c of towersFirst(cards)) {
    if (removeFrom(from.bank, c)) {
      to.bank.push(c);
    } else if (isPropertyLike(c)) {
      removeFromSets(from, c);
      autoPlace(state, to, c);
    } else {
      // A building paid from the table becomes money in the receiver's bank.
      removeFromSets(from, c);
      to.bank.push(c);
    }
  }
  normaliseSets(state, from);
  normaliseSets(state, to);
}

// ---------------------------------------------------------------------------
// Pending lifecycle
// ---------------------------------------------------------------------------

export function createPending(
  state: GameState,
  actor: PlayerId,
  cardId: number,
  surges: number[],
  effect: Effect,
  targets: PlayerId[],
  description: string,
): void {
  const pending: Pending = {
    actor,
    card: cardId,
    surges,
    effect,
    targets: targets.map<PendingTarget>((player) => ({ player, cancels: 0, awaiting: 'target' })),
    description,
  };
  state.pending = pending;
  addLog(state, description, actor);
  if (effect.type === 'debt') {
    // Nothing to take: the debt is cancelled straight away (no need to reveal whether they hold Say No).
    for (const t of pending.targets) {
      if (payableTotal(state, getPlayer(state, t.player)) === 0) {
        t.awaiting = 'done';
        t.result = 'nothing';
        addLog(state, `${getPlayer(state, t.player).name} has nothing to pay with`, t.player);
      }
    }
  }
  finishIfDone(state);
}

function finishIfDone(state: GameState): void {
  if (state.pending && state.pending.targets.every((t) => t.awaiting === 'done')) state.pending = null;
}

function applyEffect(state: GameState, pending: Pending, t: PendingTarget): void {
  const actor = getPlayer(state, pending.actor);
  const target = getPlayer(state, t.player);
  const rules = state.config.houseRules;
  const effect = pending.effect;
  switch (effect.type) {
    case 'debt': {
      const total = payableTotal(state, target);
      if (total === 0) {
        t.awaiting = 'done';
        t.result = 'nothing';
        addLog(state, `${target.name} has nothing to pay with`, target.id);
      } else if (total <= effect.amount) {
        payDebt(state, t, payableCards(state, target));
      } else {
        t.awaiting = 'pay';
      }
      return;
    }
    case 'steal_one': {
      const set = setOfCard(target, effect.card);
      check(set && set.cards.includes(effect.card) && !isComplete(set, rules), 'That property can no longer be taken');
      removeFromSets(target, effect.card);
      autoPlace(state, actor, effect.card);
      addLog(state, `${actor.name} took ${card(effect.card).name} from ${target.name}`, actor.id);
      break;
    }
    case 'swap': {
      const theirs = setOfCard(target, effect.take);
      const mine = setOfCard(actor, effect.give);
      check(theirs && !isComplete(theirs, rules), 'That property can no longer be swapped');
      check(mine && !isComplete(mine, rules), 'Your property can no longer be swapped');
      removeFromSets(target, effect.take);
      removeFromSets(actor, effect.give);
      autoPlace(state, actor, effect.take);
      autoPlace(state, target, effect.give);
      addLog(state, `${actor.name} swapped ${card(effect.give).name} for ${target.name}'s ${card(effect.take).name}`, actor.id);
      break;
    }
    case 'steal_set': {
      const set = findSet(target, effect.setId);
      check(set && isComplete(set, rules), 'That set can no longer be taken');
      target.sets.splice(target.sets.indexOf(set), 1);
      actor.sets.push(set);
      addLog(state, `${actor.name} took ${target.name}'s complete ${COLOUR_INFO[set.colour].name} set`, actor.id);
      break;
    }
  }
  normaliseSets(state, actor);
  normaliseSets(state, target);
  t.awaiting = 'done';
  t.result = 'applied';
  checkWinner(state);
}

function payDebt(state: GameState, t: PendingTarget, cards: number[]): void {
  const pending = state.pending!;
  const actor = getPlayer(state, pending.actor);
  const payer = getPlayer(state, t.player);
  const amount = (pending.effect as Extract<Effect, { type: 'debt' }>).amount;
  transferPayment(state, payer, actor, cards);
  t.awaiting = 'done';
  t.result = 'paid';
  t.paid = cards;
  const total = sum(cards);
  addLog(
    state,
    `${payer.name} paid ${actor.name} ${money(total)}${total < amount ? ` (all they had, owed ${money(amount)})` : ''}`,
    payer.id,
  );
  checkWinner(state);
}

/** RESPOND: play Say No (cancel: true) or let the current state of the chain stand. */
export function respond(state: GameState, actorId: PlayerId, cancel: boolean, targetId?: PlayerId): void {
  const pending = state.pending;
  check(pending, 'There is nothing to respond to');
  let t: PendingTarget | undefined;
  if (actorId === pending.actor) {
    const waiting = pending.targets.filter((x) => x.awaiting === 'actor');
    t = targetId ? waiting.find((x) => x.player === targetId) : waiting.length === 1 ? waiting[0] : undefined;
    check(t, waiting.length > 1 ? 'Choose which response to answer' : 'Nothing is waiting for you');
  } else {
    t = pending.targets.find((x) => x.player === actorId && x.awaiting === 'target');
    check(t, 'Nothing is waiting for you');
  }
  const responder = getPlayer(state, actorId);
  if (cancel) {
    const noWay = responder.hand.find((c) => isAction(c, 'cancel'));
    check(noWay !== undefined, 'You have no Say No card');
    const isOwnTurnActor = actorId === pending.actor;
    if (isOwnTurnActor && state.config.houseRules.cancelOnOwnTurnCostsPlay) {
      check(playsLeft(state) > 0, 'No plays left to play Say No');
      state.turn.playsUsed++;
    }
    removeFrom(responder.hand, noWay);
    state.discard.push(noWay);
    t.cancels++;
    t.awaiting = t.awaiting === 'target' ? 'actor' : 'target';
    addLog(state, `${responder.name} played Say No${t.cancels > 1 ? ` (chain of ${t.cancels})` : ''}`, actorId);
  } else if (t.awaiting === 'actor') {
    t.awaiting = 'done';
    t.result = 'cancelled';
    addLog(state, `${getPlayer(state, t.player).name} blocked ${responder.name}'s ${card(pending.card).name}`, t.player);
  } else {
    applyEffect(state, pending, t);
  }
  finishIfDone(state);
}

/** PAY: the debtor chooses which cards to hand over. */
export function pay(state: GameState, actorId: PlayerId, cards: number[]): void {
  const pending = state.pending;
  check(pending, 'There is nothing to pay');
  const t = pending.targets.find((x) => x.player === actorId && x.awaiting === 'pay');
  check(t, 'You do not owe anything right now');
  const payer = getPlayer(state, actorId);
  const amount = (pending.effect as Extract<Effect, { type: 'debt' }>).amount;
  const allowed = payableCards(state, payer);
  check(new Set(cards).size === cards.length, 'Duplicate cards');
  for (const c of cards) {
    if (!allowed.includes(c)) {
      if (isRainbow(c)) fail('Rainbow wilds have no value and cannot be used to pay');
      if (payer.hand.includes(c)) fail('Cards in your hand cannot be used to pay');
      fail('You can only pay with cards from your bank or property area');
    }
    const set = setOfCard(payer, c);
    if (set && set.house === c && set.hotel !== null) {
      check(cards.includes(set.hotel), 'Pay with the Big House before its House');
    }
  }
  const total = sum(cards);
  if (sum(allowed) <= amount) {
    check(cards.length === allowed.length, 'You must pay with everything you have on the table');
  } else {
    check(total >= amount, `That only covers ${money(total)} of ${money(amount)}`);
  }
  payDebt(state, t, cards);
  finishIfDone(state);
}

/** Timer ran out while waiting on responses: everyone accepts, and debtors auto-pay. */
export function timeoutPending(state: GameState): void {
  for (let guard = 0; state.pending && guard < 100; guard++) {
    const pending: Pending = state.pending;
    const t = pending.targets.find((x) => x.awaiting !== 'done')!;
    if (t.awaiting === 'pay') {
      const payer = getPlayer(state, t.player);
      const amount = (pending.effect as Extract<Effect, { type: 'debt' }>).amount;
      payDebt(state, t, suggestPayment(state, payer, amount));
      finishIfDone(state);
    } else {
      respond(state, t.awaiting === 'actor' ? pending.actor : t.player, false, t.player);
    }
  }
}
