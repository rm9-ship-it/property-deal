/**
 * Socket protocol shared by server and client. Clients only ever send intents;
 * the server validates them with the rules engine and sends back views.
 */
import { COLOURS, DECK_SIZE, type Colour } from './cards.js';
import { DEFAULT_HOUSE_RULES, type HouseRules } from './config.js';
import type { Action, PlayerId, PlayerView } from './types.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const MAX_NAME_LENGTH = 20;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no O/0, I/1
export const ROOM_CODE_LENGTH = 5;
export const TURN_TIMER_OPTIONS = [0, 60, 90, 120] as const;
export type TurnTimer = (typeof TURN_TIMER_OPTIONS)[number];

export interface RoomSettings {
  turnTimerSec: TurnTimer;
  houseRules: HouseRules;
}

export const DEFAULT_ROOM_SETTINGS: RoomSettings = { turnTimerSec: 0, houseRules: DEFAULT_HOUSE_RULES };

export interface SeatView {
  playerId: PlayerId;
  name: string;
  connected: boolean;
  /** A computer player. */
  bot?: boolean;
}

export interface TimerView {
  kind: 'turn' | 'response';
  /** Epoch milliseconds when it fires. */
  deadline: number;
  /** Remaining turn time while paused for responses. */
  pausedRemainingMs?: number;
}

export interface RoomView {
  code: string;
  you: PlayerId;
  hostId: PlayerId;
  seats: SeatView[];
  settings: RoomSettings;
  status: 'lobby' | 'playing' | 'finished';
  timer: TimerView | null;
  /** How many games this room has played. */
  gameNumber: number;
  /** Games won in this room so far, by player id (head-to-head score across rematches). */
  wins: Record<PlayerId, number>;
}

export interface GameUpdate {
  view: PlayerView;
  /** Legal intents for you right now (payment/discard options are representative). */
  legal: Action[];
}

export type Ack<T = object> = (res: ({ ok: true } & T) | { ok: false; error: string }) => void;

export interface JoinResult {
  code: string;
  playerId: PlayerId;
  token: string;
}

export interface ClientToServerEvents {
  'room:create': (payload: { name: string }, ack: Ack<JoinResult>) => void;
  /** Join a room. With a token: reclaim your seat (reconnect). Without: take a new seat (lobby only). */
  'room:join': (payload: { code: string; name?: string; token?: string }, ack: Ack<JoinResult>) => void;
  'room:leave': (payload: Record<string, never>, ack: Ack) => void;
  'room:settings': (payload: { turnTimerSec?: number; houseRules?: Partial<HouseRules> }, ack: Ack) => void;
  'game:start': (payload: Record<string, never>, ack: Ack) => void;
  /** Host only, in the lobby: add a computer player, or remove one (playerId). */
  'room:addBot': (payload: Record<string, never>, ack: Ack) => void;
  'room:removeBot': (payload: { playerId: string }, ack: Ack) => void;
  'game:intent': (payload: { action: Action }, ack: Ack) => void;
  'game:rematch': (payload: Record<string, never>, ack: Ack) => void;
}

export interface ServerToClientEvents {
  'room:state': (room: RoomView) => void;
  'game:update': (update: GameUpdate) => void;
  /** You were removed from the room (left, or your lobby seat expired). */
  'room:closed': (payload: { reason: string }) => void;
}

// ---------------------------------------------------------------------------
// Validation of untrusted input
// ---------------------------------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCard = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < DECK_SIZE;
const isCardList = (v: unknown): v is number[] => Array.isArray(v) && v.length <= DECK_SIZE && v.every(isCard);
const isStr = (v: unknown, max = 64): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const isColour = (v: unknown): v is Colour => typeof v === 'string' && (COLOURS as readonly string[]).includes(v);
const optStr = (v: unknown) => v === undefined || isStr(v);
const optCard = (v: unknown) => v === undefined || isCard(v);

/**
 * Turn arbitrary client input into a well-formed Action, or null.
 * Only shape is checked here; the rules engine checks legality.
 * TIMEOUT is never accepted from a client.
 */
