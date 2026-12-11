import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import {
  Rng,
  type Action,
  type ClientToServerEvents,
  type GameUpdate,
  type JoinResult,
  type RoomView,
  type ServerToClientEvents,
} from '@property-deal/shared';
import { createGameServer, type GameServer } from '../server.js';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let server: GameServer;
let url: string;

beforeAll(async () => {
  server = createGameServer({ timerUnitMs: 20, sweepIntervalMs: 0, logger: { error: () => undefined, log: () => undefined } });
  const port = await server.listen(0, '127.0.0.1');
  url = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await server.close();
});

class TestClient {
  socket: ClientSocket;
  room: RoomView | null = null;
  update: GameUpdate | null = null;
  updates: GameUpdate[] = [];
  closed: string | null = null;
  seat: JoinResult | null = null;

  constructor() {
    this.socket = ioc(url, { transports: ['websocket'], forceNew: true, reconnection: false });
    this.socket.on('room:state', (r) => (this.room = r));
    this.socket.on('game:update', (u) => {
      this.update = u;
      this.updates.push(u);
    });
    this.socket.on('room:closed', ({ reason }) => (this.closed = reason));
  }

  emit<E extends keyof ClientToServerEvents>(event: E, payload: Parameters<ClientToServerEvents[E]>[0]): Promise<any> {
    return new Promise((resolve) => (this.socket.emit as any)(event, payload, resolve));
  }

  async create(name: string) {
    const res = await this.emit('room:create', { name });
    if (res.ok) this.seat = res;
    return res;
  }

  async join(code: string, name?: string, token?: string) {
    const res = await this.emit('room:join', { code, name, token });
    if (res.ok) this.seat = res;
    return res;
  }

  intent(action: unknown) {
    return this.emit('game:intent', { action } as { action: Action });
  }

  close() {
    this.socket.disconnect();
  }
}

const until = async (cond: () => boolean, ms = 5000) => {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > ms) throw new Error('Timed out waiting for condition');
    await new Promise((r) => setTimeout(r, 5));
  }
};

async function table(n: number) {
  const clients = Array.from({ length: n }, () => new TestClient());
  const created = await clients[0]!.create('Host');
  expect(created.ok).toBe(true);
  for (let i = 1; i < n; i++) expect((await clients[i]!.join(created.code, `Player ${i}`)).ok).toBe(true);
  await until(() => clients.every((c) => c.room?.seats.length === n && c.room.seats.every((s) => s.connected)));
  return { clients, code: created.code as string };
}

describe('rooms over sockets', () => {
  it('create and join share the same room state; non-hosts cannot start', async () => {
    const { clients, code } = await table(3);
    expect(clients.map((c) => c.room!.code)).toEqual([code, code, code]);
    expect(clients[1]!.room!.hostId).toBe(clients[0]!.seat!.playerId);
    expect(await clients[1]!.emit('game:start', {})).toEqual({ ok: false, error: 'Only the host can do that' });
    expect(await clients[0]!.emit('room:settings', { turnTimerSec: 90 })).toEqual({ ok: true });
    await until(() => clients[2]!.room!.settings.turnTimerSec === 90);
    clients.forEach((c) => c.close());
  });

  it('rejects requests before joining, bad codes, and a 5th player', async () => {
    const lone = new TestClient();
    expect(await lone.emit('game:start', {})).toEqual({ ok: false, error: 'Join a room first' });
    expect((await lone.join('!!!!!', 'X')).ok).toBe(false);
    const { clients, code } = await table(4);
    expect(await lone.join(code, 'Fifth')).toEqual({ ok: false, error: 'That room is full' });
    lone.close();
    clients.forEach((c) => c.close());
  });

  it('leaving a lobby notifies the player and updates the others', async () => {
    const { clients } = await table(2);
    expect(await clients[1]!.emit('room:leave', {})).toEqual({ ok: true });
    await until(() => clients[1]!.closed !== null && clients[0]!.room!.seats.length === 1);
    expect(await clients[1]!.emit('game:start', {})).toMatchObject({ ok: false, error: 'Join a room first' });
    clients.forEach((c) => c.close());
  });
});

