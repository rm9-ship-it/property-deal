import type { GameState, PlayerId, PlayerState } from '../types.js';

/** Thrown inside the engine for any illegal intent; turned into { ok: false } by applyAction. */
export class RuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RuleError';
  }
}

export function fail(message: string): never {
  throw new RuleError(message);
}

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RuleError(message);
}

export function getPlayer(state: GameState, id: PlayerId): PlayerState {
  const p = state.players.find((pl) => pl.id === id);
  if (!p) fail(`Unknown player ${id}`);
  return p;
}

export function currentPlayer(state: GameState): PlayerState {
  return state.players[state.turn.player]!;
}

export function playerName(state: GameState, id: PlayerId): string {
  return state.players.find((p) => p.id === id)?.name ?? id;
}

export function addLog(state: GameState, text: string, actor?: PlayerId): void {
  const seq = (state.log[state.log.length - 1]?.seq ?? 0) + 1;
  state.log.push({ seq, turn: state.turn.number, text, actor });
}

export function removeFrom(arr: number[], id: number): boolean {
  const i = arr.indexOf(id);
  if (i < 0) return false;
  arr.splice(i, 1);
  return true;
}

export function money(n: number): string {
  return `$${n}M`;
}

export function playsLeft(state: GameState): number {
  return state.config.playsPerTurn - state.turn.playsUsed;
}

export function opponents(state: GameState, id: PlayerId): PlayerState[] {
  return state.players.filter((p) => p.id !== id);
}
