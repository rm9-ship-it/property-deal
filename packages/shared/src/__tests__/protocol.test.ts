import { describe, expect, it } from 'vitest';
import { DEFAULT_ROOM_SETTINGS, cleanName, mergeSettings, normaliseRoomCode, parseAction } from '../protocol.js';

describe('parseAction', () => {
  it('accepts every well-formed client intent', () => {
    const good = [
      { type: 'PLAY_BANK', card: 0 },
      { type: 'PLAY_PROPERTY', card: 20, colour: 'brown' },
      { type: 'PLAY_PROPERTY', card: 20, colour: 'brown', setId: 'new' },
      { type: 'PLAY_RENT', card: 60, setId: 's1', target: 'B', surges: [104] },
      { type: 'PLAY_ACTION', card: 80, target: 'B', targetCard: 3, giveCard: 4, setId: 's2' },
      { type: 'MOVE_WILD', card: 50, colour: 'red', setId: 's3' },
      { type: 'RESPOND', cancel: true, target: 'C' },
      { type: 'PAY', cards: [1, 2] },
      { type: 'DISCARD', cards: [] },
      { type: 'END_TURN' },
    ];
    for (const g of good) expect(parseAction(g)).toMatchObject(g);
    expect(parseAction({ type: 'PLAY_RENT', card: 60, setId: 's1' })).toEqual({
      type: 'PLAY_RENT',
      card: 60,
      setId: 's1',
      target: undefined,
      surges: [],
    });
  });

  it('strips unknown fields', () => {
    expect(parseAction({ type: 'END_TURN', evil: true })).toEqual({ type: 'END_TURN' });
  });

  it('rejects malformed input and server-only actions', () => {
    const badInputs: unknown[] = [
      null,
      42,
      'END_TURN',
      [],
      { type: 'TIMEOUT' },
      { type: 'NOPE' },
      { type: 'PLAY_BANK', card: -1 },
      { type: 'PLAY_BANK', card: 106 },
      { type: 'PLAY_BANK', card: 1.5 },
      { type: 'PLAY_BANK', card: '3' },
      { type: 'PLAY_PROPERTY', card: 20, colour: 'purple' },
      { type: 'PLAY_PROPERTY', card: 20, colour: 'brown', setId: 5 },
      { type: 'PLAY_RENT', card: 60 },
      { type: 'PLAY_RENT', card: 60, setId: 's1', surges: 'x' },
      { type: 'PLAY_ACTION', card: 80, targetCard: 'x' },
      { type: 'PLAY_ACTION', card: 80, target: '' },
      { type: 'MOVE_WILD', card: 50 },
      { type: 'RESPOND', cancel: 'yes' },
      { type: 'PAY', cards: [1, 'a'] },
      { type: 'PAY' },
      { type: 'DISCARD', cards: {} },
      { type: 'PLAY_RENT', card: 60, setId: 'x'.repeat(65) },
    ];
    for (const b of badInputs) expect(parseAction(b), JSON.stringify(b)).toBeNull();
  });
});

describe('names and codes', () => {
  it('cleans display names', () => {
    expect(cleanName('  Sam   Smith ')).toBe('Sam Smith');
    expect(cleanName('a\u0000b')).toBe('ab');
    expect(cleanName('')).toBeNull();
    expect(cleanName('   ')).toBeNull();
    expect(cleanName('x'.repeat(21))).toBeNull();
    expect(cleanName(5)).toBeNull();
  });

  it('normalises room codes and rejects ambiguous characters', () => {
    expect(normaliseRoomCode(' abcde ')).toBe('ABCDE');
    expect(normaliseRoomCode('ABCD')).toBeNull();
    expect(normaliseRoomCode('ABCD0')).toBeNull();
    expect(normaliseRoomCode('ABCDO')).toBeNull();
    expect(normaliseRoomCode('ABCD1')).toBeNull();
    expect(normaliseRoomCode(null)).toBeNull();
  });
});

describe('mergeSettings', () => {
  it('applies valid changes and ignores invalid ones', () => {
    const s = mergeSettings(DEFAULT_ROOM_SETTINGS, {
      turnTimerSec: 90,
      houseRules: { orphanBuildings: 'keep', buildingsPayable: false, cancelOnOwnTurnCostsPlay: true, rainbowOnlySets: true, maxRentSurges: 1, wildMoveCostsPlay: false, bigHouseWithoutHouse: false },
    });
    expect(s).toEqual({
      turnTimerSec: 90,
      houseRules: { orphanBuildings: 'keep', buildingsPayable: false, cancelOnOwnTurnCostsPlay: true, rainbowOnlySets: true, maxRentSurges: 1, wildMoveCostsPlay: false, bigHouseWithoutHouse: false },
    });
    const same = mergeSettings(s, {
      turnTimerSec: 45,
      houseRules: { orphanBuildings: 'burn', buildingsPayable: 'no', maxRentSurges: 3, rainbowOnlySets: 1, cancelOnOwnTurnCostsPlay: null, wildMoveCostsPlay: 'yes', bigHouseWithoutHouse: 1 },
    });
    expect(same).toEqual(s);
    expect(mergeSettings(s, { houseRules: 'x' })).toEqual(s);
    expect(DEFAULT_ROOM_SETTINGS.houseRules.orphanBuildings).toBe('bank'); // not mutated
  });
});
