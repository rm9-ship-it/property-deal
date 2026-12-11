import { describe, expect, it } from 'vitest';
import { DEFAULT_HOUSE_RULES, makeConfig } from '../config.js';
import { legalActions } from '../engine/legal.js';
import { isComplete, rentFor } from '../engine/sets.js';
import { bad, bankTotal, Cards, ok, player, scenario, setOf } from './helpers.js';

const rules = DEFAULT_HOUSE_RULES;

describe('banking', () => {
  it('banks money, action and rent cards; actions are then just money', () => {
    const c = new Cards();
    const m = c.money(5);
    const act = c.action('steal_set');
    const rent = c.rent('any');
    let s = scenario(c, { players: [{ hand: [m, act, rent] }, {}] });
    s = ok(s, 'A', { type: 'PLAY_BANK', card: m });
    s = ok(s, 'A', { type: 'PLAY_BANK', card: act });
    s = ok(s, 'A', { type: 'PLAY_BANK', card: rent });
    expect(bankTotal(s, 'A')).toBe(13);
    expect(player(s, 'A').hand).toEqual([]);
  });

  it('refuses to bank properties or cards not in hand', () => {
    const c = new Cards();
    const p = c.prop('red');
    const w = c.wild(['red', 'yellow']);
    const s = scenario(c, { players: [{ hand: [p, w] }, {}] });
    bad(s, 'A', { type: 'PLAY_BANK', card: p }, /Properties cannot/);
    bad(s, 'A', { type: 'PLAY_BANK', card: w }, /Properties cannot/);
    bad(s, 'A', { type: 'PLAY_BANK', card: c.money(1) }, /not in your hand/);
  });
});

