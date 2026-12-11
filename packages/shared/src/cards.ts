/**
 * Card catalogue. 106 cards, numbered 0..105. Game state only ever stores
 * these numeric ids; everything else is looked up here.
 */

export type Colour =
  | 'brown'
  | 'lightBlue'
  | 'pink'
  | 'orange'
  | 'red'
  | 'yellow'
  | 'green'
  | 'darkBlue'
  | 'transit'
  | 'utility';

export const COLOURS: readonly Colour[] = [
  'brown',
  'lightBlue',
  'pink',
  'orange',
  'red',
  'yellow',
  'green',
  'darkBlue',
  'transit',
  'utility',
];

export interface ColourInfo {
  name: string;
  /** Cards needed for a complete set. */
  setSize: number;
  /** Rent by number of cards owned (index 0 = one card). */
  rent: readonly number[];
  /** Bank value of a plain property card of this colour. */
  value: number;
  /** Whether houses/towers may be added. */
  buildable: boolean;
  /** Display colour used by the client. */
  hex: string;
}

export const COLOUR_INFO: Record<Colour, ColourInfo> = {
  brown: { name: 'Brown', setSize: 2, rent: [1, 2], value: 1, buildable: true, hex: '#8a5a3b' },
  lightBlue: { name: 'Sky', setSize: 3, rent: [1, 2, 3], value: 1, buildable: true, hex: '#7cc7ec' },
  pink: { name: 'Pink', setSize: 3, rent: [1, 2, 4], value: 2, buildable: true, hex: '#d9529b' },
  orange: { name: 'Orange', setSize: 3, rent: [1, 3, 5], value: 2, buildable: true, hex: '#f08a24' },
  red: { name: 'Red', setSize: 3, rent: [2, 3, 6], value: 3, buildable: true, hex: '#d93a3a' },
  yellow: { name: 'Yellow', setSize: 3, rent: [2, 4, 6], value: 3, buildable: true, hex: '#f2cc2e' },
  green: { name: 'Green', setSize: 3, rent: [2, 4, 7], value: 4, buildable: true, hex: '#2e9e5b' },
  darkBlue: { name: 'Navy', setSize: 2, rent: [3, 8], value: 4, buildable: true, hex: '#2b4aa8' },
  transit: { name: 'Train', setSize: 4, rent: [1, 2, 3, 4], value: 2, buildable: false, hex: '#3c3c46' },
  utility: { name: 'Utility', setSize: 2, rent: [1, 2], value: 2, buildable: false, hex: '#a3c26b' },
};

export const HOUSE_RENT = 3;
export const HOTEL_RENT = 4;

export type ActionKind =
  | 'steal_set' // Deal Break
  | 'cancel' // Say No
  | 'steal_one' // Steal
  | 'swap' // Swap
  | 'collect' // Collections
  | 'party' // Party Time
  | 'draw2' // Pickup 2
  | 'house' // House
  | 'hotel' // Big House
  | 'double_rent'; // 2x Rent

export interface ActionInfo {
  name: string;
  value: number;
  count: number;
  text: string;
}

export const ACTION_INFO: Record<ActionKind, ActionInfo> = {
  steal_set: { name: 'Deal Break', value: 5, count: 2, text: 'Take a complete set (with any buildings) from any player.' },
  cancel: { name: 'Say No', value: 4, count: 3, text: 'Cancel an action played against you. Can be played any time.' },
  steal_one: { name: 'Steal', value: 3, count: 3, text: 'Take one property from a player. Not from a complete set.' },
  swap: { name: 'Swap', value: 3, count: 3, text: 'Swap one of your properties with another player’s. Not from complete sets.' },
  collect: { name: 'Collections', value: 3, count: 3, text: 'One player of your choice pays you $5M.' },
  party: { name: 'Party Time', value: 2, count: 3, text: 'Every other player pays you $2M.' },
  draw2: { name: 'Pickup 2', value: 1, count: 10, text: 'Draw 2 extra cards.' },
  house: { name: 'House', value: 3, count: 3, text: 'Add to a complete set: +$3M rent. Not on Train or Utility.' },
  hotel: { name: 'Big House', value: 4, count: 2, text: 'Add to a complete set with a House: +$4M rent. Not on Train or Utility.' },
  double_rent: { name: '2x Rent', value: 1, count: 2, text: 'Play with a Rent card to double the rent.' },
};

export type CardDef =
  | { id: number; kind: 'money'; value: number; name: string }
  | { id: number; kind: 'property'; value: number; name: string; colour: Colour }
  | { id: number; kind: 'wild'; value: number; name: string; colours: readonly Colour[]; any: boolean }
  | { id: number; kind: 'rent'; value: number; name: string; colours: readonly Colour[]; any: boolean }
  | { id: number; kind: 'action'; value: number; name: string; action: ActionKind };

export type CardKind = CardDef['kind'];

