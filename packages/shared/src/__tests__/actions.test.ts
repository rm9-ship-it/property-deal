import { describe, expect, it } from 'vitest';
import { legalActions } from '../engine/legal.js';
import { rentFor } from '../engine/sets.js';
import { bad, bankTotal, Cards, ok, player, scenario, setOf } from './helpers.js';

describe('Pickup 2 (draw 2)', () => {
  it('draws 2 cards and uses a play', () => {
    const c = new Cards();
    const card = c.action('draw2');
    const [t1, t2] = [c.money(10), c.money(5)];
    const s = ok(scenario(c, { players: [{ hand: [card] }, {}], deckTop: [t1, t2] }), 'A', { type: 'PLAY_ACTION', card });
    expect(player(s, 'A').hand).toEqual([t1, t2]);
    expect(s.turn.playsUsed).toBe(1);
    expect(s.discard).toContain(card);
  });
});

describe('Collections', () => {
  it('makes one chosen player pay $5M', () => {
    const c = new Cards();
    const card = c.action('collect');
    let s = scenario(c, { players: [{ hand: [card] }, { bank: [c.money(5), c.money(1)] }, { bank: [c.money(5)] }] });
    bad(s, 'A', { type: 'PLAY_ACTION', card }, /Choose a player/);
    s = ok(s, 'A', { type: 'PLAY_ACTION', card, target: 'B' });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    s = ok(s, 'B', { type: 'PAY', cards: [player(s, 'B').bank[0]!] });
    expect(bankTotal(s, 'A')).toBe(5);
    expect(bankTotal(s, 'B')).toBe(1);
    expect(bankTotal(s, 'C')).toBe(5);
  });
});

describe('Party Time', () => {
  it('makes every other player pay $2M', () => {
    const c = new Cards();
    const card = c.action('party');
    let s = scenario(c, { players: [{ hand: [card] }, { bank: [c.money(2)] }, { bank: [c.money(1), c.money(1)] }, { bank: [c.money(1)] }] });
    s = ok(s, 'A', { type: 'PLAY_ACTION', card });
    expect(s.pending?.targets).toHaveLength(3);
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    s = ok(s, 'D', { type: 'RESPOND', cancel: false });
    s = ok(s, 'C', { type: 'RESPOND', cancel: false });
    expect(s.pending).toBeNull();
    expect(bankTotal(s, 'A')).toBe(5);
  });
});