describe('playing properties', () => {
  it('groups same-colour properties into one set until complete', () => {
    const c = new Cards();
    const [b1, b2] = c.props('brown', 2);
    let s = scenario(c, { players: [{ hand: [b1!, b2!] }, {}] });
    s = ok(s, 'A', { type: 'PLAY_PROPERTY', card: b1!, colour: 'brown' });
    s = ok(s, 'A', { type: 'PLAY_PROPERTY', card: b2!, colour: 'brown' });
    expect(player(s, 'A').sets).toHaveLength(1);
    expect(isComplete(player(s, 'A').sets[0]!, rules)).toBe(true);
  });

  it('starts a second set when holding more than a full set', () => {
    const c = new Cards();
    const [b1, b2] = c.props('brown', 2);
    const w = c.wild(['lightBlue', 'brown']);
    let s = scenario(c, { players: [{ hand: [w], sets: [{ colour: 'brown', cards: [b1!, b2!] }] }, {}] });
    s = ok(s, 'A', { type: 'PLAY_PROPERTY', card: w, colour: 'brown' });
    const browns = player(s, 'A').sets.filter((x) => x.colour === 'brown');
    expect(browns).toHaveLength(2);
    expect(browns[1]!.cards).toEqual([w]);
  });

  it('rejects wrong colours, non-properties and full target sets', () => {
    const c = new Cards();
    const [b1, b2] = c.props('brown', 2);
    const r = c.prop('red');
    const w = c.wild(['lightBlue', 'brown']);
    const m = c.money(1);
    const s = scenario(c, { players: [{ hand: [r, w, m], sets: [{ colour: 'brown', cards: [b1!, b2!] }] }, {}] });
    bad(s, 'A', { type: 'PLAY_PROPERTY', card: r, colour: 'yellow' }, /can't be used as/);
    bad(s, 'A', { type: 'PLAY_PROPERTY', card: w, colour: 'red' }, /can't be used as/);
    bad(s, 'A', { type: 'PLAY_PROPERTY', card: m, colour: 'red' }, /not a property/);
    bad(s, 'A', { type: 'PLAY_PROPERTY', card: w, colour: 'brown', setId: 's1' }, /already full/);
    bad(s, 'A', { type: 'PLAY_PROPERTY', card: w, colour: 'lightBlue', setId: 's1' }, /different colour/);
    bad(s, 'A', { type: 'PLAY_PROPERTY', card: w, colour: 'brown', setId: 'nope' }, /does not exist/);
  });

  it('plays a wild as either of its colours and a rainbow as any colour', () => {
    const c = new Cards();
    const w = c.wild(['red', 'yellow']);
    const rb = c.wild('any');
    const g = c.prop('green');
    let s = scenario(c, { players: [{ hand: [w, rb], sets: [{ colour: 'green', cards: [g] }] }, {}] });
    s = ok(s, 'A', { type: 'PLAY_PROPERTY', card: w, colour: 'yellow' });
    s = ok(s, 'A', { type: 'PLAY_PROPERTY', card: rb, colour: 'green' });
    expect(setOf(s, 'A', 'yellow')!.cards).toEqual([w]);
    expect(setOf(s, 'A', 'green')!.cards).toEqual([g, rb]);
  });

  it('merges an explicit new set back into an open set of the same colour', () => {
    const c = new Cards();
    const [g1, g2] = c.props('green', 2);
    let s = scenario(c, { players: [{ hand: [g2!], sets: [{ colour: 'green', cards: [g1!] }] }, {}] });
    s = ok(s, 'A', { type: 'PLAY_PROPERTY', card: g2!, colour: 'green', setId: 'new' });
    expect(player(s, 'A').sets).toHaveLength(1);
  });
});

describe('moving wilds', () => {
  it('uses a play by default and can complete a set', () => {
    const c = new Cards();
    const [r1, r2] = c.props('red', 2);
    const w = c.wild(['red', 'yellow']);
    let s = scenario(c, { players: [{ sets: [{ colour: 'red', cards: [r1!, r2!] }, { colour: 'yellow', cards: [w] }] }, {}] });
    s = ok(s, 'A', { type: 'MOVE_WILD', card: w, colour: 'red' });
    expect(s.turn.playsUsed).toBe(1);
    expect(setOf(s, 'A', 'red')!.cards).toEqual([r1, r2, w]);
    expect(setOf(s, 'A', 'yellow')).toBeUndefined();
  });

  it('Rainbow wilds also use a play to move', () => {
    const c = new Cards();
    const r = c.prop('red');
    const y = c.prop('yellow');
    const w = c.wild('any');
    let s = scenario(c, { players: [{ sets: [{ colour: 'red', cards: [r, w] }, { colour: 'yellow', cards: [y] }] }, {}] });
    s = ok(s, 'A', { type: 'MOVE_WILD', card: w, colour: 'yellow' });
    expect(s.turn.playsUsed).toBe(1);
  });

  it('cannot move a wild with no plays left, and it is not offered', () => {
    const c = new Cards();
    const r = c.prop('red');
    const w = c.wild(['red', 'yellow']);
    const s = scenario(c, { playsUsed: 3, players: [{ sets: [{ colour: 'red', cards: [r, w] }] }, {}] });
    bad(s, 'A', { type: 'MOVE_WILD', card: w, colour: 'yellow' }, /uses a play/);
    expect(legalActions(s, 'A').some((x) => x.type === 'MOVE_WILD')).toBe(false);
  });

  it('is free under the free-moves house rule', () => {
    const c = new Cards();
    const r = c.prop('red');
    const w = c.wild(['red', 'yellow']);
    let s = scenario(c, { playsUsed: 3, rules: { wildMoveCostsPlay: false }, players: [{ sets: [{ colour: 'red', cards: [r, w] }] }, {}] });
    expect(legalActions(s, 'A').some((x) => x.type === 'MOVE_WILD')).toBe(true);
    s = ok(s, 'A', { type: 'MOVE_WILD', card: w, colour: 'yellow' });
    expect(s.turn.playsUsed).toBe(3);
  });

  it('can break a set, and buildings follow the house rule', () => {
    const c = new Cards();
    const [r1, r2] = c.props('red', 2);
    const w = c.wild(['red', 'yellow']);
    const house = c.action('house');
    let s = scenario(c, { players: [{ sets: [{ colour: 'red', cards: [r1!, r2!, w], house }] }, {}] });
    s = ok(s, 'A', { type: 'MOVE_WILD', card: w, colour: 'yellow' });
    expect(setOf(s, 'A', 'red')!.house).toBeNull();
    expect(player(s, 'A').bank).toContain(house);
    expect(setOf(s, 'A', 'yellow')!.cards).toEqual([w]);
  });

  it('can move into a specific open set', () => {
    const c = new Cards();
    const y = c.prop('yellow');
    const w = c.wild(['red', 'yellow']);
    const r = c.prop('red');
    let s = scenario(c, { players: [{ sets: [{ colour: 'red', cards: [r, w] }, { colour: 'yellow', cards: [y] }] }, {}] });
    s = ok(s, 'A', { type: 'MOVE_WILD', card: w, colour: 'yellow', setId: 's2' });
    expect(setOf(s, 'A', 'yellow')!.cards).toEqual([y, w]);
  });

  it('rejects illegal moves', () => {
    const c = new Cards();
    const r = c.prop('red');
    const w = c.wild(['red', 'yellow']);
    const g = c.prop('green');
    const s = scenario(c, { players: [{ sets: [{ colour: 'red', cards: [r, w] }, { colour: 'green', cards: [g] }] }, { sets: [] }] });
    bad(s, 'A', { type: 'MOVE_WILD', card: r, colour: 'yellow' }, /Only wild/);
    bad(s, 'A', { type: 'MOVE_WILD', card: w, colour: 'green' }, /can't be/);
    bad(s, 'A', { type: 'MOVE_WILD', card: w, colour: 'red' }, /already that colour/);
    bad(s, 'A', { type: 'MOVE_WILD', card: w, colour: 'red', setId: 's1' }, /already in that set/);
    bad(s, 'A', { type: 'MOVE_WILD', card: w, colour: 'yellow', setId: 's2' }, /incomplete set of that colour/);
    bad(s, 'B', { type: 'MOVE_WILD', card: w, colour: 'yellow' }, /not your turn/);
    bad(s, 'A', { type: 'MOVE_WILD', card: c.wild(['pink', 'orange']), colour: 'pink' }, /not in your property area/);
  });

  it('can split a wild out into its own new set of the same colour', () => {
    const c = new Cards();
    const [r1, r2] = c.props('red', 2);
    const w = c.wild(['red', 'yellow']);
    let s = scenario(c, { players: [{ sets: [{ colour: 'red', cards: [r1!, r2!, w] }] }, {}] });
    // Moving to a new red set merges straight back: net no change, but legal.
    s = ok(s, 'A', { type: 'MOVE_WILD', card: w, colour: 'red', setId: 'new' });
    expect(player(s, 'A').sets.filter((x) => x.colour === 'red').flatMap((x) => x.cards).sort()).toEqual([r1, r2, w].sort());
  });
});

describe('rent values', () => {
  it('follows the rent table and adds buildings on complete sets', () => {
    const c = new Cards();
    const [g1, g2, g3] = c.props('green', 3);
    const set = { id: 'x', colour: 'green' as const, cards: [g1!], house: null as number | null, hotel: null as number | null };
    expect(rentFor(set, rules)).toBe(2);
    set.cards.push(g2!);
    expect(rentFor(set, rules)).toBe(4);
    set.cards.push(g3!);
    expect(rentFor(set, rules)).toBe(7);
    set.house = c.action('house');
    expect(rentFor(set, rules)).toBe(10);
    set.hotel = c.action('hotel');
    expect(rentFor(set, rules)).toBe(14);
  });

  it('treats rainbow-only sets per house rule', () => {
    const c = new Cards();
    const set = { id: 'x', colour: 'brown' as const, cards: [c.wild('any'), c.wild('any')], house: null, hotel: null };
    expect(isComplete(set, rules)).toBe(false);
    expect(rentFor(set, rules)).toBe(0);
    const lenient = makeConfig({ rainbowOnlySets: true }).houseRules;
    expect(isComplete(set, lenient)).toBe(true);
    expect(rentFor(set, lenient)).toBe(2);
  });

  it('a rainbow with a real card completes a set', () => {
    const c = new Cards();
    const set = { id: 'x', colour: 'darkBlue' as const, cards: [c.prop('darkBlue'), c.wild('any')], house: null, hotel: null };
    expect(isComplete(set, rules)).toBe(true);
    expect(rentFor(set, rules)).toBe(8);
  });
});