export function parseAction(input: unknown): Action | null {
  if (!isObj(input) || typeof input.type !== 'string') return null;
  const a = input;
  switch (a.type) {
    case 'PLAY_BANK':
      return isCard(a.card) ? { type: 'PLAY_BANK', card: a.card } : null;
    case 'PLAY_PROPERTY':
      return isCard(a.card) && isColour(a.colour) && optStr(a.setId)
        ? { type: 'PLAY_PROPERTY', card: a.card, colour: a.colour, setId: a.setId as string | undefined }
        : null;
    case 'PLAY_RENT':
      return isCard(a.card) && isStr(a.setId) && optStr(a.target) && (a.surges === undefined || isCardList(a.surges))
        ? {
            type: 'PLAY_RENT',
            card: a.card,
            setId: a.setId,
            target: a.target as string | undefined,
            surges: (a.surges as number[] | undefined) ?? [],
          }
        : null;
    case 'PLAY_ACTION':
      return isCard(a.card) && optStr(a.target) && optCard(a.targetCard) && optCard(a.giveCard) && optStr(a.setId)
        ? {
            type: 'PLAY_ACTION',
            card: a.card,
            target: a.target as string | undefined,
            targetCard: a.targetCard as number | undefined,
            giveCard: a.giveCard as number | undefined,
            setId: a.setId as string | undefined,
          }
        : null;
    case 'MOVE_WILD':
      return isCard(a.card) && isColour(a.colour) && optStr(a.setId)
        ? { type: 'MOVE_WILD', card: a.card, colour: a.colour, setId: a.setId as string | undefined }
        : null;
    case 'RESPOND':
      return typeof a.cancel === 'boolean' && optStr(a.target)
        ? { type: 'RESPOND', cancel: a.cancel, target: a.target as string | undefined }
        : null;
    case 'PAY':
      return isCardList(a.cards) ? { type: 'PAY', cards: a.cards } : null;
    case 'DISCARD':
      return isCardList(a.cards) ? { type: 'DISCARD', cards: a.cards } : null;
    case 'END_TURN':
      return { type: 'END_TURN' };
    default:
      return null;
  }
}

/** Trim and validate a display name. */
export function cleanName(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const name = input.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (name.length === 0 || name.length > MAX_NAME_LENGTH) return null;
  return name;
}

export function normaliseRoomCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const code = input.trim().toUpperCase();
  if (code.length !== ROOM_CODE_LENGTH) return null;
  for (const ch of code) if (!ROOM_CODE_ALPHABET.includes(ch)) return null;
  return code;
}

/** Merge a partial settings change from the host, ignoring anything invalid. */
export function mergeSettings(
  current: RoomSettings,
  patch: { turnTimerSec?: unknown; houseRules?: unknown },
): RoomSettings {
  const next: RoomSettings = { ...current, houseRules: { ...current.houseRules } };
  if (TURN_TIMER_OPTIONS.includes(patch.turnTimerSec as TurnTimer)) next.turnTimerSec = patch.turnTimerSec as TurnTimer;
  if (isObj(patch.houseRules)) {
    const h = patch.houseRules;
    if (h.orphanBuildings === 'bank' || h.orphanBuildings === 'discard' || h.orphanBuildings === 'keep')
      next.houseRules.orphanBuildings = h.orphanBuildings;
    if (typeof h.buildingsPayable === 'boolean') next.houseRules.buildingsPayable = h.buildingsPayable;
    if (typeof h.cancelOnOwnTurnCostsPlay === 'boolean') next.houseRules.cancelOnOwnTurnCostsPlay = h.cancelOnOwnTurnCostsPlay;
    if (typeof h.rainbowOnlySets === 'boolean') next.houseRules.rainbowOnlySets = h.rainbowOnlySets;
    if (h.maxRentSurges === 0 || h.maxRentSurges === 1 || h.maxRentSurges === 2) next.houseRules.maxRentSurges = h.maxRentSurges;
    if (typeof h.wildMoveCostsPlay === 'boolean') next.houseRules.wildMoveCostsPlay = h.wildMoveCostsPlay;
    if (typeof h.bigHouseWithoutHouse === 'boolean') next.houseRules.bigHouseWithoutHouse = h.bigHouseWithoutHouse;
  }
  return next;
}
