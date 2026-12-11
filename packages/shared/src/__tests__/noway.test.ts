import { describe, expect, it } from 'vitest';
import { bad, bankTotal, Cards, ok, player, scenario, setOf } from './helpers.js';

describe('Say No chains', () => {
  function setup(aNoWays: number, bNoWays: number, rules = {}) {
    const c = new Cards();
    const card = c.action('steal_one');
    const g = c.prop('green');
    const aHand = [card, ...Array.from({ length: aNoWays }, () => c.action('cancel'))];
    const bHand = Array.from({ length: bNoWays }, () => c.action('cancel'));
    let s = scenario(c, { players: [{ hand: aHand }, { hand: bHand, sets: [{ colour: 'green', cards: [g] }] }], rules });
    s = ok(s, 'A', { type: 'PLAY_ACTION', card, target: 'B', targetCard: g });
    return { s, g };
  }

  it('target cancels, actor accepts: action is cancelled', () => {
    let { s, g } = setup(0, 1);
    s = ok(s, 'B', { type: 'RESPOND', cancel: true });
    expect(s.pending?.targets[0]).toMatchObject({ cancels: 1, awaiting: 'actor' });
    bad(s, 'B', { type: 'RESPOND', cancel: false }, /Nothing is waiting/);
    bad(s, 'A', { type: 'RESPOND', cancel: true }, /no Say No/);
    s = ok(s, 'A', { type: 'RESPOND', cancel: false });
    expect(s.pending).toBeNull();
    expect(setOf(s, 'B', 'green')!.cards).toEqual([g]);
    expect(player(s, 'B').hand).toHaveLength(0);
    expect(s.log.at(-1)!.text).toMatch(/blocked/);
  });

  it('Say No vs Say No: actor counters, target accepts: action goes through', () => {
    let { s, g } = setup(1, 1);
    s = ok(s, 'B', { type: 'RESPOND', cancel: true });
    s = ok(s, 'A', { type: 'RESPOND', cancel: true });
    expect(s.pending?.targets[0]).toMatchObject({ cancels: 2, awaiting: 'target' });
    bad(s, 'B', { type: 'RESPOND', cancel: true }, /no Say No/);
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    expect(setOf(s, 'A', 'green')!.cards).toEqual([g]);
  });

  it('Say No vs Say No vs Say No: three cancels means the action is cancelled', () => {
    let { s, g } = setup(1, 2);
    s = ok(s, 'B', { type: 'RESPOND', cancel: true });
    s = ok(s, 'A', { type: 'RESPOND', cancel: true });
    s = ok(s, 'B', { type: 'RESPOND', cancel: true });
    expect(s.pending?.targets[0]).toMatchObject({ cancels: 3, awaiting: 'actor' });
    s = ok(s, 'A', { type: 'RESPOND', cancel: false });
    expect(setOf(s, 'B', 'green')!.cards).toEqual([g]);
    expect(s.discard.filter((x) => s.players.every((p) => !p.hand.includes(x)))).toHaveLength(4);
  });

  it('the deck holds 3 Say No cards, so a chain is at most 3 deep; the actor can hold two', () => {
    let { s, g } = setup(2, 1);
    s = ok(s, 'B', { type: 'RESPOND', cancel: true });
    s = ok(s, 'A', { type: 'RESPOND', cancel: true });
    expect(player(s, 'A').hand).toHaveLength(1); // one Say No still in hand, unused
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    expect(setOf(s, 'A', 'green')!.cards).toEqual([g]);
  });

  it('playing Say No out of turn does not use a play by default', () => {
    let { s } = setup(1, 1);
    s = ok(s, 'B', { type: 'RESPOND', cancel: true });
    s = ok(s, 'A', { type: 'RESPOND', cancel: true });
    expect(s.turn.playsUsed).toBe(1);
  });

  it('house rule: the actor’s counter-Say No costs a play', () => {
    let { s } = setup(1, 1, { cancelOnOwnTurnCostsPlay: true });
    s = ok(s, 'B', { type: 'RESPOND', cancel: true });
    s = ok(s, 'A', { type: 'RESPOND', cancel: true });
    expect(s.turn.playsUsed).toBe(2);
    const { s: full } = setup(1, 1, { cancelOnOwnTurnCostsPlay: true });
    const blocked = ok({ ...full, turn: { ...full.turn, playsUsed: 3 } }, 'B', { type: 'RESPOND', cancel: true });
    bad(blocked, 'A', { type: 'RESPOND', cancel: true }, /No plays left/);
  });

  it('Say No against a debt cancels the debt', () => {
    const c = new Cards();
    const card = c.action('collect');
    const nw = c.action('cancel');
    let s = scenario(c, { players: [{ hand: [card] }, { hand: [nw], bank: [c.money(5)] }] });
    s = ok(s, 'A', { type: 'PLAY_ACTION', card, target: 'B' });
    s = ok(s, 'B', { type: 'RESPOND', cancel: true });
    s = ok(s, 'A', { type: 'RESPOND', cancel: false });
    expect(bankTotal(s, 'B')).toBe(5);
    expect(s.pending).toBeNull();
  });

  it('timeout accepts at every stage of the chain', () => {
    let { s, g } = setup(1, 1);
    s = ok(s, 'B', { type: 'RESPOND', cancel: true });
    s = ok(s, '__system__', { type: 'TIMEOUT' }); // actor auto-accepts the block
    expect(s.pending).toBeNull();
    expect(setOf(s, 'B', 'green')!.cards).toEqual([g]);
    const r = setup(0, 0);
    const t = ok(r.s, '__system__', { type: 'TIMEOUT' }); // target auto-accepts
    expect(setOf(t, 'A', 'green')!.cards).toEqual([r.g]);
  });
});