describe('game over sockets', () => {
  it('sends each player only their own hand', async () => {
    const { clients } = await table(4);
    expect(await clients[0]!.emit('game:start', {})).toEqual({ ok: true });
    await until(() => clients.every((c) => c.update !== null));
    const hands = clients.map((c) => c.update!.view.hand);
    for (let i = 0; i < 4; i++) {
      const v = clients[i]!.update!.view;
      expect(v.you).toBe(clients[i]!.seat!.playerId);
      for (const p of v.players) expect(p).not.toHaveProperty('hand');
      const json = JSON.stringify(clients[i]!.update);
      expect(json).not.toContain('"deck"');
      expect(json).not.toContain('"token"');
      // No overlap between my hand and anyone else's.
      for (let j = 0; j < 4; j++) if (j !== i) expect(hands[i]!.filter((c) => hands[j]!.includes(c))).toEqual([]);
      // Hand counts match the real hands.
      for (let j = 0; j < 4; j++) {
        expect(v.players.find((p) => p.id === clients[j]!.seat!.playerId)!.handCount).toBe(hands[j]!.length);
      }
    }
    // Room views never include seat tokens.
    expect(JSON.stringify(clients[1]!.room)).not.toContain(clients[0]!.seat!.token);
    clients.forEach((c) => c.close());
  });

  it('rejects malformed, illegal and out-of-turn intents', async () => {
    const { clients } = await table(2);
    await clients[0]!.emit('game:start', {});
    await until(() => clients.every((c) => c.update !== null));
    const turnId = clients[0]!.update!.view.turn.playerId;
    const active = clients.find((c) => c.seat!.playerId === turnId)!;
    const idle = clients.find((c) => c.seat!.playerId !== turnId)!;
    expect(await active.intent({ type: 'TIMEOUT' })).toEqual({ ok: false, error: 'That move was not understood' });
    expect(await active.intent({ type: 'PLAY_BANK', card: 'x' })).toEqual({ ok: false, error: 'That move was not understood' });
    expect(await active.intent(null)).toEqual({ ok: false, error: 'That move was not understood' });
    expect(await idle.intent({ type: 'END_TURN' })).toEqual({ ok: false, error: "It's not your turn" });
    const notMine = idle.update!.view.hand[0]!;
    expect(await active.intent({ type: 'PLAY_BANK', card: notMine })).toMatchObject({ ok: false });
    expect(await active.intent({ type: 'END_TURN' })).toEqual({ ok: true });
    clients.forEach((c) => c.close());
  });

  it('a player who refreshes reclaims their seat and hand with their token', async () => {
    const { clients, code } = await table(2);
    await clients[0]!.emit('game:start', {});
    await until(() => clients.every((c) => c.update !== null));
    const b = clients[1]!;
    const hand = b.update!.view.hand;
    const seat = b.seat!;
    b.close();
    await until(() => clients[0]!.room!.seats.some((s) => s.playerId === seat.playerId && !s.connected));
    const again = new TestClient();
    expect(await again.join(code, undefined, seat.token)).toMatchObject({ ok: true, playerId: seat.playerId });
    await until(() => again.update !== null && clients[0]!.room!.seats.every((s) => s.connected));
    expect(again.update!.view.hand).toEqual(hand);
    // A stranger without the token can't take the seat mid-game.
    const stranger = new TestClient();
    expect(await stranger.join(code, 'Sneaky')).toEqual({ ok: false, error: 'That game has already started' });
    stranger.close();
    again.close();
    clients[0]!.close();
  });

  it('two tabs for the same player only disconnect when both close', async () => {
    const { clients, code } = await table(2);
    const second = new TestClient();
    await second.join(code, undefined, clients[1]!.seat!.token);
    clients[1]!.close();
    await new Promise((r) => setTimeout(r, 100));
    expect(clients[0]!.room!.seats.every((s) => s.connected)).toBe(true);
    second.close();
    await until(() => clients[0]!.room!.seats.some((s) => !s.connected));
    clients[0]!.close();
  });

  it('turn timer passes the turn when it expires', async () => {
    const { clients } = await table(2);
    await clients[0]!.emit('room:settings', { turnTimerSec: 60 }); // 60 * 20ms = 1.2s in tests
    await clients[0]!.emit('game:start', {});
    await until(() => clients[0]!.update !== null && clients[0]!.room!.timer !== null);
    const first = clients[0]!.update!.view.turn.number;
    expect(clients[0]!.room!.timer!.kind).toBe('turn');
    await until(() => clients[0]!.update!.view.turn.number === first + 1, 4000);
    expect(clients[0]!.update!.view.log.some((l) => l.text.includes('ran out of time'))).toBe(true);
    clients.forEach((c) => c.close());
  });

  it('four bots play a full game to a winner, then rematch', async () => {
    const { clients } = await table(4);
    const rng = new Rng(12345);
    let actions = 0;
    let busy = false;
    const weight = (a: Action) =>
      a.type === 'PLAY_PROPERTY' ? 10 : a.type === 'END_TURN' ? 1 : a.type === 'MOVE_WILD' ? 0.2 : a.type === 'PLAY_BANK' ? 2 : 4;
    const step = async () => {
      if (busy) return;
      busy = true;
      try {
        for (const c of clients) {
          const u = c.update;
          if (!u || u.view.winner || u.legal.length === 0) continue;
          const total = u.legal.reduce((s, a) => s + weight(a), 0);
          let r = rng.next() * total;
          const choice = u.legal.find((a) => (r -= weight(a)) <= 0) ?? u.legal[0]!;
          const version = u.view.version;
          const res = await c.intent(choice);
          actions++;
          // A stale choice can fail only if another player moved first.
          if (!res.ok) expect(c.update!.view.version).not.toBe(version);
          return;
        }
      } finally {
        busy = false;
      }
    };
    await clients[0]!.emit('game:start', {});
    await until(() => clients.every((c) => c.update !== null));
    const started = Date.now();
    while (!clients[0]!.update!.view.winner) {
      await step();
      await new Promise((r) => setImmediate(r));
      if (Date.now() - started > 25_000) throw new Error(`No winner after ${actions} actions`);
    }
    await until(() => clients.every((c) => c.room!.status === 'finished'));
    const winner = clients[0]!.update!.view.winner;
    expect(clients.map((c) => c.update!.view.winner)).toEqual([winner, winner, winner, winner]);
    // Every player received a stream of updates that only ever showed their own hand.
    for (const c of clients) for (const u of c.updates) expect(u.view.you).toBe(c.seat!.playerId);

    expect(await clients[2]!.emit('game:rematch', {})).toEqual({ ok: true });
    await until(() => clients.every((c) => c.room!.status === 'lobby'));
    expect(await clients[0]!.emit('game:start', {})).toEqual({ ok: true });
    await until(() => clients.every((c) => c.room!.status === 'playing' && c.room!.gameNumber === 2));
    clients.forEach((c) => c.close());
  }, 30_000);
});

describe('http', () => {
  it('serves health, card data and the debug page', async () => {
    expect(await (await fetch(`${url}/health`)).json()).toEqual({ ok: true });
    const cards = (await (await fetch(`${url}/api/cards`)).json()) as { cards: unknown[] };
    expect(cards.cards).toHaveLength(106);
    const debug = await fetch(`${url}/debug`);
    expect(debug.status).toBe(200);
    expect(await debug.text()).toContain('debug client');
  });
});
