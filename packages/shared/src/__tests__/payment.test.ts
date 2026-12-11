import { describe, expect, it } from 'vitest';
import { suggestPayment } from '../engine/pending.js';
import { bad, bankTotal, Cards, ok, player, scenario, setOf } from './helpers.js';

/** A plays Collections ($5M) on B and B accepts. */
function collect(c: Cards, b: Parameters<typeof scenario>[1]['players'][number], rules = {}) {
  const card = c.action('collect');
  let s = scenario(c, { players: [{ hand: [card] }, b], rules });
  s = ok(s, 'A', { type: 'PLAY_ACTION', card, target: 'B' });
  return s;
}

describe('paying debts', () => {
  it('debtor chooses cards from bank and properties; properties go to the receiver’s sets', () => {
    const c = new Cards();
    const g = c.prop('green');
    const m = c.money(1);
    let s = collect(c, { bank: [m, c.money(10)], sets: [{ colour: 'green', cards: [g] }] });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    s = ok(s, 'B', { type: 'PAY', cards: [m, g] });
    expect(player(s, 'A').bank).toEqual([m]);
    expect(setOf(s, 'A', 'green')!.cards).toEqual([g]);
    expect(player(s, 'B').sets).toEqual([]);
  });

  it('rejects underpayment when more is available, and cards from hand', () => {
    const c = new Cards();
    const m1 = c.money(1);
    const handCard = c.money(10);
    let s = collect(c, { hand: [handCard], bank: [m1, c.money(5)] });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    bad(s, 'B', { type: 'PAY', cards: [m1] }, /only covers \$1M of \$5M/);
    bad(s, 'B', { type: 'PAY', cards: [handCard] }, /hand cannot/);
    bad(s, 'B', { type: 'PAY', cards: [m1, m1] }, /Duplicate/);
    bad(s, 'B', { type: 'PAY', cards: [c.money(2)] }, /bank or property area/);
    bad(s, 'A', { type: 'PAY', cards: [m1] }, /do not owe/);
    bad(s, 'B', { type: 'RESPOND', cancel: false }, /Nothing is waiting/);
  });

  it('allows overpayment and gives no change', () => {
    const c = new Cards();
    const ten = c.money(10);
    let s = collect(c, { bank: [ten, c.money(1)] });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    s = ok(s, 'B', { type: 'PAY', cards: [ten] });
    expect(bankTotal(s, 'A')).toBe(10);
    expect(bankTotal(s, 'B')).toBe(1);
  });

  it('auto-pays everything when the debtor cannot cover the debt', () => {
    const c = new Cards();
    const b = c.prop('brown');
    let s = collect(c, { bank: [c.money(2)], sets: [{ colour: 'brown', cards: [b] }] });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    expect(s.pending).toBeNull();
    expect(bankTotal(s, 'A')).toBe(2);
    expect(setOf(s, 'A', 'brown')!.cards).toEqual([b]);
    expect(s.log.at(-1)!.text).toMatch(/all they had/);
  });

  it('cancels the debt when the debtor has nothing on the table', () => {
    const c = new Cards();
    const s = collect(c, { hand: [c.money(10)] });
    expect(s.pending).toBeNull();
    expect(player(s, 'B').hand).toHaveLength(1);
  });

  it('rainbow wilds cannot be used to pay and do not count', () => {
    const c = new Cards();
    const rb = c.wild('any');
    const m = c.money(1);
    // Only a rainbow on the table: nothing to pay with.
    expect(collect(c, { sets: [{ colour: 'red', cards: [rb] }] }).pending).toBeNull();
    const c2 = new Cards();
    const rb2 = c2.wild('any');
    const m2 = c2.money(10);
    let s = collect(c2, { bank: [m2], sets: [{ colour: 'red', cards: [c2.prop('red'), rb2] }] });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    bad(s, 'B', { type: 'PAY', cards: [m2, rb2] }, /Rainbow/);
    void m;
    void rb;
  });

  it('when everything is required, the debtor must hand over everything', () => {
    // Exactly-equal totals are auto-paid; this checks manual PAY validation through the house-under-tower rule.
    const c = new Cards();
    const reds = c.props('red', 3);
    const house = c.action('house');
    const hotel = c.action('hotel');
    const ten = c.money(10);
    let s = collect(c, { bank: [ten], sets: [{ colour: 'red', cards: reds, house, hotel }] });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    bad(s, 'B', { type: 'PAY', cards: [c.money(1), house] }, /bank or property area/);
    bad(s, 'B', { type: 'PAY', cards: [house, reds[0]!] }, /Big House before its House/);
    s = ok(s, 'B', { type: 'PAY', cards: [house, hotel] });
    // Buildings go to the receiver's bank as money.
    expect(player(s, 'A').bank.sort()).toEqual([house, hotel].sort());
    expect(setOf(s, 'B', 'red')).toMatchObject({ house: null, hotel: null });
  });

  it('buildings cannot be used to pay when the house rule disables it', () => {
    const c = new Cards();
    const reds = c.props('red', 3);
    const house = c.action('house');
    let s = collect(c, { bank: [c.money(10)], sets: [{ colour: 'red', cards: reds, house }] }, { buildingsPayable: false });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    bad(s, 'B', { type: 'PAY', cards: [house] }, /bank or property area/);
  });

  it('paying with a property from a built set orphans the building to the payer’s bank', () => {
    const c = new Cards();
    const reds = c.props('red', 3);
    const house = c.action('house');
    let s = collect(c, { bank: [c.money(1)], sets: [{ colour: 'red', cards: reds, house }] });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    s = ok(s, 'B', { type: 'PAY', cards: [reds[0]!, reds[1]!] });
    expect(player(s, 'B').bank).toContain(house);
    expect(setOf(s, 'A', 'red')!.cards).toEqual([reds[0], reds[1]]);
  });

  it('a wild received as payment joins the receiver’s best set', () => {
    const c = new Cards();
    const card = c.action('collect');
    const w = c.wild(['pink', 'orange']);
    const [o1, o2] = c.props('orange', 2);
    let s = scenario(c, {
      players: [{ hand: [card], sets: [{ colour: 'orange', cards: [o1!, o2!] }] }, { bank: [c.money(3)], sets: [{ colour: 'pink', cards: [w] }] }],
    });
    s = ok(s, 'A', { type: 'PLAY_ACTION', card, target: 'B' });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    expect(setOf(s, 'A', 'orange')!.cards).toEqual([o1, o2, w]);
  });
});

