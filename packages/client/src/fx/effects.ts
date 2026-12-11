import type { PlayerView } from '@property-deal/shared';
import type { SoundName } from './sound';

/** cardId → owner, for every card on the table (banks, sets and buildings). */
function owners(view: PlayerView): Map<number, string> {
  const map = new Map<number, string>();
  for (const p of view.players) {
    for (const id of p.bank) map.set(id, p.id);
    for (const s of p.sets) {
      for (const id of s.cards) map.set(id, p.id);
      if (s.house !== null) map.set(s.house, p.id);
      if (s.hotel !== null) map.set(s.hotel, p.id);
    }
  }
  return map;
}

const cancels = (v: PlayerView) => v.pending?.targets.reduce((n, t) => n + t.cancels, 0) ?? 0;
const bankCards = (v: PlayerView) => v.players.reduce((n, p) => n + p.bankCount, 0);
/** Cards each player holds on the table; opponents' bank cards are only counted (they are hidden). */
const holdings = (v: PlayerView) => v.players.map((p) => p.bankCount + p.sets.reduce((m, s) => m + s.cards.length + (s.house !== null ? 1 : 0) + (s.hotel !== null ? 1 : 0), 0));
const setCards = (v: PlayerView) => v.players.reduce((n, p) => n + p.sets.reduce((m, s) => m + s.cards.length + (s.house !== null ? 1 : 0) + (s.hotel !== null ? 1 : 0), 0), 0);

/** True when this update starts your turn. */
export function yourTurnStarted(prev: PlayerView | null, next: PlayerView): boolean {
  if (next.winner || next.turn.playerId !== next.you) return false;
  return !prev || prev.turn.number !== next.turn.number;
}

/** True when this update asks you to respond to a new action. */
export function newlyTargeted(prev: PlayerView | null, next: PlayerView): boolean {
  const mine = next.pending?.targets.find((t) => t.player === next.you);
  if (!mine || mine.awaiting !== 'target' || mine.cancels > 0) return false;
  const before = prev?.pending?.targets.find((t) => t.player === next.you);
  return !before || prev?.pending?.card !== next.pending?.card || before.awaiting !== 'target';
}

/**
 * The one sound that best describes what changed between two views, or null.
 * Pure, so it is easy to test; the store plays the result.
 */
export function soundFor(prev: PlayerView | null, next: PlayerView): SoundName | null {
  if (!prev) return null;
  if (next.winner && !prev.winner) return next.winner === next.you ? 'win' : 'lose';
  if (next.winner) return null;
  if (cancels(next) > cancels(prev) && prev.pending?.card === next.pending?.card) return 'noway';
  if (newlyTargeted(prev, next)) return 'alert';

  const before = owners(prev);
  const after = owners(next);
  for (const [id, owner] of after) {
    const was = before.get(id);
    if (was !== undefined && was !== owner) return prev.pending?.effect.type === 'debt' ? 'coin' : 'steal';
  }

  // A debt was settled with cards nobody else can see (bank to bank): holdings changed hands.
  if (prev.pending?.effect.type === 'debt') {
    const a = holdings(prev);
    const b = holdings(next);
    if (a.some((n, i) => n !== b[i])) return 'coin';
  }

  if (yourTurnStarted(prev, next)) return 'turn';
  if (next.discardCount > prev.discardCount && next.turn.number === prev.turn.number) return 'action';
  if (bankCards(next) > bankCards(prev)) return 'bank';
  if (setCards(next) > setCards(prev)) return 'place';
  if (next.hand.length > prev.hand.length) return 'draw';
  return null;
}
