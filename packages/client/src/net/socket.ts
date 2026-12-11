import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@property-deal/shared';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Same origin: Vite proxies /socket.io to the game server in development. */
export const socket: GameSocket = io({ transports: ['websocket', 'polling'] });

export type Reply<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export function call<T = object>(event: keyof ClientToServerEvents, payload: unknown, timeoutMs = 8000): Promise<Reply<T>> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, error: 'The server did not respond. Check your connection.' }), timeoutMs);
    (socket.emit as (e: string, p: unknown, ack: (r: Reply<T>) => void) => void)(event, payload, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}
