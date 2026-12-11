import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARDS, DEFAULT_CONFIG, type Action } from '@property-deal/shared';
import { replayGame, RoomError, RoomManager } from '../rooms.js';
import { InMemoryRoomStore, type Room } from '../store.js';

let now = 1_000_000;
let changes: Room[];
let removed: string[];
let rooms: RoomManager;
let store: InMemoryRoomStore;

beforeEach(() => {
  vi.useFakeTimers();
  now = 1_000_000;
  changes = [];
  removed = [];
  store = new InMemoryRoomStore();
  rooms = new RoomManager(store, {
    timerUnitMs: 100,
    lobbySeatGraceMs: 5_000,
    idleRoomMs: 60_000,
    minResumeUnits: 10,
    now: () => now,
    onChange: (r) => changes.push(structuredClone(r)),
    onRemoved: (code, id, reason) => removed.push(`${code}:${id}:${reason}`),
  });
});

afterEach(() => {
  rooms.dispose();
  vi.useRealTimers();
});

const advance = async (ms: number) => {
  now += ms;
  await vi.advanceTimersByTimeAsync(ms);
};

async function lobby(n = 2) {
  const { code, seat: host } = await rooms.createRoom('Host');
  const seats = [host];
  for (let i = 1; i < n; i++) seats.push((await rooms.joinRoom(code, `P${i}`, undefined)).seat);
  for (const s of seats) await rooms.setConnected(code, s.playerId, true);
  return { code, seats, host };
}

const room = async (code: string) => (await rooms.getRoom(code))!;

describe('lobby', () => {
  it('creates a room with a 5-character unambiguous code', async () => {
    const { code, seat } = await rooms.createRoom('  Alex ');
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
    expect(seat.name).toBe('Alex');
    expect((await room(code)).hostId).toBe(seat.playerId);
  });

  it('validates names, codes, capacity and duplicates', async () => {
    await expect(rooms.createRoom('')).rejects.toThrow(RoomError);
    const { code } = await rooms.createRoom('Host');
    await expect(rooms.joinRoom('nope', 'X', undefined)).rejects.toThrow(/5 letters/);
    await expect(rooms.joinRoom('ZZZZZ', 'X', undefined)).rejects.toThrow(/not found/);
    await expect(rooms.joinRoom(code, 'host', undefined)).rejects.toThrow(/already has that name/);
    await expect(rooms.joinRoom(code, '', undefined)).rejects.toThrow(/Enter a name/);
    await rooms.joinRoom(code, 'B', undefined);
    await rooms.joinRoom(code, 'C', undefined);
    await rooms.joinRoom(code, 'D', undefined);
    await expect(rooms.joinRoom(code, 'E', undefined)).rejects.toThrow(/full/);
  });

  it('a token reclaims the same seat, even mid-game', async () => {
    const { code, seats, host } = await lobby(2);
    await rooms.startGame(code, host.playerId);
    const again = await rooms.joinRoom(code.toLowerCase(), undefined, seats[1]!.token);
    expect(again.seat.playerId).toBe(seats[1]!.playerId);
    await expect(rooms.joinRoom(code, 'Late', 'bad-token')).rejects.toThrow(/already started/);
  });

  it('only the host can change settings or start; needs 2 players', async () => {
    const { code, seat: host } = await rooms.createRoom('Host');
    await expect(rooms.startGame(code, host.playerId)).rejects.toThrow(/At least 2/);
    const { seat: b } = await rooms.joinRoom(code, 'B', undefined);
    await expect(rooms.startGame(code, b.playerId)).rejects.toThrow(/Only the host/);
    await expect(rooms.updateSettings(code, b.playerId, { turnTimerSec: 60 })).rejects.toThrow(/Only the host/);
    await expect(rooms.updateSettings(code, 'stranger', { turnTimerSec: 60 })).rejects.toThrow(/not in this room/);
    await rooms.updateSettings(code, host.playerId, { turnTimerSec: 60, houseRules: { orphanBuildings: 'discard' } });
    expect((await room(code)).settings).toMatchObject({ turnTimerSec: 60, houseRules: { orphanBuildings: 'discard' } });
    await rooms.startGame(code, host.playerId);
    const r = await room(code);
    expect(r.status).toBe('playing');
    expect(r.game!.config.houseRules.orphanBuildings).toBe('discard');
    await expect(rooms.updateSettings(code, host.playerId, { turnTimerSec: 90 })).rejects.toThrow(/between games/);
    await expect(rooms.startGame(code, host.playerId)).rejects.toThrow(/already started/);
  });

  it('leaving passes host to another player and empties rooms are deleted', async () => {
    const { code, seats, host } = await lobby(2);
    await rooms.leave(code, host.playerId);
    expect((await room(code)).hostId).toBe(seats[1]!.playerId);
    expect(removed.at(-1)).toContain('You left');
    await rooms.leave(code, seats[1]!.playerId);
    expect(await rooms.getRoom(code)).toBeUndefined();
  });

  it("can't leave mid-game", async () => {
    const { code, host } = await lobby(2);
    await rooms.startGame(code, host.playerId);
    await expect(rooms.leave(code, host.playerId)).rejects.toThrow(/in progress/);
  });

  it('a disconnected player loses their lobby seat after the grace period', async () => {
    const { code, seats } = await lobby(3);
    await rooms.setConnected(code, seats[2]!.playerId, false);
    await advance(4_000);
    expect((await room(code)).seats).toHaveLength(3);
    await advance(2_000);
    expect((await room(code)).seats).toHaveLength(2);
    expect(removed.at(-1)).toContain('away too long');
  });

  it('reconnecting within the grace period keeps the seat', async () => {
    const { code, seats } = await lobby(2);
    await rooms.setConnected(code, seats[1]!.playerId, false);
    await advance(3_000);
    await rooms.setConnected(code, seats[1]!.playerId, true);
    await advance(10_000);
    expect((await room(code)).seats).toHaveLength(2);
  });

  it('sweeps rooms nobody has been connected to for a while', async () => {
    const { code, seats } = await lobby(2);
    const empty = await rooms.createRoom('Lonely'); // never connected
    for (const s of seats) await rooms.setConnected(code, s.playerId, true);
    now += 120_000;
    expect(await rooms.sweepIdleRooms()).toEqual([empty.code]);
    expect(await rooms.getRoom(code)).toBeDefined();
  });

  it('notifies on every change', async () => {
    const { code } = await lobby(2);
    expect(changes.length).toBeGreaterThan(0);
    expect(changes.at(-1)!.code).toBe(code);
  });
});

