import { describe, expect, it } from 'vitest';
import { applyAction } from '../engine/apply.js';
import { bad, Cards, ok, player, scenario, setOf } from './helpers.js';

describe('winning', () => {
  it('wins immediately mid-turn on completing a third colour', () => {
    const c = new Cards();
    const lastRed = c.prop('red');
    const m = c.money(1);
    let s = scenario(c, {
      players: [
        {
          hand: [lastRed, m],
          sets: [
            { colour: 'brown', cards: c.props('brown', 2) },
            { colour: 'darkBlue', cards: c.props('darkBlue', 2) },
            { colour: 'red', cards: c.props('red', 2) },
          ],
        },
        {},
      ],
    });
    s = ok(s, 'A', { type: 'PLAY_PROPERTY', card: lastRed, colour: 'red' });
    expect(s.winner).toBe('A');
    expect(s.turn.playsUsed).toBe(1);
    bad(s, 'A', { type: 'PLAY_BANK', card: m }, /game is over/);
  });

  it('two complete sets of the same colour only count once', () => {
    const c = new Cards();
    const w = c.wild(['lightBlue', 'brown']);
    let s = scenario(c, {
      players: [
        {
          hand: [w],
          sets: [
            { colour: 'brown', cards: c.props('brown', 2) },
            { colour: 'darkBlue', cards: c.props('darkBlue', 2) },
            { colour: 'brown', cards: [c.wild('any')] },
          ],
        },
        {},
      ],
      rules: { rainbowOnlySets: true },
    });
    s = ok(s, 'A', { type: 'PLAY_PROPERTY', card: w, colour: 'brown' });
    expect(setOf(s, 'A', 'brown', 1)!.cards).toHaveLength(2);
    expect(s.winner).toBeNull();
  });

  it('wins on receiving a payment', () => {
    const c = new Cards();
    const card = c.action('collect');
    const lastGreen = c.prop('green');
    let s = scenario(c, {
      players: [
        {
          hand: [card],
          sets: [
            { colour: 'brown', cards: c.props('brown', 2) },
            { colour: 'darkBlue', cards: c.props('darkBlue', 2) },
            { colour: 'green', cards: c.props('green', 2) },
          ],
        },
        { bank: [c.money(1)], sets: [{ colour: 'green', cards: [lastGreen] }] },
      ],
    });
    s = ok(s, 'A', { type: 'PLAY_ACTION', card, target: 'B' });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false }); // total 5 <= 5: auto-pays everything
    expect(s.winner).toBe('A');
    expect(s.pending).toBeNull();
  });

  it('wins on moving a wild', () => {
    const c = new Cards();
    const w = c.wild(['green', 'transit']);
    let s = scenario(c, {
      players: [
        {
          sets: [
            { colour: 'brown', cards: c.props('brown', 2) },
            { colour: 'darkBlue', cards: c.props('darkBlue', 2) },
            { colour: 'green', cards: c.props('green', 2) },
            { colour: 'transit', cards: [w] },
          ],
        },
        {},
      ],
    });
    s = ok(s, 'A', { type: 'MOVE_WILD', card: w, colour: 'green' });
    expect(s.winner).toBe('A');
  });

  it('a non-active player can win (via a swap that completes their set)', () => {
    const c = new Cards();
    const card = c.action('swap');
    const give = c.prop('red');
    const take = c.prop('pink');
    let s = scenario(c, {
      players: [
        { hand: [card], sets: [{ colour: 'red', cards: [give] }] },
        {
          sets: [
            { colour: 'brown', cards: c.props('brown', 2) },
            { colour: 'darkBlue', cards: c.props('darkBlue', 2) },
            { colour: 'red', cards: c.props('red', 2) },
            { colour: 'pink', cards: [take] },
          ],
        },
      ],
    });
    s = ok(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', targetCard: take, giveCard: give });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    expect(s.winner).toBe('B');
  });

  it('rejects everything after the game ends', () => {
    const c = new Cards();
    const s = scenario(c, { players: [{}, {}] });
    s.winner = 'A';
    expect(applyAction(s, { type: 'END_TURN' }, 'A')).toEqual({ ok: false, error: 'The game is over' });
  });
});

