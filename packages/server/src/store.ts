import type { Action, GameConfig, GameState, PlayerId, RoomSettings, SeatInfo } from '@property-deal/shared';

export interface Seat {
  playerId: PlayerId;
  name: string;
  /** Secret used to reclaim this seat after a refresh or dropped connection. */
  token: string;
  connected: boolean;
  disconnectedAt: number | null;
  /** A computer player: always connected, moves chosen by the server (chooseBotAction). */
  bot?: boolean;
}

/** Everything needed to rebuild a game: seed + config + seats + action log. `state` is a cache. */
export interface GameRecord {
  seed: string;
  config: GameConfig;
  seats: SeatInfo[];
  actions: { actor: PlayerId; action: Action; at: number }[];
  state: GameState;
}

export interface TimerState {
  turnNumber: number;
  turnDeadline: number;
  /** Set while the turn timer is paused for responses. */
  pausedRemaining: number | null;
  responseDeadline: number | null;
}

export interface Room {
  code: string;
  hostId: PlayerId;
  seats: Seat[];
  settings: RoomSettings;
  status: 'lobby' | 'playing' | 'finished';
  game: GameRecord | null;
  gameNumber: number;
  /** Games won in this room, by player: the head-to-head score across rematches. */
  wins: Record<PlayerId, number>;
  timer: TimerState | null;
  createdAt: number;
  updatedAt: number;
}

/**
 * Persistence boundary. Everything in a Room is plain JSON, so a Redis or
 * database implementation only needs to serialise it (or store GameRecord
 * actions and rebuild `state` with replayGame).
 */
export interface RoomStore {
  get(code: string): Promise<Room | undefined>;
  set(room: Room): Promise<void>;
  delete(code: string): Promise<void>;
  codes(): Promise<string[]>;
}

export class InMemoryRoomStore implements RoomStore {
  private rooms = new Map<string, Room>();

  async get(code: string) {
    return this.rooms.get(code);
  }
  async set(room: Room) {
    this.rooms.set(room.code, room);
  }
  async delete(code: string) {
    this.rooms.delete(code);
  }
  async codes() {
    return [...this.rooms.keys()];
  }
}