describe('game flow', () => {
  it('records actions, rejects illegal intents, and replays to the same state', async () => {
    const { code, host } = await lobby(3);
    await rooms.startGame(code, host.playerId, 'fixed-seed');
    let r = await room(code);
    const first = r.game!.state.players[r.game!.state.turn.player]!.id;
    const other = r.game!.state.players.find((p) => p.id !== first)!.id;
    await expect(rooms.intent(code, other, { type: 'END_TURN' })).rejects.toThrow(/not your turn/);
    await expect(rooms.intent(code, 'nobody', { type: 'END_TURN' })).rejects.toThrow(/not in this room/);
    await rooms.intent(code, first, { type: 'END_TURN' });
    r = await room(code);
    expect(r.game!.actions).toHaveLength(1);
    expect(replayGame(r.game!)).toEqual(r.game!.state);
  });

  it('marks the room finished on a win, and rematch returns to the lobby', async () => {
    const { code, host, seats } = await lobby(2);
    await rooms.startGame(code, host.playerId);
    await expect(rooms.rematch(code, host.playerId)).rejects.toThrow(/not over/);
    const r = await room(code);
    r.game!.state.winner = seats[1]!.playerId; // simulate a finished game
    r.status = 'finished';
    await expect(rooms.intent(code, host.playerId, { type: 'END_TURN' })).rejects.toThrow(/not in progress/);
    await rooms.rematch(code, seats[1]!.playerId);
    expect((await room(code)).status).toBe('lobby');
    await rooms.startGame(code, host.playerId);
    expect((await room(code)).gameNumber).toBe(2);
  });

  it('counts each win once in the room score, kept across rematches', async () => {
    const { code, host } = await lobby(2);
    const winOnce = async () => {
      await rooms.startGame(code, host.playerId, `seed-${Math.random()}`);
      const r = await room(code);
      const s = r.game!.state;
      const active = s.players[s.turn.player]!;
      // Give the active player three complete sets straight from the deck; the next action wins.
      let n = 0;
      for (const colour of ['brown', 'darkBlue', 'utility'] as const) {
        const ids = CARDS.filter((c) => c.kind === 'property' && c.colour === colour).map((c) => c.id);
        for (const p of s.players) p.hand = p.hand.filter((id) => !ids.includes(id));
        s.deck = s.deck.filter((id) => !ids.includes(id));
        active.sets.push({ id: `win${n++}`, colour, cards: ids, house: null, hotel: null });
      }
      await rooms.intent(code, active.id, { type: 'END_TURN' });
      const after = await room(code);
      expect(after.status).toBe('finished');
      // A later (rejected) intent must not count the same win again.
      await expect(rooms.intent(code, active.id, { type: 'END_TURN' })).rejects.toThrow();
      await rooms.rematch(code, host.playerId);
      return active.id;
    };
    const w1 = await winOnce();
    const w2 = await winOnce();
    const wins = RoomManager.roomView(await room(code), host.playerId).wins;
    const expected: Record<string, number> = {};
    for (const w of [w1, w2]) expected[w] = (expected[w] ?? 0) + 1;
    expect(wins).toEqual(expected);
  });

  it('replayGame reports an impossible log', () => {
    const bad: Action = { type: 'PLAY_BANK', card: 9999 };
    expect(() =>
      replayGame({
        seed: 's',
        config: DEFAULT_CONFIG,
        seats: [
          { id: 'a', name: 'A' },
          { id: 'b', name: 'B' },
        ],
        actions: [{ actor: 'b', action: bad, at: 0 }],
      }),
    ).toThrow(/Replay failed/);
  });
});

