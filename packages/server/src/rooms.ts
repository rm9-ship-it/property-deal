import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  applyAction,
  BOT_NAMES,
  chooseBotAction,
  cleanName,
  createGame,
  DEFAULT_ROOM_SETTINGS,
  getPlayerView,
  legalActions,
  makeConfig,
  MAX_PLAYERS,
  mergeSettings,
  MIN_PLAYERS,
  normaliseRoomCode,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  SYSTEM,
  type Action,
  type GameState,
  type GameUpdate,
  type HouseRules,
  type PlayerId,
  type RoomView,
} from '@property-deal/shared';
import type { GameRecord, Room, RoomStore, Seat } from './store.js';

/** A request that can't be honoured; the message is shown to the player. */
export class RoomError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RoomError';
  }
}

const fail = (message: string): never => {
  throw new RoomError(message);
};

export interface RoomManagerOptions {
  /** Milliseconds per timer "second". Tests shrink this. */
  timerUnitMs?: number;
  /** How long a disconnected player keeps a lobby seat. */
  lobbySeatGraceMs?: number;
  /** Rooms with nobody connected are deleted after this long. */
  idleRoomMs?: number;
  /** Turn time left after a response pause is never less than this many timer units. */
  minResumeUnits?: number;
  now?: () => number;
  /** Pause before each computer-player move, so people can follow it. Tests shrink this. */
  botDelayMs?: number;
  /** Called after every change so the transport layer can push views. */
  onChange?: (room: Room) => void;
  /** Called when a player loses their seat (left, or lobby seat expired). */
  onRemoved?: (code: string, playerId: PlayerId, reason: string) => void;
}

export function replayGame(record: Pick<GameRecord, 'seed' | 'config' | 'seats' | 'actions'>): GameState {
  let state = createGame(record.seed, record.seats, record.config);
  for (const { actor, action } of record.actions) {
    const r = applyAction(state, action, actor);
    if (!r.ok) throw new Error(`Replay failed on ${action.type} by ${actor}: ${r.error}`);
    state = r.state;
  }
  return state;
}

export class RoomManager {
  private locks = new Map<string, Promise<unknown>>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private seatExpiry = new Map<string, ReturnType<typeof setTimeout>>();
  private botTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly botDelay: number;
  private readonly unit: number;
  private readonly lobbyGrace: number;
  private readonly idleMs: number;
  private readonly minResume: number;
  private readonly now: () => number;

  constructor(
    private store: RoomStore,
    private opts: RoomManagerOptions = {},
  ) {
    this.unit = opts.timerUnitMs ?? 1000;
    this.botDelay = opts.botDelayMs ?? 900;
    this.lobbyGrace = opts.lobbySeatGraceMs ?? 60_000;
    this.idleMs = opts.idleRoomMs ?? 30 * 60_000;
    this.minResume = opts.minResumeUnits ?? 10;
    this.now = opts.now ?? Date.now;
  }

  // -------------------------------------------------------------------------
  // Locking: every change to a room runs one at a time.
  // -------------------------------------------------------------------------

  private async withRoom<T>(code: string, fn: (room: Room) => T | Promise<T>): Promise<T> {
    const prev = this.locks.get(code) ?? Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>((r) => (release = r));
    const chained = prev.then(() => mine);
    this.locks.set(code, chained);
    await prev;
    try {
      const room = await this.store.get(code);
      if (!room) fail('Room not found. Check the code.');
      const result = await fn(room!);
      if (await this.store.get(code)) {
        room!.updatedAt = this.now();
        await this.store.set(room!);
        this.opts.onChange?.(room!);
      }
      return result;
    } finally {
      release();
      if (this.locks.get(code) === chained) this.locks.delete(code);
    }
  }

  async getRoom(code: string): Promise<Room | undefined> {
    return this.store.get(code);
  }

  // -------------------------------------------------------------------------
  // Lobby
  // -------------------------------------------------------------------------

  private async newCode(): Promise<string> {
    const existing = new Set(await this.store.codes());
    for (let attempt = 0; attempt < 1000; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
      if (!existing.has(code)) return code;
    }
    return fail('Could not allocate a room code');
  }

  private newSeat(name: string): Seat {
    return { playerId: randomUUID(), name, token: randomBytes(24).toString('base64url'), connected: false, disconnectedAt: null };
  }

