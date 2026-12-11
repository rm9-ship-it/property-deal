import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server, type Socket } from 'socket.io';
import {
  CARDS,
  COLOUR_INFO,
  parseAction,
  type Ack,
  type ClientToServerEvents,
  type JoinResult,
  type PlayerId,
  type ServerToClientEvents,
} from '@property-deal/shared';
import { RoomError, RoomManager, type RoomManagerOptions } from './rooms.js';
import { InMemoryRoomStore, type Room, type RoomStore } from './store.js';

interface SocketData {
  code?: string;
  playerId?: PlayerId;
}

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type GameIo = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

export interface GameServerOptions extends Omit<RoomManagerOptions, 'onChange' | 'onRemoved'> {
  store?: RoomStore;
  /** Directory with the built client (index.html). Served with SPA fallback if it exists. */
  clientDir?: string;
  /** Interval for deleting idle rooms. 0 disables. */
  sweepIntervalMs?: number;
  /** Log unexpected errors. */
  logger?: Pick<Console, 'error' | 'log'>;
}

export interface GameServer {
  app: express.Express;
  http: HttpServer;
  io: GameIo;
  rooms: RoomManager;
  listen(port: number, host?: string): Promise<number>;
  close(): Promise<void>;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const playerChannel = (code: string, playerId: PlayerId) => `p:${code}:${playerId}`;

export function createGameServer(opts: GameServerOptions = {}): GameServer {
  const logger = opts.logger ?? console;
  const app = express();
  const http = createServer(app);
  const io: GameIo = new Server(http, { maxHttpBufferSize: 32 * 1024, serveClient: true });

  /** Sockets per player, so a player with two tabs only disconnects when both close. */
  const socketCounts = new Map<string, number>();

  const broadcast = (room: Room) => {
    for (const seat of room.seats) {
      const channel = playerChannel(room.code, seat.playerId);
      io.to(channel).emit('room:state', RoomManager.roomView(room, seat.playerId));
      const update = RoomManager.gameUpdate(room, seat.playerId);
      if (update) io.to(channel).emit('game:update', update);
    }
  };

  const rooms = new RoomManager(opts.store ?? new InMemoryRoomStore(), {
    ...opts,
    onChange: broadcast,
    onRemoved: (code, playerId, reason) => {
      const channel = playerChannel(code, playerId);
      io.to(channel).emit('room:closed', { reason });
      io.in(channel).socketsLeave(channel);
      for (const s of io.sockets.sockets.values()) {
        if (s.data.code === code && s.data.playerId === playerId) {
          s.data = {};
        }
      }
      socketCounts.delete(`${code}:${playerId}`);
    },
  });

  // ---- HTTP -----------------------------------------------------------------
  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });
  app.get('/api/cards', (_req, res) => {
    res.json({ cards: CARDS, colours: COLOUR_INFO });
  });
  app.get('/debug', (_req, res) => {
    res.sendFile(path.join(here, '..', 'public', 'debug.html'));
  });
  const clientDir = opts.clientDir ?? path.join(here, '..', '..', 'client', 'dist');
  if (existsSync(path.join(clientDir, 'index.html'))) {
    // Vite puts content-hashed files in /assets, so they can be cached for good; index.html must
    // never be cached, so a new deploy is picked up on the next load.
    app.use('/assets', express.static(path.join(clientDir, 'assets'), { maxAge: '1y', immutable: true }));
    app.use(express.static(clientDir, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/socket\.io).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(clientDir, 'index.html'));
    });
  }

  // ---- Socket.IO -------------------------------------------------------------
  const safe =
    <P, T extends object>(socket: GameSocket, handler: (payload: P) => Promise<T | void>) =>
    async (payload: P, ack: Ack<T>) => {
      const reply: Ack<T> = typeof ack === 'function' ? ack : () => undefined;
      try {
        const result = await handler(payload ?? ({} as P));
        reply({ ok: true, ...(result ?? {}) } as { ok: true } & T);
      } catch (e) {
        if (e instanceof RoomError) {
          reply({ ok: false, error: e.message });
        } else {
          logger.error('Unexpected error handling socket event', e);
          reply({ ok: false, error: 'Something went wrong on the server' });
        }
        void socket;
      }
    };

  const detach = async (socket: GameSocket) => {
    const { code, playerId } = socket.data;
    if (!code || !playerId) return;
    socket.data = {};
    await socket.leave(playerChannel(code, playerId));
    const key = `${code}:${playerId}`;
    const n = (socketCounts.get(key) ?? 1) - 1;
    if (n <= 0) {
      socketCounts.delete(key);
      await rooms.setConnected(code, playerId, false).catch(() => undefined);
    } else {
      socketCounts.set(key, n);
    }
  };

  const attach = async (socket: GameSocket, code: string, playerId: PlayerId) => {
    await detach(socket);
    socket.data = { code, playerId };
    await socket.join(playerChannel(code, playerId));
    const key = `${code}:${playerId}`;
    socketCounts.set(key, (socketCounts.get(key) ?? 0) + 1);
    // Always mark connected: this also pushes the current room/game state to the new socket.
    await rooms.setConnected(code, playerId, true);
  };

  const requireSeat = (socket: GameSocket) => {
    const { code, playerId } = socket.data;
    if (!code || !playerId) throw new RoomError('Join a room first');
    return { code, playerId };
  };

  io.on('connection', (socket: GameSocket) => {
    socket.on(
      'room:create',
      safe<{ name: string }, JoinResult>(socket, async (p) => {
        const { code, seat } = await rooms.createRoom(p.name);
        await attach(socket, code, seat.playerId);
        return { code, playerId: seat.playerId, token: seat.token };
      }),
    );

    socket.on(
      'room:join',
      safe<{ code: string; name?: string; token?: string }, JoinResult>(socket, async (p) => {
        const { code, seat } = await rooms.joinRoom(p.code, p.name, p.token);
        await attach(socket, code, seat.playerId);
        return { code, playerId: seat.playerId, token: seat.token };
      }),
    );

    socket.on(
      'room:leave',
      safe(socket, async () => {
        const { code, playerId } = requireSeat(socket);
        await rooms.leave(code, playerId);
      }),
    );

    socket.on(
      'room:settings',
      safe<{ turnTimerSec?: number; houseRules?: object }, object>(socket, async (p) => {
        const { code, playerId } = requireSeat(socket);
        await rooms.updateSettings(code, playerId, p);
      }),
    );

    socket.on(
      'game:start',
      safe(socket, async () => {
        const { code, playerId } = requireSeat(socket);
        await rooms.startGame(code, playerId);
      }),
    );

    socket.on(
      'room:addBot',
      safe(socket, async () => {
        const { code, playerId } = requireSeat(socket);
        await rooms.addBot(code, playerId);
      }),
    );

    socket.on(
      'room:removeBot',
      safe<{ playerId: string }, object>(socket, async (p) => {
        const { code, playerId } = requireSeat(socket);
        await rooms.removeBot(code, playerId, p?.playerId);
      }),
    );

    socket.on(
      'game:intent',
      safe<{ action: unknown }, object>(socket, async (p) => {
        const { code, playerId } = requireSeat(socket);
        const action = parseAction(p?.action);
        if (!action) throw new RoomError('That move was not understood');
        await rooms.intent(code, playerId, action);
      }),
    );

    socket.on(
      'game:rematch',
      safe(socket, async () => {
        const { code, playerId } = requireSeat(socket);
        await rooms.rematch(code, playerId);
      }),
    );

    socket.on('disconnect', () => {
      void detach(socket).catch((e) => logger.error('detach failed', e));
    });
  });

  const sweepMs = opts.sweepIntervalMs ?? 5 * 60_000;
  const sweeper = sweepMs > 0 ? setInterval(() => void rooms.sweepIdleRooms().catch(() => undefined), sweepMs) : null;
  sweeper?.unref();

  return {
    app,
    http,
    io,
    rooms,
    listen(port: number, host?: string) {
      return new Promise((resolve) => {
        http.listen(port, host, () => resolve((http.address() as AddressInfo).port));
      });
    },
    async close() {
      if (sweeper) clearInterval(sweeper);
      rooms.dispose();
      await new Promise<void>((resolve) => io.close(() => resolve()));
    },
  };
}