describe('turn timer', () => {
  async function timedGame(sec: 60 | 90 | 120 = 60) {
    const { code, host } = await lobby(2);
    await rooms.updateSettings(code, host.playerId, { turnTimerSec: sec });
    await rooms.startGame(code, host.playerId);
    return code;
  }

  it('is off by default', async () => {
    const { code, host } = await lobby(2);
    await rooms.startGame(code, host.playerId);
    expect((await room(code)).timer).toBeNull();
    expect(RoomManager.roomView(await room(code), host.playerId).timer).toBeNull();
  });

  it('ends the turn when it expires', async () => {
    const code = await timedGame(60); // 60 units * 100ms = 6s
    const before = (await room(code)).game!.state.turn.number;
    const view = RoomManager.roomView(await room(code), 'x');
    expect(view.timer).toMatchObject({ kind: 'turn', deadline: now + 6_000 });
    await advance(5_900);
    expect((await room(code)).game!.state.turn.number).toBe(before);
    await advance(200);
    const r = await room(code);
    expect(r.game!.state.turn.number).toBe(before + 1);
    expect(r.game!.actions.at(-1)).toMatchObject({ actor: '__system__', action: { type: 'TIMEOUT' } });
    expect(r.timer!.turnDeadline).toBe(now + 6_000);
  });

  it('pauses the turn clock while waiting for responses and resolves them on expiry', async () => {
    const code = await timedGame(60);
    let r = await room(code);
    const state = r.game!.state;
    const me = state.players[state.turn.player]!;
    const them = state.players.find((p) => p.id !== me.id)!;
    // Rig the hands: I have Collections, they have money in the bank.
    r.game!.state.players.find((p) => p.id === me.id)!.hand.push(...pull(r, 'collect'));
    r.game!.state.players.find((p) => p.id === them.id)!.bank.push(...pull(r, 'money10'));
    const collect = r.game!.state.players.find((p) => p.id === me.id)!.hand.at(-1)!;
    await advance(2_000); // 4s of turn left
    await rooms.intent(code, me.id, { type: 'PLAY_ACTION', card: collect, target: them.id });
    r = await room(code);
    expect(r.timer).toMatchObject({ pausedRemaining: 4_000, responseDeadline: now + 6_000 });
    expect(RoomManager.roomView(r, me.id).timer).toMatchObject({ kind: 'response', pausedRemainingMs: 4_000 });
    await advance(6_100); // response timer fires: they accept and auto-pay
    r = await room(code);
    expect(r.game!.state.pending).toBeNull();
    expect(r.game!.state.turn.player).toBe(state.turn.player);
    // Turn clock resumes with at least minResumeUnits (10 * 100ms = 1s) - here the 4s that were left.
    expect(r.timer).toMatchObject({ pausedRemaining: null, turnDeadline: now + 4_000 });
  });

  it('ignores a stale timer after the state moved on', async () => {
    const code = await timedGame(60);
    const r = await room(code);
    const first = r.game!.state.players[r.game!.state.turn.player]!.id;
    await advance(3_000);
    await rooms.intent(code, first, { type: 'END_TURN' });
    const after = (await room(code)).game!.state.version;
    await advance(3_100); // first turn's original deadline passes: nothing happens
    expect((await room(code)).game!.state.version).toBe(after);
  });
});

/** Move a specific card out of the deck so a test can give it to someone. */
function pull(r: Room, what: 'collect' | 'money10'): number[] {
  const deck = r.game!.state.deck;
  const id = CARDS.find(
    (c) =>
      deck.includes(c.id) &&
      (what === 'collect' ? c.kind === 'action' && c.action === 'collect' : c.kind === 'money' && c.value >= 5),
  )!.id;
  deck.splice(deck.indexOf(id), 1);
  return [id];
}