  async createRoom(rawName: unknown): Promise<{ code: string; seat: Seat }> {
    const name = cleanName(rawName) ?? fail('Enter a name (1–20 characters)');
    const code = await this.newCode();
    const seat = this.newSeat(name);
    const now = this.now();
    const room: Room = {
      code,
      hostId: seat.playerId,
      seats: [seat],
      settings: structuredClone(DEFAULT_ROOM_SETTINGS),
      status: 'lobby',
      game: null,
      gameNumber: 0,
      wins: {},
      timer: null,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.set(room);
    return { code, seat };
  }

  /** Reclaim a seat with its token, or take a new seat in the lobby with a name. */
  async joinRoom(rawCode: unknown, rawName: unknown, token: unknown): Promise<{ code: string; seat: Seat }> {
    const code = normaliseRoomCode(rawCode) ?? fail('Room codes are 5 letters/numbers');
    return this.withRoom(code, (room) => {
      if (typeof token === 'string' && token) {
        const existing = room.seats.find((s) => s.token === token);
        if (existing) return { code, seat: existing };
      }
      if (room.status !== 'lobby') fail('That game has already started');
      if (room.seats.length >= MAX_PLAYERS) fail('That room is full');
      const name = cleanName(rawName) ?? fail('Enter a name (1–20 characters)');
      if (room.seats.some((s) => s.name.toLowerCase() === name.toLowerCase())) fail('Someone in the room already has that name');
      const seat = this.newSeat(name);
      room.seats.push(seat);
      return { code, seat };
    });
  }

  /** Transport tells us when a player's first socket connects / last socket disconnects. */
  async setConnected(code: string, playerId: PlayerId, connected: boolean): Promise<void> {
    await this.withRoom(code, (room) => {
      const seat = room.seats.find((s) => s.playerId === playerId);
      if (!seat) return;
      seat.connected = connected;
      seat.disconnectedAt = connected ? null : this.now();
      const key = `${code}:${playerId}`;
      clearTimeout(this.seatExpiry.get(key));
      this.seatExpiry.delete(key);
      if (!connected && room.status === 'lobby') {
        this.seatExpiry.set(
          key,
          setTimeout(() => {
            this.seatExpiry.delete(key);
            void this.expireLobbySeat(code, playerId).catch(() => undefined);
          }, this.lobbyGrace),
        );
      }
    });
  }

  private async expireLobbySeat(code: string, playerId: PlayerId): Promise<void> {
    await this.withRoom(code, async (room) => {
      const seat = room.seats.find((s) => s.playerId === playerId);
      if (!seat || seat.connected || room.status !== 'lobby') return;
      await this.removeSeat(room, playerId, 'You were away too long and lost your seat');
    });
  }

  private async removeSeat(room: Room, playerId: PlayerId, reason: string): Promise<void> {
    room.seats = room.seats.filter((s) => s.playerId !== playerId);
    this.opts.onRemoved?.(room.code, playerId, reason);
    // A room with only computer players left is closed.
    if (!room.seats.some((s) => !s.bot)) {
      await this.deleteRoom(room.code);
      return;
    }
    if (room.hostId === playerId) room.hostId = (room.seats.find((s) => s.connected && !s.bot) ?? room.seats.find((s) => !s.bot)!).playerId;
  }

  async leave(code: string, playerId: PlayerId): Promise<void> {
    await this.withRoom(code, async (room) => {
      this.requireSeat(room, playerId);
      if (room.status === 'playing') fail("You can't leave a game in progress");
      await this.removeSeat(room, playerId, 'You left the room');
    });
  }

  /** Host only, in the lobby: add a computer player with a free name. */
  async addBot(code: string, playerId: PlayerId): Promise<void> {
    await this.withRoom(code, (room) => {
      this.requireHost(room, playerId);
      if (room.status !== 'lobby') fail('Computer players can only be added in the lobby');
      if (room.seats.length >= MAX_PLAYERS) fail('That room is full');
      const taken = new Set(room.seats.map((s) => s.name.toLowerCase()));
      const name = BOT_NAMES.find((n) => !taken.has(n.toLowerCase())) ?? fail('No more computer players available');
      room.seats.push({ ...this.newSeat(name), connected: true, bot: true });
    });
  }

  /** Host only, in the lobby: remove a computer player. */
  async removeBot(code: string, playerId: PlayerId, botId: unknown): Promise<void> {
    await this.withRoom(code, async (room) => {
      this.requireHost(room, playerId);
      if (room.status !== 'lobby') fail('Computer players can only be removed in the lobby');
      const seat = room.seats.find((s) => s.playerId === botId && s.bot) ?? fail('That is not a computer player');
      await this.removeSeat(room, seat.playerId, 'Removed');
    });
  }

  async updateSettings(code: string, playerId: PlayerId, patch: { turnTimerSec?: unknown; houseRules?: unknown }): Promise<void> {
    await this.withRoom(code, (room) => {
      this.requireHost(room, playerId);
      if (room.status === 'playing') fail('Settings can only be changed between games');
      room.settings = mergeSettings(room.settings, patch);
    });
  }

  // -------------------------------------------------------------------------
  // Game
  // -------------------------------------------------------------------------

  async startGame(code: string, playerId: PlayerId, seed?: string): Promise<void> {
    await this.withRoom(code, (room) => {
      this.requireHost(room, playerId);
      if (room.status === 'playing') fail('The game has already started');
      if (room.seats.length < MIN_PLAYERS) fail(`At least ${MIN_PLAYERS} players are needed`);
      // Random seating order, so the host doesn't always go first.
      const order = [...room.seats];
      for (let i = order.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [order[i], order[j]] = [order[j]!, order[i]!];
      }
      const seats = order.map((s) => ({ id: s.playerId, name: s.name }));
      const gameSeed = seed ?? randomBytes(12).toString('base64url');
      const config = makeConfig(room.settings.houseRules as Partial<HouseRules>);
      room.game = { seed: gameSeed, config, seats, actions: [], state: createGame(gameSeed, seats, config) };
      room.status = 'playing';
      room.gameNumber++;
      room.timer = null;
      for (const s of room.seats) this.clearSeatExpiry(code, s.playerId);
      this.syncTimer(room);
      this.syncBots(room);
    });
  }

  async intent(code: string, playerId: PlayerId, action: Action): Promise<void> {
    await this.withRoom(code, (room) => {
      this.requireSeat(room, playerId);
      if (room.status !== 'playing' || !room.game) fail('The game is not in progress');
      this.apply(room, playerId, action);
    });
  }

  private apply(room: Room, actor: PlayerId, action: Action): void {
    const game = room.game!;
    const r = applyAction(game.state, action, actor);
    if (!r.ok) fail(r.error);
    game.state = r.ok ? r.state : game.state;
    game.actions.push({ actor, action, at: this.now() });
    if (game.state.winner && room.status !== 'finished') {
      room.wins = { ...room.wins, [game.state.winner]: (room.wins?.[game.state.winner] ?? 0) + 1 };
      room.status = 'finished';
    }
    this.syncTimer(room);
    this.syncBots(room);
  }

  // -------------------------------------------------------------------------
  // Computer players
  // -------------------------------------------------------------------------

  /** After every change: if a computer player has something to do, schedule its move. */
  private syncBots(room: Room): void {
    const code = room.code;
    clearTimeout(this.botTimers.get(code));
    this.botTimers.delete(code);
    const game = room.game;
    if (!game || room.status !== 'playing') return;
    const state = game.state;
    if (!room.seats.some((s) => s.bot && legalActions(state, s.playerId).length > 0)) return;
    const version = state.version;
    this.botTimers.set(
      code,
      setTimeout(() => void this.fireBot(code, version).catch(() => undefined), this.botDelay),
    );
  }

  private async fireBot(code: string, version: number): Promise<void> {
    await this.withRoom(code, (room) => {
      this.botTimers.delete(code);
      const game = room.game;
      if (room.status !== 'playing' || !game || game.state.version !== version) return;
      for (const seat of room.seats) {
        if (!seat.bot) continue;
        const state = game.state;
        const legal = legalActions(state, seat.playerId);
        // The bot decides from its own view only: no other hands, no hidden bank amounts.
        const choice = chooseBotAction(getPlayerView(state, seat.playerId), legal);
        if (!choice) continue;
        try {
          this.apply(room, seat.playerId, choice);
        } catch {
          // Should never happen; fall back to a move the engine listed, so the game can't stall.
          const fallback = legal.find((a) => a.type === 'END_TURN' || a.type === 'PAY' || (a.type === 'RESPOND' && !a.cancel)) ?? legal[0];
          if (fallback) this.apply(room, seat.playerId, fallback);
        }
        return;
      }
    });
  }

  /** Back to the lobby with the same players, ready for the host to start again. */
  async rematch(code: string, playerId: PlayerId): Promise<void> {
    await this.withRoom(code, (room) => {
      this.requireSeat(room, playerId);
      if (room.status !== 'finished') fail('The game is not over yet');
      room.status = 'lobby';
      room.timer = null;
      // Players who are gone get the usual lobby grace period.
      for (const s of room.seats) if (!s.connected) void this.setConnectedLater(room.code, s.playerId);
    });
  }

  private async setConnectedLater(code: string, playerId: PlayerId) {
    // Runs after the current lock releases.
    await Promise.resolve();
    await this.setConnected(code, playerId, false).catch(() => undefined);
  }

  // -------------------------------------------------------------------------
  // Turn / response timers
  // -------------------------------------------------------------------------

  private syncTimer(room: Room): void {
    const code = room.code;
    clearTimeout(this.timers.get(code));
    this.timers.delete(code);
    const game = room.game;
    if (!game || room.status !== 'playing' || room.settings.turnTimerSec === 0) {
      room.timer = null;
      return;
    }
    const now = this.now();
    const span = room.settings.turnTimerSec * this.unit;
    const s = game.state;
    let t = room.timer;
    if (!t || t.turnNumber !== s.turn.number) {
      t = { turnNumber: s.turn.number, turnDeadline: now + span, pausedRemaining: null, responseDeadline: null };
    }
    if (s.pending) {
      if (t.pausedRemaining === null) t.pausedRemaining = Math.max(0, t.turnDeadline - now);
      t.responseDeadline = now + span; // every response restarts the response clock
    } else {
      if (t.pausedRemaining !== null) {
        t.turnDeadline = now + Math.max(t.pausedRemaining, this.minResume * this.unit);
        t.pausedRemaining = null;
      }
      t.responseDeadline = null;
    }
    room.timer = t;
    const fireAt = t.responseDeadline ?? t.turnDeadline;
    const version = s.version;
    this.timers.set(
      code,
      setTimeout(() => void this.fireTimer(code, version).catch(() => undefined), Math.max(0, fireAt - now)),
    );
  }

  private async fireTimer(code: string, version: number): Promise<void> {
    await this.withRoom(code, (room) => {
      if (room.status !== 'playing' || !room.game || room.game.state.version !== version) return;
      this.apply(room, SYSTEM, { type: 'TIMEOUT' });
    });
  }

  // -------------------------------------------------------------------------
  // Housekeeping
  // -------------------------------------------------------------------------

  private clearSeatExpiry(code: string, playerId: PlayerId) {
    const key = `${code}:${playerId}`;
    clearTimeout(this.seatExpiry.get(key));
    this.seatExpiry.delete(key);
  }

  async deleteRoom(code: string): Promise<void> {
    clearTimeout(this.timers.get(code));
    this.timers.delete(code);
    clearTimeout(this.botTimers.get(code));
    this.botTimers.delete(code);
    for (const [key, t] of this.seatExpiry) {
      if (key.startsWith(`${code}:`)) {
        clearTimeout(t);
        this.seatExpiry.delete(key);
      }
    }
    await this.store.delete(code);
  }

  /** Delete rooms where nobody has been connected for a while. Returns deleted codes. */
  async sweepIdleRooms(): Promise<string[]> {
    const deleted: string[] = [];
    const now = this.now();
    for (const code of await this.store.codes()) {
      const room = await this.store.get(code);
      if (!room) continue;
      const anyoneHere = room.seats.some((s) => s.connected && !s.bot);
      if (!anyoneHere && now - room.updatedAt > this.idleMs) {
        await this.deleteRoom(code);
        deleted.push(code);
      }
    }
    return deleted;
  }

  /** Stop all timers (server shutdown / tests). */
  dispose(): void {
    for (const t of this.timers.values()) clearTimeout(t);
    for (const t of this.seatExpiry.values()) clearTimeout(t);
    for (const t of this.botTimers.values()) clearTimeout(t);
    this.botTimers.clear();
    this.timers.clear();
    this.seatExpiry.clear();
  }

  private requireSeat(room: Room, playerId: PlayerId): Seat {
    return room.seats.find((s) => s.playerId === playerId) ?? fail('You are not in this room');
  }

  private requireHost(room: Room, playerId: PlayerId): void {
    this.requireSeat(room, playerId);
    if (room.hostId !== playerId) fail('Only the host can do that');
  }

  // -------------------------------------------------------------------------
  // Views
  // -------------------------------------------------------------------------

  static roomView(room: Room, playerId: PlayerId): RoomView {
    const t = room.timer;
    return {
      code: room.code,
      you: playerId,
      hostId: room.hostId,
      seats: room.seats.map((s) => ({ playerId: s.playerId, name: s.name, connected: s.connected, ...(s.bot ? { bot: true } : {}) })),
      settings: room.settings,
      status: room.status,
      timer: t
        ? {
            kind: t.responseDeadline !== null ? 'response' : 'turn',
            deadline: t.responseDeadline ?? t.turnDeadline,
            pausedRemainingMs: t.pausedRemaining ?? undefined,
          }
        : null,
      gameNumber: room.gameNumber,
      wins: { ...(room.wins ?? {}) },
    };
  }

  static gameUpdate(room: Room, playerId: PlayerId): GameUpdate | null {
    if (!room.game) return null;
    const state = room.game.state;
    const inGame = state.players.some((p) => p.id === playerId);
    return { view: getPlayerView(state, playerId), legal: inGame ? legalActions(state, playerId) : [] };
  }
}
