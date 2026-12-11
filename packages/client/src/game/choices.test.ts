import { describe, expect, it } from 'vitest';
import type { Action } from '@property-deal/shared';
import { actionsForHandCard, groupByType, movesForWild, nextStep } from './choices';

const legal: Action[] = [
  { type: 'END_TURN' },
  { type: 'PLAY_BANK', card: 70 },
  { type: 'PLAY_RENT', card: 70, setId: 's1', target: 'B', surges: [] },
  { type: 'PLAY_RENT', card: 70, setId: 's1', target: 'B', surges: [104] },
  { type: 'PLAY_RENT', card: 70, setId: 's1', target: 'C', surges: [] },
  { type: 'PLAY_RENT', card: 70, setId: 's1', target: 'C', surges: [104] },
  { type: 'PLAY_RENT', card: 70, setId: 's2', target: 'B', surges: [] },
  { type: 'PLAY_PROPERTY', card: 40, colour: 'red' },
  { type: 'PLAY_PROPERTY', card: 40, colour: 'yellow' },
  { type: 'PLAY_BANK', card: 1 },
  { type: 'MOVE_WILD', card: 41, colour: 'red' },
  { type: 'MOVE_WILD', card: 41, colour: 'red', setId: 's3' },
];

describe('choice narrowing', () => {
  it('picks a hand card’s actions and groups them effect-first', () => {
    const rent = actionsForHandCard(legal, 70);
    expect(rent).toHaveLength(6);
    expect(groupByType(rent).map((g) => g.type)).toEqual(['PLAY_RENT', 'PLAY_BANK']);
  });

  it('asks only for fields that actually differ, in order', () => {
    const rent = actionsForHandCard(legal, 70).filter((a) => a.type === 'PLAY_RENT');
    let step = nextStep(rent, {});
    expect(step.field).toBe('setId');
    expect(step.options).toEqual(['s1', 's2']);
    // s2 has only one option: done immediately.
    expect(nextStep(rent, { setId: 's2' }).action).toEqual({ type: 'PLAY_RENT', card: 70, setId: 's2', target: 'B', surges: [] });
    step = nextStep(rent, { setId: 's1' });
    expect(step.field).toBe('target');
    step = nextStep(rent, { setId: 's1', target: 'C' });
    expect(step.field).toBe('surges');
    expect(step.options).toEqual([0, 1]);
    expect(nextStep(rent, { setId: 's1', target: 'C', surges: 1 }).action).toMatchObject({ target: 'C', surges: [104] });
  });

  it('asks which colour for a wild property', () => {
    const step = nextStep(actionsForHandCard(legal, 40), {});
    expect(step).toMatchObject({ field: 'colour', options: ['red', 'yellow'] });
  });

  it('distinguishes "new set" from a specific set for wild moves', () => {
    const moves = movesForWild(legal, 41);
    expect(nextStep(moves, {})).toMatchObject({ field: 'setId', options: [undefined, 's3'] });
  });

  it('single-option cards resolve straight away', () => {
    expect(nextStep(actionsForHandCard(legal, 1), {}).action).toEqual({ type: 'PLAY_BANK', card: 1 });
  });
});
