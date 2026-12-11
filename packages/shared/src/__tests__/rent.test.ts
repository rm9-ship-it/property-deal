import { describe, expect, it } from 'vitest';
import { bad, bankTotal, Cards, ok, player, scenario } from './helpers.js';

describe('two-colour rent', () => {
  it('charges every other player for one set', () => {
    const c = new Cards();
    const rent = c.rent(['red', 'yellow']);
    const [r1, r2] = c.props('red', 2);
    let s = scenario(c, {
      players: [
        { hand: [rent], sets: [{ colour: 'red', cards: [r1!, r2!] }] },
        { bank: [c.money(5)] },
        { bank: [c.money(1), c.money(2)] },
      ],
    });
    s = ok(s, 'A', { type: 'PLAY_RENT', card: rent, setId: 's1' });
    expect(s.pending?.effect).toEqual({ type: 'debt', amount: 3, reason: 'rent' });
    expect(s.pending?.targets.map((t) => t.player)).toEqual(['B', 'C']);
    expect(s.turn.playsUsed).toBe(1);
    expect(s.discard).toContain(rent);
    // B can pay more than owed; C pays exactly everything (auto-paid as total <= owed).
    s = ok(s, 'B', { type: 'RESPOND', cancel: false });
    expect(s.pending?.targets[0]!.awaiting).toBe('pay');
    s = ok(s, 'C', { type: 'RESPOND', cancel: false });
    expect(s.pending?.targets[1]!.result).toBe('paid');
    s = ok(s, 'B', { type: 'PAY', cards: player(s, 'B').bank });
    expect(s.pending).toBeNull();
    expect(bankTotal(s, 'A')).toBe(8); // overpayment kept, no change
  });

  it('only charges for a colour on the card that you own', () => {
    const c = new Cards();
    const rent = c.rent(['red', 'yellow']);
    const g = c.prop('green');
    const s = scenario(c, { players: [{ hand: [rent], sets: [{ colour: 'green', cards: [g] }] }, {}] });
    bad(s, 'A', { type: 'PLAY_RENT', card: rent, setId: 's1' }, /can't charge for Green/);
    bad(s, 'A', { type: 'PLAY_RENT', card: rent, setId: 'zzz' }, /Choose one of your/);
  });

  it('cannot charge rent on a rainbow-only set by default', () => {
    const c = new Cards();
    const rent = c.rent(['red', 'yellow']);
    const s = scenario(c, { players: [{ hand: [rent], sets: [{ colour: 'red', cards: [c.wild('any')] }] }, { bank: [c.money(1)] }] });
    bad(s, 'A', { type: 'PLAY_RENT', card: rent, setId: 's1' }, /Rainbow/);
    const lenient = scenario(new Cards(), { players: [{ hand: [rent], sets: [{ colour: 'red', cards: [s.players[0]!.sets[0]!.cards[0]!] }] }, {}], rules: { rainbowOnlySets: true } });
    ok(lenient, 'A', { type: 'PLAY_RENT', card: rent, setId: 's1' });
  });

  it('rejects non-rent cards and cards not in hand', () => {
    const c = new Cards();
    const m = c.money(1);
    const r = c.prop('red');
    const s = scenario(c, { players: [{ hand: [m], sets: [{ colour: 'red', cards: [r] }] }, {}] });
    bad(s, 'A', { type: 'PLAY_RENT', card: m, setId: 's1' }, /not a Rent card/);
    bad(s, 'A', { type: 'PLAY_RENT', card: c.rent('any'), setId: 's1', target: 'B' }, /not in your hand/);
  });
});

describe('any-colour rent', () => {
  it('charges one chosen player for any set', () => {
    const c = new Cards();
    const rent = c.rent('any');
    const t = c.props('transit', 3);
    let s = scenario(c, { players: [{ hand: [rent], sets: [{ colour: 'transit', cards: t }] }, { bank: [c.money(3)] }, { bank: [c.money(3)] }] });
    bad(s, 'A', { type: 'PLAY_RENT', card: rent, setId: 's1' }, /Choose a player/);
    bad(s, 'A', { type: 'PLAY_RENT', card: rent, setId: 's1', target: 'A' }, /yourself/);
    s = ok(s, 'A', { type: 'PLAY_RENT', card: rent, setId: 's1', target: 'C' });
    expect(s.pending?.targets.map((x) => x.player)).toEqual(['C']);
    expect(s.pending?.effect).toMatchObject({ amount: 3 });
    s = ok(s, 'C', { type: 'RESPOND', cancel: false });
    expect(bankTotal(s, 'A')).toBe(3);
    expect(bankTotal(s, 'B')).toBe(3);
  });
});

describe('Rent Surge', () => {
  it('doubles rent and uses a play', () => {
    const c = new Cards();
    const rent = c.rent(['darkBlue', 'green']);
    const surge = c.action('double_rent');
    const db = c.props('darkBlue', 2);
    const s = ok(
      scenario(c, { players: [{ hand: [rent, surge], sets: [{ colour: 'darkBlue', cards: db }] }, { bank: [c.money(10)] }] }),
      'A',
      { type: 'PLAY_RENT', card: rent, setId: 's1', surges: [surge] },
    );
    expect(s.pending?.effect).toMatchObject({ amount: 16 });
    expect(s.turn.playsUsed).toBe(2);
    expect(s.discard).toEqual(expect.arrayContaining([rent, surge]));
  });

  it('two surges stack to x4 when you have the plays', () => {
    const c = new Cards();
    const rent = c.rent('any');
    const [s1, s2] = [c.action('double_rent'), c.action('double_rent')];
    const b = c.prop('brown');
    const base = scenario(c, { players: [{ hand: [rent, s1, s2], sets: [{ colour: 'brown', cards: [b] }] }, { bank: [c.money(4)] }] });
    const s = ok(base, 'A', { type: 'PLAY_RENT', card: rent, setId: 's1', target: 'B', surges: [s1, s2] });
    expect(s.pending?.effect).toMatchObject({ amount: 4 });
    expect(s.turn.playsUsed).toBe(3);
    // Not enough plays left
    bad({ ...base, turn: { ...base.turn, playsUsed: 1 } }, 'A', { type: 'PLAY_RENT', card: rent, setId: 's1', target: 'B', surges: [s1, s2] }, /needs 3 plays/);
  });

  it('respects the surge limit house rule and validates surge cards', () => {
    const c = new Cards();
    const rent = c.rent('any');
    const [s1, s2] = [c.action('double_rent'), c.action('double_rent')];
    const m = c.money(1);
    const b = c.prop('brown');
    const opts = { players: [{ hand: [rent, s1, s2, m], sets: [{ colour: 'brown' as const, cards: [b] }] }, {}] };
    bad(scenario(c, { ...opts, rules: { maxRentSurges: 1 } }), 'A', { type: 'PLAY_RENT', card: rent, setId: 's1', target: 'B', surges: [s1, s2] }, /At most 1/);
    const s = scenario(c, opts);
    bad(s, 'A', { type: 'PLAY_RENT', card: rent, setId: 's1', target: 'B', surges: [m] }, /Only Rent Surge/);
    bad(s, 'A', { type: 'PLAY_RENT', card: rent, setId: 's1', target: 'B', surges: [s1, s1] }, /Duplicate/);
    bad(s, 'A', { type: 'PLAY_RENT', card: rent, setId: 's1', target: 'B', surges: [c.money(2)] }, /not in your hand/);
  });

  it('cannot be played on its own', () => {
    const c = new Cards();
    const surge = c.action('double_rent');
    bad(scenario(c, { players: [{ hand: [surge] }, {}] }), 'A', { type: 'PLAY_ACTION', card: surge }, /together with a Rent/);
  });

  it('a rent with surges cancelled by No Way! is entirely cancelled', () => {
    const c = new Cards();
    const rent = c.rent('any');
    const surge = c.action('double_rent');
    const nw = c.action('cancel');
    let s = scenario(c, { players: [{ hand: [rent, surge], sets: [{ colour: 'brown', cards: [c.prop('brown')] }] }, { hand: [nw], bank: [c.money(5)] }] });
    s = ok(s, 'A', { type: 'PLAY_RENT', card: rent, setId: 's1', target: 'B', surges: [surge] });
    s = ok(s, 'B', { type: 'RESPOND', cancel: true });
    s = ok(s, 'A', { type: 'RESPOND', cancel: false });
    expect(s.pending).toBeNull();
    expect(bankTotal(s, 'B')).toBe(5);
    expect(s.turn.playsUsed).toBe(2);
  });
});
