import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOT_NAMES, chooseBotAction, getPlayerView, legalActions } from '@property-deal/shared';
import { RoomManager } from '../rooms.js';
import { InMemoryRoomStore } from '../store.js';

let now = 1_000_000;
let rooms: RoomManager;

beforeEach(() => {
  vi.useFakeTimers();
  now = 1_000_000;
  rooms = new RoomManager(new InMemoryRoomStore(), { botDelayMs: 500, idleRoomMs: 60_000, now: () => now });
});

afterEach(() => {
  rooms.dispose();
  vi.useRealTimers();
});

const advance = async (ms: number) => {
  now += ms;
  await vi.advanceTimersByTimeAsync(ms);
};

const room = async (code: string) => (await rooms.getRoom(code))!;

async function soloRoom(bots = 1) {
  const { code, seat } = await rooms.createRoom('Kim');
  await rooms.setConnected(code, seat.playerId, true);
  for (let i = 0; i < bots; i++) await rooms.addBot(code, seat.playerId);
  return { code, me: seat.playerId };
}

describe('computer players', () => {
  it('the host adds and removes computer players in the lobby, with distinct names', async () => {
    const { code, me } = await soloRoom(3);
    const r = await room(code);
    expect(r.seats.map((s) => s.name)).toEqual(['Kim', ...BOT_NAMES.slice(0, 3)]);
    expect(r.seats.slice(1).every((s) => s.bot && s.connected)).toBe(true);
    expect(RoomManager.roomView(r, me).seats[1]).toMatchObject({ bot: true });
    await expect(rooms.addBot(code, me)).rejects.toThrow(/full/);

    const other = (await rooms.createRoom('Sam')).seat.playerId;
    await expect(rooms.addBot(code, other)).rejects.toThrow(/not in this room/);
    await expect(rooms.removeBot(code, me, me)).rejects.toThrow(/not a computer/);
    await rooms.removeBot(code, me, r.seats[2]!.playerId);
    expect((await room(code)).seats.map((s) => s.name)).toEqual(['Kim', BOT_NAMES[0], BOT_NAMES[2]]);
  });

  it('a human and a computer play a whole game: the computer moves on its own', async () => {
    const { code, me } = await soloRoom(1);
    await rooms.startGame(code, me);
    for (let i = 0; i < 3000; i++) {
      const r = await room(code);
      if (r.status === 'finished') break;
      const state = r.game!.state;
      const legal = legalActions(state, me);
      // "Kim" plays with the bot's strategy too; the computer seat is driven by the server.
      const mine = chooseBotAction(getPlayerView(state, me), legal);
      if (mine) await rooms.intent(code, me, mine);
      else await advance(500);
    }
    const r = await room(code);
    expect(r.status).toBe('finished');
    expect(Object.values(r.wins).reduce((a, b) => a + b, 0)).toBe(1);
    // The computer really did play: it made moves recorded in the game's action log.
    const botId = r.seats.find((s) => s.bot)!.playerId;
    expect(r.game!.actions.filter((a) => a.actor === botId).length).toBeGreaterThan(5);
  });

  it('two computers play each other to the end once started', async () => {
    const { code, me } = await soloRoom(2);
    await rooms.startGame(code, me);
    for (let i = 0; i < 4000 && (await room(code)).status === 'playing'; i++) {
      const r = await room(code);
      const mine = chooseBotAction(getPlayerView(r.game!.state, me), legalActions(r.game!.state, me));
      if (mine) await rooms.intent(code, me, mine);
      else await advance(500);
    }
    expect((await room(code)).status).toBe('finished');
  });

  it('computer moves wait for the delay, so people can follow them', async () => {
    const { code, me } = await soloRoom(1);
    await rooms.startGame(code, me);
    const r = await room(code);
    const botFirst = r.game!.state.players[r.game!.state.turn.player]!.id !== me;
    if (!botFirst) await rooms.intent(code, me, { type: 'END_TURN' });
    const before = (await room(code)).game!.state.version;
    await advance(400);
    expect((await room(code)).game!.state.version).toBe(before);
    await advance(150);
    expect((await room(code)).game!.state.version).toBeGreaterThan(before);
  });

  it('computer players never keep a room alive, and leaving them alone closes it', async () => {
    // Lobby: the human's seat expires, and a room of only computers is closed.
    const { code, me } = await soloRoom(1);
    await rooms.setConnected(code, me, false);
    await advance(61_000);
    expect(await rooms.getRoom(code)).toBeUndefined();

    // Mid-game: the computer finishes its turn, then waits; the idle sweep still removes the room.
    const playing = await soloRoom(1);
    await rooms.startGame(playing.code, playing.me);
    await rooms.setConnected(playing.code, playing.me, false);
    await advance(20_000);
    await advance(61_000);
    expect(await rooms.sweepIdleRooms()).toEqual([playing.code]);

    const second = await soloRoom(1);
    await rooms.leave(second.code, second.me);
    expect(await rooms.getRoom(second.code)).toBeUndefined();
  });
});
