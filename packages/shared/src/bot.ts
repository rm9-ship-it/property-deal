/**
 * Computer player. Pure and deterministic: given what the bot's own seat can see (its
 * PlayerView, so no other hands and no hidden bank amounts) and its legal moves, it scores
 * each move with simple card-game heuristics and returns the best one.
 *
 * The server calls this for bot seats, then sends the move through applyAction like any
 * other player's, so a bot can never break the rules.
 */
import { card, cardValue, COLOUR_INFO, isAction, type Colour } from './cards.js';
import { isComplete, rentFor, setSize } from './engine/sets.js';
import type { Action, PlayerId, PlayerView, PropertySet, PublicPlayer } from './types.js';

type Rules = PlayerView['config']['houseRules'];

/** How much the bot wants to keep a card in hand (used to choose discards). */
function keepValue(id: number): number {
  const c = card(id);
  switch (c.kind) {
    case 'property':
    case 'wild':
      return 60 + c.value;
    case 'money':
      return 20 + c.value * 3;
    case 'rent':
      return 25;
    case 'action':
      switch (c.action) {
        case 'cancel':
          return 100;
        case 'steal_set':
          return 95;
        case 'steal_one':
        case 'swap':
          return 55;
        case 'collect':
          return 45;
        case 'house':
        case 'hotel':
          return 40;
        case 'draw2':
          return 30;
        default:
          return 20;
      }
  }
}

function me(view: PlayerView): PublicPlayer {
  return view.players.find((p) => p.id === view.you)!;
}

/** Cards in my biggest open (incomplete) set of a colour, or 0. */
function progress(player: PublicPlayer, colour: Colour, rules: Rules): number {
  return Math.max(0, ...player.sets.filter((s) => s.colour === colour && !isComplete(s, rules)).map((s) => s.cards.length));
}

function completeColours(player: PublicPlayer, rules: Rules): Set<Colour> {
  return new Set(player.sets.filter((s) => isComplete(s, rules)).map((s) => s.colour));
}

/** Value of gaining a property of this colour: completing a set is worth most, winning more still. */
function gainValue(view: PlayerView, colour: Colour, cardId: number): number {
  const rules = view.config.houseRules;
  const p = me(view);
  const have = completeColours(p, rules);
  const cur = progress(p, colour, rules);
  const size = setSize(colour);
  const rainbow = card(cardId).kind === 'wild' && (card(cardId) as { any: boolean }).any;
  if (cur + 1 >= size) {
    if (have.has(colour)) return 30; // a second full set of a colour doesn't count towards winning
    return have.size + 1 >= view.config.setsToWin ? 1000 : 120;
  }
  if (rainbow && cur === 0) return 4; // a set of only Rainbow cards is worth little
  return 15 + Math.round((40 * (cur + 1)) / size) + COLOUR_INFO[colour].value;
}

function opponentsWithSomething(view: PlayerView, only?: PlayerId): PublicPlayer[] {
  return view.players.filter((p) => p.id !== view.you && (!only || p.id === only) && (p.bankCount > 0 || p.sets.length > 0));
}

function findSetById(view: PlayerView, setId: string | undefined): { owner: PublicPlayer; set: PropertySet } | undefined {
  for (const owner of view.players) {
    const set = owner.sets.find((s) => s.id === setId);
    if (set) return { owner, set };
  }
  return undefined;
}

function setOfCard(view: PlayerView, cardId: number): PropertySet | undefined {
  for (const p of view.players) for (const s of p.sets) if (s.cards.includes(cardId)) return s;
  return undefined;
}