describe('suggestPayment', () => {
  it('finds the smallest overpayment, preferring bank cards', () => {
    const c = new Cards();
    const [m1, m3, m4] = [c.money(1), c.money(3), c.money(4)];
    const g = c.prop('green'); // worth 4
    const s = scenario(c, { players: [{}, { bank: [m1, m3, m4], sets: [{ colour: 'green', cards: [g] }] }] });
    const b = player(s, 'B');
    expect(suggestPayment(s, b, 4).sort()).toEqual([m4]);
    expect(suggestPayment(s, b, 5).sort()).toEqual([m1, m4].sort());
    expect(suggestPayment(s, b, 6).reduce((t, x) => t + (x === m1 ? 1 : x === m3 ? 3 : 4), 0)).toBeGreaterThanOrEqual(7);
    expect(suggestPayment(s, b, 99).sort()).toEqual([m1, m3, m4, g].sort());
  });

  it('never splits a House from its Big House', () => {
    const c = new Cards();
    const reds = c.props('red', 3);
    const house = c.action('house');
    const hotel = c.action('hotel');
    const m = c.money(1);
    const s = scenario(c, { players: [{}, { bank: [m], sets: [{ colour: 'red', cards: reds, house, hotel }] }] });
    const pick = suggestPayment(s, player(s, 'B'), 3);
    expect(pick.includes(house) && !pick.includes(hotel)).toBe(false);
    // When everything but the house is not enough, everything is paid.
    const s2 = scenario(new Cards(), { players: [{}, { sets: [{ colour: 'red', cards: reds, house, hotel }] }] });
    expect(suggestPayment(s2, player(s2, 'B'), 20).sort()).toEqual([...reds, house, hotel].sort());
  });

  it('timeout auto-pays using the suggestion', () => {
    const c = new Cards();
    const five = c.money(5);
    let s = collect(c, { bank: [c.money(10), five] });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    s = ok(s, '__system__', { type: 'TIMEOUT' });
    expect(s.pending).toBeNull();
    expect(player(s, 'A').bank).toEqual([five]);
  });
});