describe('sets broken by steals', () => {
  function stealFromBuiltSet(rules: object) {
    const c = new Cards();
    const card = c.action('steal_one');
    const w = c.wild(['red', 'yellow']);
    const reds = c.props('red', 2);
    const house = c.action('house');
    const s = scenario(c, {
      // B's red set is complete with a House. A first moves... no: A swipes B's wild after B moves it? Use a swap via payment instead.
      players: [{ hand: [card] }, { bank: [], sets: [{ colour: 'red', cards: [...reds, w], house }] }],
      rules,
    });
    return { s, c, w, reds, house, card };
  }

  it('Hostile Takeover on a set leaves no orphan', () => {
    const { s, house } = stealFromBuiltSet({});
    const c = new Cards();
    const ht = c.action('steal_set');
    s.players[0]!.hand.push(ht);
    s.deck.splice(s.deck.indexOf(ht), 1);
    let t = ok(s, 'A', { type: 'PLAY_ACTION', card: ht, target: 'B', setId: 's1' });
    t = ok(t, 'B', { type: 'RESPOND', cancel: false });
    expect(setOf(t, 'A', 'red')!.house).toBe(house);
  });

  it.each([
    ['bank', (s: ReturnType<typeof stealFromBuiltSet>['s'], house: number) => expect(player(s, 'B').bank).toContain(house)],
    ['discard', (s: ReturnType<typeof stealFromBuiltSet>['s'], house: number) => expect(s.discard).toContain(house)],
    ['keep', (s: ReturnType<typeof stealFromBuiltSet>['s'], house: number) => expect(setOf(s, 'B', 'red')!.house).toBe(house)],
  ] as const)('orphaned House follows the "%s" house rule when a set is broken by payment', (mode, assert) => {
    const { s, reds, house } = stealFromBuiltSet({ orphanBuildings: mode });
    const c = new Cards();
    const coll = c.action('collect');
    s.players[0]!.hand.push(coll);
    s.deck.splice(s.deck.indexOf(coll), 1);
    let t = ok(s, 'A', { type: 'PLAY_ACTION', card: coll, target: 'B' });
    t = ok(t, 'B', { type: 'RESPOND', cancel: false });
    t = ok(t, 'B', { type: 'PAY', cards: [reds[0]!, reds[1]!] });
    assert(t, house);
  });

  it('"keep": a kept House adds rent again once the set is re-completed', () => {
    const { s, reds, house } = stealFromBuiltSet({ orphanBuildings: 'keep' });
    const c = new Cards();
    const coll = c.action('collect');
    s.players[0]!.hand.push(coll);
    s.deck.splice(s.deck.indexOf(coll), 1);
    let t = ok(s, 'A', { type: 'PLAY_ACTION', card: coll, target: 'B' });
    t = ok(t, 'B', { type: 'RESPOND', cancel: false });
    t = ok(t, 'B', { type: 'PAY', cards: [reds[0]!, reds[1]!] });
    expect(setOf(t, 'B', 'red')).toMatchObject({ house });
  });

  it('"keep": a building on a set that empties goes to the bank', () => {
    const c = new Cards();
    const coll = c.action('collect');
    const browns = c.props('brown', 2);
    const house = c.action('house');
    let s = scenario(c, { players: [{ hand: [coll] }, { sets: [{ colour: 'brown', cards: browns, house }] }], rules: { orphanBuildings: 'keep', buildingsPayable: false } });
    s = ok(s, 'A', { type: 'PLAY_ACTION', card: coll, target: 'B' });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false }); // total 2 <= 5: pays both browns
    expect(player(s, 'B').bank).toEqual([house]);
  });

  it('a Swipe from an incomplete set merges what is left correctly', () => {
    const c = new Cards();
    const card = c.action('steal_one');
    const [p1, p2] = c.props('pink', 2);
    const w = c.wild(['pink', 'orange']);
    let s = scenario(c, {
      players: [{ hand: [card] }, { sets: [{ colour: 'pink', cards: [p1!, p2!, w] }, { colour: 'pink', cards: [c.prop('pink')] }] }],
    });
    // The second pink set is incomplete: swipe its only card, leaving the complete set alone.
    const lone = s.players[1]!.sets[1]!.cards[0]!;
    s = ok(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', targetCard: lone });
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    expect(player(s, 'B').sets).toHaveLength(1);
    expect(setOf(s, 'A', 'pink')!.cards).toEqual([lone]);
  });
});