/** Score one move made on the bot's own turn. Higher is better; END_TURN scores 0. */
function scoreTurnMove(view: PlayerView, a: Action): number {
  const rules = view.config.houseRules;
  const p = me(view);
  const left = view.turn.playsLeft;
  switch (a.type) {
    case 'END_TURN':
      return 0;
    case 'PLAY_PROPERTY':
      // A specific set id is only a variant of the same play; prefer letting the engine choose.
      return 50 + gainValue(view, a.colour, a.card) - (a.setId ? 1 : 0);
    case 'MOVE_WILD': {
      const from = setOfCard(view, a.card);
      if (from && isComplete(from, rules)) return -1;
      const cur = progress(p, a.colour, rules);
      // Only worth a play when it completes a set the bot doesn't already have.
      return cur + 1 >= setSize(a.colour) && !completeColours(p, rules).has(a.colour) ? 110 : -1;
    }
    case 'PLAY_BANK': {
      const c = card(a.card);
      if (c.kind === 'money') return 30 + c.value;
      if (isAction(a.card, 'cancel')) return 1; // keep Say No to defend
      const bank = p.bank.reduce((s, id) => s + cardValue(id), 0);
      // Bank actions when short of money; otherwise keep them to play later.
      return (bank < 5 ? 18 : 4) + c.value;
    }
    case 'PLAY_RENT': {
      const found = findSetById(view, a.setId);
      if (!found) return -1;
      const surges = a.surges?.length ?? 0;
      const amount = rentFor(found.set, rules) * 2 ** surges;
      const payers = opponentsWithSomething(view, a.target).length;
      if (payers === 0 || amount === 0) return -1;
      // Any-colour rent: charge the player with the most on the table.
      const richest = a.target ? targetWealth(view, a.target) : 0;
      return 10 + amount * 6 * payers - surges * 12 + richest;
    }
    case 'PLAY_ACTION': {
      const c = card(a.card);
      if (c.kind !== 'action') return -1;
      switch (c.action) {
        case 'draw2':
          return left >= 2 ? 70 : 20;
        case 'steal_set': {
          const found = findSetById(view, a.setId);
          if (!found) return -1;
          const have = completeColours(p, rules);
          if (have.has(found.set.colour)) return 60;
          return have.size + 1 >= view.config.setsToWin ? 2000 : 200;
        }
        case 'steal_one': {
          const set = setOfCard(view, a.targetCard!);
          if (!set) return -1;
          return 25 + gainValue(view, set.colour, a.targetCard!) + cardValue(a.targetCard!);
        }
        case 'swap': {
          const take = setOfCard(view, a.targetCard!);
          const give = setOfCard(view, a.giveCard!);
          if (!take || !give) return -1;
          const gain = gainValue(view, take.colour, a.targetCard!);
          // Giving away a card hurts more the more of that set we hold.
          const loss = 10 * give.cards.length + cardValue(a.giveCard!);
          const net = gain - loss;
          return net > 25 ? 20 + net : -1;
        }
        case 'collect':
          return opponentsWithSomething(view, a.target).length ? 45 + targetWealth(view, a.target!) : -1;
        case 'party':
          return opponentsWithSomething(view).length ? 25 + 12 * opponentsWithSomething(view).length : -1;
        case 'house':
        case 'hotel':
          return 48;
        default:
          return -1;
      }
    }
    default:
      return -1;
  }
}

/** A rough guess at how much a player has on the table (banks are hidden: count cards). */
function targetWealth(view: PlayerView, id: PlayerId): number {
  const t = view.players.find((p) => p.id === id);
  if (!t) return 0;
  return t.bankCount * 2 + t.sets.reduce((s, set) => s + set.cards.length, 0);
}

/** Whether the bot should play Say No against the pending action. */
function worthCancelling(view: PlayerView): boolean {
  const pending = view.pending!;
  const rules = view.config.houseRules;
  const p = me(view);
  const e = pending.effect;
  switch (e.type) {
    case 'steal_set':
      return true;
    case 'steal_one':
    case 'swap': {
      const id = e.type === 'steal_one' ? e.card : e.take;
      const set = p.sets.find((s) => s.cards.includes(id));
      return !!set && (set.cards.length >= 2 || cardValue(id) >= 3 || isComplete(set, rules));
    }
    case 'debt': {
      const bank = p.bank.reduce((s, id) => s + cardValue(id), 0);
      // Big bills, or any bill that would cost properties.
      return e.amount >= 5 || e.amount > bank;
    }
  }
}

/** Whether the bot, as the actor, should Say No back after the target said no. */
function worthCountering(view: PlayerView): boolean {
  const e = view.pending!.effect;
  return e.type === 'steal_set' || (e.type === 'debt' && e.amount >= 5) || e.type === 'steal_one';
}

/** Choose which cards to discard: the ones the bot values least. */
function chooseDiscards(view: PlayerView): number[] {
  const extra = view.hand.length - view.config.handLimit;
  if (extra <= 0) return [];
  return [...view.hand].sort((a, b) => keepValue(a) - keepValue(b) || a - b).slice(0, extra);
}

/**
 * The bot's move, or null when it has nothing to do. `legal` must be legalActions() for the
 * bot; the result is always one of those moves (or a PAY / DISCARD of the bot's own cards).
 */
export function chooseBotAction(view: PlayerView, legal: Action[]): Action | null {
  if (legal.length === 0 || view.winner) return null;

  // Discarding at the end of the turn.
  const discard = legal.find((a) => a.type === 'DISCARD');
  if (discard) return { type: 'DISCARD', cards: chooseDiscards(view) };

  // Paying: the engine's suggestion is the smallest overpayment, bank cards first.
  const pay = legal.find((a) => a.type === 'PAY');
  if (pay) return pay;

  // Responding to an action (as target), or to a Say No (as actor).
  const responds = legal.filter((a): a is Extract<Action, { type: 'RESPOND' }> => a.type === 'RESPOND');
  if (responds.length) {
    const cancel = responds.find((a) => a.cancel);
    const accept = responds.find((a) => !a.cancel)!;
    const asActor = view.pending?.actor === view.you;
    if (cancel && (asActor ? worthCountering(view) : worthCancelling(view))) return cancel;
    return accept;
  }

  // Own turn: the best-scoring move; end the turn when nothing beats doing nothing.
  let best: Action | null = null;
  let bestScore = 0;
  for (const a of legal) {
    const s = scoreTurnMove(view, a);
    if (s > bestScore) {
      best = a;
      bestScore = s;
    }
  }
  if (best) return best;
  return legal.find((a) => a.type === 'END_TURN') ?? legal[0]!;
}

/** Friendly names for computer players. */
export const BOT_NAMES = ['Robo Rita', 'Dealer Dave', 'Byte Bev', 'Chip Charlie'];
