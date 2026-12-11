/**
 * Turns the server's list of legal intents into a step-by-step choice.
 * The UI never builds an Action itself: it narrows the legal list one field
 * at a time until a single action is left, so every choice offered is valid.
 */
import type { Action } from '@property-deal/shared';

export type Field = 'type' | 'colour' | 'setId' | 'target' | 'targetCard' | 'giveCard' | 'surges';
export const FIELD_ORDER: Field[] = ['type', 'colour', 'setId', 'target', 'targetCard', 'giveCard', 'surges'];

export type FieldValue = string | number | undefined;

export function fieldValue(a: Action, field: Field): FieldValue {
  const rec = a as unknown as Record<string, unknown>;
  if (field === 'type') return a.type;
  if (field === 'surges') return a.type === 'PLAY_RENT' ? (a.surges?.length ?? 0) : undefined;
  const v = rec[field];
  return typeof v === 'string' || typeof v === 'number' ? v : undefined;
}

export type Chosen = Partial<Record<Field, FieldValue>>;

export function narrow(candidates: Action[], chosen: Chosen): Action[] {
  return candidates.filter((a) => (Object.keys(chosen) as Field[]).every((f) => fieldValue(a, f) === chosen[f]));
}

export function distinctValues(candidates: Action[], field: Field): FieldValue[] {
  const seen: FieldValue[] = [];
  for (const a of candidates) {
    const v = fieldValue(a, field);
    if (!seen.includes(v)) seen.push(v);
  }
  return seen;
}

export interface Step {
  /** Still choosing: the field and its options. */
  field?: Field;
  options?: FieldValue[];
  /** Done: exactly one action left. */
  action?: Action;
  remaining: Action[];
}

export function nextStep(candidates: Action[], chosen: Chosen): Step {
  const remaining = narrow(candidates, chosen);
  for (const field of FIELD_ORDER) {
    if (field in chosen) continue;
    const options = distinctValues(remaining, field);
    if (options.length > 1) return { field, options, remaining };
  }
  return { action: remaining[0], remaining };
}

/** Legal actions that play a given hand card (bank, property, rent, action). */
export function actionsForHandCard(legal: Action[], card: number): Action[] {
  return legal.filter(
    (a) => (a.type === 'PLAY_BANK' || a.type === 'PLAY_PROPERTY' || a.type === 'PLAY_RENT' || a.type === 'PLAY_ACTION') && a.card === card,
  );
}

/** Legal MOVE_WILD actions for a wild on the table. */
export function movesForWild(legal: Action[], card: number): Action[] {
  return legal.filter((a) => a.type === 'MOVE_WILD' && a.card === card);
}

/** Group a card's actions by type, effect first and banking last (the default for a double-tap is the first). */
export function groupByType(actions: Action[]): { type: Action['type']; actions: Action[] }[] {
  const order: Action['type'][] = ['PLAY_PROPERTY', 'PLAY_RENT', 'PLAY_ACTION', 'PLAY_BANK'];
  return order
    .map((type) => ({ type, actions: actions.filter((a) => a.type === type) }))
    .filter((g) => g.actions.length > 0);
}

export function sameAction(a: Action, b: Action): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