describe('multi-target debts (Party Time / two-colour rent)', () => {
  function party() {
    const c = new Cards();
    const card = c.action('party');
    const aNoWay = c.action('cancel');
    const [nwC, nwD] = [c.action('cancel'), c.action('cancel')];
    const s = scenario(c, {
      players: [
        { hand: [card, aNoWay] },
        { bank: [c.money(5)] }, // B pays (with change kept by A)
        { hand: [nwC], bank: [c.money(2)] }, // C cancels, A counters, C pays
        { hand: [nwD], bank: [c.money(1)] }, // D cancels, A accepts
        {}, // E has nothing
      ],
    });
    return ok(s, 'A', { type: 'PLAY_ACTION', card });
  }

  it('collects each player’s response independently and in any order', () => {
    let s = party();
    const t = (id: string) => s.pending!.targets.find((x) => x.player === id)!;
    expect(t('E')).toMatchObject({ awaiting: 'done', result: 'nothing' });
    s = ok(s, 'D', { type: 'RESPOND', cancel: true });
    s = ok(s, 'C', { type: 'RESPOND', cancel: true });
    // Two chains are waiting on A, so A must say which one.
    bad(s, 'A', { type: 'RESPOND', cancel: false }, /Choose which/);
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    expect(t('B').awaiting).toBe('pay');
    s = ok(s, 'A', { type: 'RESPOND', cancel: true, target: 'C' });
    s = ok(s, 'A', { type: 'RESPOND', cancel: false, target: 'D' });
    expect(t('D')).toMatchObject({ awaiting: 'done', result: 'cancelled' });
    s = ok(s, 'C', { type: 'RESPOND', cancel: false }); // C has exactly $2M: auto-paid
    expect(t('C').result).toBe('paid');
    expect(s.pending).not.toBeNull();
    s = ok(s, 'B', { type: 'PAY', cards: player(s, 'B').bank });
    expect(s.pending).toBeNull();
    expect(bankTotal(s, 'A')).toBe(7);
    expect(bankTotal(s, 'D')).toBe(1);
  });

  it('is immediately resolved when nobody can pay', () => {
    const c = new Cards();
    const card = c.action('party');
    const s = ok(scenario(c, { players: [{ hand: [card] }, {}, {}] }), 'A', { type: 'PLAY_ACTION', card });
    expect(s.pending).toBeNull();
  });

  it('timeout resolves every outstanding response', () => {
    let s = party();
    s = ok(s, 'C', { type: 'RESPOND', cancel: true });
    s = ok(s, '__system__', { type: 'TIMEOUT' });
    expect(s.pending).toBeNull();
    // B paid $2M+ via suggestion (only has a $5M), C's block stood, D paid $1M (all).
    expect(bankTotal(s, 'A')).toBe(6);
    expect(bankTotal(s, 'C')).toBe(2);
  });
});
