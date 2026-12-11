import {
  card,
  COLOUR_INFO,
  isComplete,
  rentFor,
  type Colour,
  type Effect,
  type Pending,
  type PlayerView,
  type PropertySet,
  type PublicPlayer,
} from '@property-deal/shared';

export const money = (n: number) => `$${n}M`;

export function playerName(view: PlayerView | null, id: string | undefined): string {
  if (!id) return '';
  if (view && id === view.you) return 'You';
  return view?.players.find((p) => p.id === id)?.name ?? 'Someone';
}

export function findSet(view: PlayerView, setId: string): { owner: PublicPlayer; set: PropertySet } | null {
  for (const owner of view.players) {
    const set = owner.sets.find((s) => s.id === setId);
    if (set) return { owner, set };
  }
  return null;
}

export function ownerOfCard(view: PlayerView, cardId: number): PublicPlayer | undefined {
  return view.players.find((p) => p.sets.some((s) => s.cards.includes(cardId)));
}

/** "3 cards": how much is in an opponent's bank is hidden, only the card count shows. */
export function bankCards(n: number): string {
  return `${n} card${n === 1 ? '' : 's'}`;
}

export function bankTotal(p: PublicPlayer): number {
  return p.bank.reduce((s, c) => s + card(c).value, 0);
}

export function colourName(c: Colour): string {
  return COLOUR_INFO[c].name;
}

export function setComplete(view: PlayerView, set: PropertySet): boolean {
  return isComplete(set, view.config.houseRules);
}

export function setRent(view: PlayerView, set: PropertySet): number {
  return rentFor(set, view.config.houseRules);
}

export function completeCount(view: PlayerView, p: PublicPlayer): number {
  return new Set(p.sets.filter((s) => setComplete(view, s)).map((s) => s.colour)).size;
}

export function debtAmount(p: Pending): number | null {
  return p.effect.type === 'debt' ? p.effect.amount : null;
}

/** What the pending action does, from the target's point of view. */
export function effectText(view: PlayerView, p: Pending): string {
  const e: Effect = p.effect;
  switch (e.type) {
    case 'debt':
      return `pay ${money(e.amount)}`;
    case 'steal_one':
      return `give up ${card(e.card).name}`;
    case 'swap':
      return `swap your ${card(e.take).name} for ${card(e.give).name}`;
    case 'steal_set': {
      const found = findSet(view, e.setId);
      return `hand over your ${found ? colourName(found.set.colour) : ''} set`;
    }
  }
}

/** Short "waiting for..." lines for everything still unresolved. */
export function waitingLines(view: PlayerView): string[] {
  const p = view.pending;
  if (!p) return [];
  const lines: string[] = [];
  const amount = debtAmount(p);
  for (const t of p.targets) {
    const who = playerName(view, t.player);
    const verb = who === 'You' ? '' : 's';
    switch (t.awaiting) {
      case 'target':
        lines.push(who === 'You' ? 'Waiting for you to respond…' : `Waiting for ${who} to respond…`);
        break;
      case 'actor': {
        const actor = playerName(view, p.actor);
        lines.push(actor === 'You' ? `${who} played Say No – your answer…` : `Waiting for ${actor} to answer ${who === 'You' ? 'your' : `${who}'s`} Say No…`);
        break;
      }
      case 'pay':
        lines.push(who === 'You' ? `Waiting for you to pay ${money(amount ?? 0)}…` : `Waiting for ${who} to pay ${money(amount ?? 0)}…`);
        break;
      case 'done':
        break;
    }
    void verb;
  }
  return lines;
}

/** Relative luminance check so header text stays readable on light colours. */
export function textOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? '#1d1d1f' : '#ffffff';
}