describe('Steal (steal one)', () => {
  it('takes one property that is not in a complete set', () => {
    const c = new Cards();
    const card = c.action('steal_one');
    const g = c.prop('green');
    const [b1, b2] = c.props('brown', 2);
    let s = scenario(c, {
      players: [{ hand: [card] }, { sets: [{ colour: 'green', cards: [g] }, { colour: 'brown', cards: [b1!, b2!] }] }],
    });
    bad(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', targetCard: b1 }, /complete set/);
    bad(s, 'A', { type: 'PLAY_ACTION', card, target: 'B' }, /Choose a property/);
    bad(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', targetCard: c.prop('red') }, /doesn't have/);
    s = ok(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', targetCard: g });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    expect(setOf(s, 'A', 'green')!.cards).toEqual([g]);
    expect(setOf(s, 'B', 'green')).toBeUndefined();
  });

  it('can take a wild, which lands in the best colour for the thief', () => {
    const c = new Cards();
    const card = c.action('steal_one');
    const w = c.wild(['red', 'yellow']);
    const [y1, y2] = c.props('yellow', 2);
    let s = scenario(c, { players: [{ hand: [card], sets: [{ colour: 'yellow', cards: [y1!, y2!] }] }, { sets: [{ colour: 'red', cards: [w] }] }] });
    s = ok(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', targetCard: w });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    expect(setOf(s, 'A', 'yellow')!.cards).toEqual([y1, y2, w]);
  });
});

describe('Swap', () => {
  it('swaps one property each way, neither from a complete set', () => {
    const c = new Cards();
    const card = c.action('swap');
    const mine = c.prop('pink');
    const theirs = c.prop('orange');
    const db = c.props('darkBlue', 2);
    let s = scenario(c, {
      players: [
        { hand: [card], sets: [{ colour: 'pink', cards: [mine] }, { colour: 'darkBlue', cards: db }] },
        { sets: [{ colour: 'orange', cards: [theirs] }, { colour: 'utility', cards: c.props('utility', 2) }] },
      ],
    });
    bad(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', targetCard: theirs }, /give and one to take/);
    bad(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', targetCard: theirs, giveCard: db[0] }, /give a property from a complete set/);
    bad(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', targetCard: player(s, 'B').sets[1]!.cards[0], giveCard: mine }, /take a property from a complete set/);
    bad(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', targetCard: theirs, giveCard: theirs }, /You don't have/);
    bad(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', targetCard: mine, giveCard: mine }, /doesn't have/);
    s = ok(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', targetCard: theirs, giveCard: mine });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    expect(setOf(s, 'A', 'orange')!.cards).toEqual([theirs]);
    expect(setOf(s, 'B', 'pink')!.cards).toEqual([mine]);
    expect(setOf(s, 'A', 'pink')).toBeUndefined();
  });
});

describe('Deal Break (steal set)', () => {
  it('takes a complete set including its buildings', () => {
    const c = new Cards();
    const card = c.action('steal_set');
    const greens = c.props('green', 3);
    const house = c.action('house');
    const hotel = c.action('hotel');
    let s = scenario(c, {
      players: [{ hand: [card] }, { sets: [{ colour: 'green', cards: greens, house, hotel }, { colour: 'red', cards: [c.prop('red')] }] }],
    });
    bad(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', setId: 's2' }, /complete set/);
    bad(s, 'A', { type: 'PLAY_ACTION', card, target: 'B' }, /Choose a set/);
    bad(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', setId: 'nope' }, /doesn't have that set/);
    s = ok(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', setId: 's1' });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    expect(setOf(s, 'A', 'green')).toMatchObject({ cards: greens, house, hotel });
    expect(setOf(s, 'B', 'green')).toBeUndefined();
  });
});

describe('House and Big House', () => {
  it('adds a House then a Big House to a complete set (House-first house rule)', () => {
    const c = new Cards();
    const house = c.action('house');
    const hotel = c.action('hotel');
    const reds = c.props('red', 3);
    let s = scenario(c, { rules: { bigHouseWithoutHouse: false }, players: [{ hand: [house, hotel], sets: [{ colour: 'red', cards: reds }] }, {}] });
    bad(s, 'A', { type: 'PLAY_ACTION', card: hotel, setId: 's1' }, /needs a House/);
    expect(legalActions(s, 'A').some((x) => x.type === 'PLAY_ACTION' && x.card === hotel)).toBe(false);
    s = ok(s, 'A', { type: 'PLAY_ACTION', card: house, setId: 's1' });
    s = ok(s, 'A', { type: 'PLAY_ACTION', card: hotel, setId: 's1' });
    expect(setOf(s, 'A', 'red')).toMatchObject({ house, hotel });
    expect(s.turn.playsUsed).toBe(2);
  });

  it('by default a Big House can go down first, and a House can be added under it later', () => {
    const c = new Cards();
    const house = c.action('house');
    const hotel = c.action('hotel');
    const reds = c.props('red', 3);
    let s = scenario(c, { players: [{ hand: [house, hotel], sets: [{ colour: 'red', cards: reds }] }, {}] });
    expect(legalActions(s, 'A').some((x) => x.type === 'PLAY_ACTION' && x.card === hotel)).toBe(true);
    s = ok(s, 'A', { type: 'PLAY_ACTION', card: hotel, setId: 's1' });
    expect(setOf(s, 'A', 'red')).toMatchObject({ house: null, hotel });
    // Red full set rent is $6M; a Big House alone adds $4M.
    expect(rentFor(setOf(s, 'A', 'red')!, s.config.houseRules)).toBe(10);
    s = ok(s, 'A', { type: 'PLAY_ACTION', card: house, setId: 's1' });
    expect(setOf(s, 'A', 'red')).toMatchObject({ house, hotel });
    expect(rentFor(setOf(s, 'A', 'red')!, s.config.houseRules)).toBe(13);
  });

  it('a lone Big House can be paid away, and follows the broken-set rule', () => {
    // Paying a debt with it: it goes to the receiver's bank as money.
    const c = new Cards();
    const hotel = c.action('hotel');
    const collect = c.action('collect');
    const one = c.money(1);
    let s = scenario(c, { turn: 1, players: [{ bank: [one], sets: [{ colour: 'red', cards: c.props('red', 3), hotel }] }, { hand: [collect] }] });
    s = ok(s, 'B', { type: 'PLAY_ACTION', card: collect, target: 'A' });
    s = ok(s, 'A', { type: 'RESPOND', cancel: false });
    s = ok(s, 'A', { type: 'PAY', cards: [hotel, one] });
    expect(player(s, 'B').bank).toContain(hotel);
    expect(setOf(s, 'A', 'red')!.hotel).toBeNull();

    // Breaking the set (moving a wild out): the Big House goes to its owner's bank.
    const c2 = new Cards();
    const hotel2 = c2.action('hotel');
    const w = c2.wild(['red', 'yellow']);
    let s2 = scenario(c2, { players: [{ sets: [{ colour: 'red', cards: [...c2.props('red', 2), w], hotel: hotel2 }] }, {}] });
    s2 = ok(s2, 'A', { type: 'MOVE_WILD', card: w, colour: 'yellow' });
    expect(setOf(s2, 'A', 'red')!.hotel).toBeNull();
    expect(player(s2, 'A').bank).toContain(hotel2);
  });

  it('rejects incomplete sets, transit/utility, and doubles', () => {
    const c = new Cards();
    const [h1, h2] = [c.action('house'), c.action('house')];
    const t1 = c.action('hotel');
    const t2 = c.action('hotel');
    const s = scenario(c, {
      players: [
        {
          hand: [h1, h2, t1],
          sets: [
            { colour: 'red', cards: [c.prop('red')] },
            { colour: 'utility', cards: c.props('utility', 2) },
            { colour: 'brown', cards: c.props('brown', 2), house: c.action('house'), hotel: t2 },
          ],
        },
        {},
      ],
    });
    bad(s, 'A', { type: 'PLAY_ACTION', card: h1 }, /Choose one of your complete/);
    bad(s, 'A', { type: 'PLAY_ACTION', card: h1, setId: 'zz' }, /Choose one of your complete/);
    bad(s, 'A', { type: 'PLAY_ACTION', card: h1, setId: 's1' }, /complete set/);
    bad(s, 'A', { type: 'PLAY_ACTION', card: h1, setId: 's2' }, /No buildings on Utility/);
    bad(s, 'A', { type: 'PLAY_ACTION', card: h1, setId: 's3' }, /already has a House/);
    bad(s, 'A', { type: 'PLAY_ACTION', card: t1, setId: 's3' }, /already has a Big House/);
  });
});

describe('Say No outside a response', () => {
  it('cannot be played proactively but can be banked', () => {
    const c = new Cards();
    const nw = c.action('cancel');
    const s = scenario(c, { players: [{ hand: [nw] }, {}] });
    bad(s, 'A', { type: 'PLAY_ACTION', card: nw }, /only be played in response/);
    expect(bankTotal(ok(s, 'A', { type: 'PLAY_BANK', card: nw }), 'A')).toBe(4);
    bad(s, 'A', { type: 'RESPOND', cancel: true }, /nothing to respond/);
  });
});

describe('general action validation', () => {
  it('rejects non-action cards, cards not in hand and self-targeting', () => {
    const c = new Cards();
    const m = c.money(1);
    const coll = c.action('collect');
    const s = scenario(c, { players: [{ hand: [m, coll] }, {}] });
    bad(s, 'A', { type: 'PLAY_ACTION', card: m }, /not an action/);
    bad(s, 'A', { type: 'PLAY_ACTION', card: c.action('collect'), target: 'B' }, /not in your hand/);
    bad(s, 'A', { type: 'PLAY_ACTION', card: coll, target: 'A' }, /yourself/);
    bad(s, 'A', { type: 'PLAY_ACTION', card: coll, target: 'Q' }, /Unknown player/);
  });

  it('blocks other plays while a response is pending', () => {
    const c = new Cards();
    const coll = c.action('collect');
    const m = c.money(1);
    const s = ok(scenario(c, { players: [{ hand: [coll, m] }, { bank: [c.money(5)] }] }), 'A', { type: 'PLAY_ACTION', card: coll, target: 'B' });
    bad(s, 'A', { type: 'PLAY_BANK', card: m }, /Waiting/);
    bad(s, 'A', { type: 'END_TURN' }, /Waiting/);
  });
});