/** Property names: streets and stops in Whitefield and Prestwich, Manchester. */
const PROPERTY_NAMES: Record<Colour, string[]> = {
  brown: ['Hilton Lane', 'Whittaker Lane'],
  lightBlue: ['Heywood Road', 'Simister Lane', 'Butterstile Lane'],
  pink: ['Ribble Drive', 'Moss Lane', 'Pinfold Lane'],
  orange: ['Thatch Leach Lane', 'Higher Lane', 'Victoria Avenue'],
  red: ['Scholes Lane', 'Rectory Lane', 'Church Lane'],
  yellow: ['Bury Old Road', 'Radcliffe New Road', 'Stanley Road'],
  green: ['Sandgate Road', 'Old Hall Lane', 'Kingswood Road'],
  darkBlue: ['Bury New Road', 'Sedgley Park Road'],
  transit: ['Prestwich', 'Heaton Park', 'Besses o’ th’ Barn', 'Whitefield'],
  utility: ['Heaton Park Reservoir', 'Whitefield Electric'],
};

function buildCatalogue(): CardDef[] {
  const cards: CardDef[] = [];
  type NoId<T> = T extends unknown ? Omit<T, 'id'> : never;
  const add = (c: NoId<CardDef>) => cards.push({ ...c, id: cards.length } as CardDef);

  // Money (20)
  const money: [number, number][] = [
    [1, 6],
    [2, 5],
    [3, 3],
    [4, 3],
    [5, 2],
    [10, 1],
  ];
  for (const [value, count] of money) {
    for (let i = 0; i < count; i++) add({ kind: 'money', value, name: `$${value}M` });
  }

  // Properties (28)
  for (const colour of COLOURS) {
    for (const name of PROPERTY_NAMES[colour]) {
      add({ kind: 'property', colour, value: COLOUR_INFO[colour].value, name });
    }
  }

  // Property wilds (11)
  const wild = (colours: Colour[], value: number, count: number) => {
    for (let i = 0; i < count; i++) {
      add({
        kind: 'wild',
        colours,
        any: false,
        value,
        name: `${colours.map((c) => COLOUR_INFO[c].name).join(' / ')} Wild`,
      });
    }
  };
  for (let i = 0; i < 2; i++) {
    add({ kind: 'wild', colours: COLOURS, any: true, value: 0, name: 'Rainbow Wild' });
  }
  wild(['darkBlue', 'green'], 4, 1);
  wild(['green', 'transit'], 4, 1);
  wild(['utility', 'transit'], 2, 1);
  wild(['lightBlue', 'transit'], 4, 1);
  wild(['lightBlue', 'brown'], 1, 1);
  wild(['pink', 'orange'], 2, 2);
  wild(['red', 'yellow'], 3, 2);

  // Rent (13)
  const rentPairs: Colour[][] = [
    ['darkBlue', 'green'],
    ['red', 'yellow'],
    ['pink', 'orange'],
    ['lightBlue', 'brown'],
    ['transit', 'utility'],
  ];
  for (const colours of rentPairs) {
    for (let i = 0; i < 2; i++) {
      add({
        kind: 'rent',
        colours,
        any: false,
        value: 1,
        name: `Rent: ${colours.map((c) => COLOUR_INFO[c].name).join(' / ')}`,
      });
    }
  }
  for (let i = 0; i < 3; i++) {
    add({ kind: 'rent', colours: COLOURS, any: true, value: 3, name: 'Rent: Any Colour' });
  }

  // Actions (34)
  for (const action of Object.keys(ACTION_INFO) as ActionKind[]) {
    const info = ACTION_INFO[action];
    for (let i = 0; i < info.count; i++) add({ kind: 'action', action, value: info.value, name: info.name });
  }

  return cards;
}

export const CARDS: readonly CardDef[] = buildCatalogue();
export const DECK_SIZE = CARDS.length;

export function card(id: number): CardDef {
  const c = CARDS[id];
  if (!c) throw new Error(`Unknown card id ${id}`);
  return c;
}

/** Bank value when used to pay a debt. Rainbow wilds are worth 0. */
export function cardValue(id: number): number {
  return card(id).value;
}

export function isPropertyLike(id: number): boolean {
  const k = card(id).kind;
  return k === 'property' || k === 'wild';
}

export function isRainbow(id: number): boolean {
  const c = card(id);
  return c.kind === 'wild' && c.any;
}

export function isAction(id: number, action?: ActionKind): boolean {
  const c = card(id);
  return c.kind === 'action' && (action === undefined || c.action === action);
}

/** Colours a property-like card may be placed in. */
export function placeableColours(id: number): readonly Colour[] {
  const c = card(id);
  if (c.kind === 'property') return [c.colour];
  if (c.kind === 'wild') return c.colours;
  return [];
}

export function cardsOf(pred: (c: CardDef) => boolean): number[] {
  return CARDS.filter(pred).map((c) => c.id);
}
