import { describe, expect, it } from 'vitest';
import { ACTION_INFO, card, CARDS, COLOUR_INFO, COLOURS, DECK_SIZE, placeableColours } from '../cards.js';
import { Rng, seedFrom } from '../rng.js';

const count = (pred: (c: (typeof CARDS)[number]) => boolean) => CARDS.filter(pred).length;

describe('card catalogue', () => {
  it('has 106 cards with sequential ids', () => {
    expect(DECK_SIZE).toBe(106);
    CARDS.forEach((c, i) => expect(c.id).toBe(i));
  });

  it('has 20 money cards with the right denominations', () => {
    expect(count((c) => c.kind === 'money')).toBe(20);
    const byValue: Record<number, number> = {};
    for (const c of CARDS) if (c.kind === 'money') byValue[c.value] = (byValue[c.value] ?? 0) + 1;
    expect(byValue).toEqual({ 1: 6, 2: 5, 3: 3, 4: 3, 5: 2, 10: 1 });
  });

  it('has 28 properties matching each colour set size and value', () => {
    expect(count((c) => c.kind === 'property')).toBe(28);
    const expected: Record<string, [number, number]> = {
      brown: [2, 1],
      lightBlue: [3, 1],
      pink: [3, 2],
      orange: [3, 2],
      red: [3, 3],
      yellow: [3, 3],
      green: [3, 4],
      darkBlue: [2, 4],
      transit: [4, 2],
      utility: [2, 2],
    };
    for (const colour of COLOURS) {
      const props = CARDS.filter((c) => c.kind === 'property' && c.colour === colour);
      expect(props.length).toBe(expected[colour]![0]);
      expect(COLOUR_INFO[colour].setSize).toBe(expected[colour]![0]);
      for (const p of props) expect(p.value).toBe(expected[colour]![1]);
      expect(COLOUR_INFO[colour].rent.length).toBe(COLOUR_INFO[colour].setSize);
    }
    expect(COLOUR_INFO.green.rent).toEqual([2, 4, 7]);
    expect(COLOUR_INFO.darkBlue.rent).toEqual([3, 8]);
  });

  it('has 11 property wilds, including 2 zero-value rainbows', () => {
    const wilds = CARDS.filter((c) => c.kind === 'wild');
    expect(wilds.length).toBe(11);
    const rainbows = wilds.filter((c) => c.kind === 'wild' && c.any);
    expect(rainbows.length).toBe(2);
    for (const r of rainbows) {
      expect(r.value).toBe(0);
      expect(placeableColours(r.id)).toHaveLength(10);
    }
    const twoColour = wilds.filter((c) => c.kind === 'wild' && !c.any).map((c) => `${(c as { colours: readonly string[] }).colours.join('/')}:${c.value}`);
    expect(twoColour.sort()).toEqual(
      [
        'darkBlue/green:4',
        'green/transit:4',
        'utility/transit:2',
        'lightBlue/transit:4',
        'lightBlue/brown:1',
        'pink/orange:2',
        'pink/orange:2',
        'red/yellow:3',
        'red/yellow:3',
      ].sort(),
    );
  });

  it('has 13 rent cards: 10 two-colour worth $1M and 3 any-colour worth $3M', () => {
    expect(count((c) => c.kind === 'rent')).toBe(13);
    expect(count((c) => c.kind === 'rent' && !c.any && c.value === 1)).toBe(10);
    expect(count((c) => c.kind === 'rent' && c.any && c.value === 3)).toBe(3);
  });

  it('has 34 action cards with the right counts and values', () => {
    expect(count((c) => c.kind === 'action')).toBe(34);
    for (const [kind, info] of Object.entries(ACTION_INFO)) {
      const cards = CARDS.filter((c) => c.kind === 'action' && c.action === kind);
      expect(cards.length).toBe(info.count);
      for (const c of cards) expect(c.value).toBe(info.value);
    }
  });

  it('throws for an unknown card id', () => {
    expect(() => card(999)).toThrow();
  });

  it('only places property-like cards', () => {
    expect(placeableColours(0)).toEqual([]);
  });
});

describe('seeded rng', () => {
  it('is deterministic for a seed', () => {
    const a = new Rng(seedFrom('abc'));
    const b = new Rng(seedFrom('abc'));
    expect(a.shuffle([1, 2, 3, 4, 5, 6, 7, 8])).toEqual(b.shuffle([1, 2, 3, 4, 5, 6, 7, 8]));
  });

  it('differs between seeds and stays in range', () => {
    const a = new Rng(seedFrom('abc')).shuffle(Array.from({ length: 50 }, (_, i) => i));
    const b = new Rng(seedFrom('xyz')).shuffle(Array.from({ length: 50 }, (_, i) => i));
    expect(a).not.toEqual(b);
    const r = new Rng(seedFrom(42));
    for (let i = 0; i < 1000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
