/**
 * Seat memory for reconnection.
 *  - sessionStorage holds the seat this tab is using, so a refresh rejoins as the same player,
 *    even when several tabs in one browser are different players.
 *  - localStorage holds every seat this browser has had, per room, so a closed tab or a
 *    restarted browser can rejoin.
 */
export interface SavedSeat {
  code: string;
  playerId: string;
  token: string;
  name: string;
}

const LOCAL_KEY = 'pd:seats';
const SESSION_KEY = 'pd:current';

function readLocal(): Record<string, Record<string, SavedSeat>> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

function writeLocal(all: Record<string, Record<string, SavedSeat>>) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(all));
  } catch {
    /* storage full or disabled: reconnection just won't survive a refresh */
  }
}

export function saveSeat(seat: SavedSeat): void {
  const all = readLocal();
  all[seat.code] = { ...(all[seat.code] ?? {}), [seat.playerId]: seat };
  writeLocal(all);
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(seat));
  } catch {
    /* ignore */
  }
}

export function currentSeat(): SavedSeat | null {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function seatsForRoom(code: string): SavedSeat[] {
  return Object.values(readLocal()[code] ?? {});
}

export function forgetSeat(code: string, playerId: string): void {
  const all = readLocal();
  if (all[code]) {
    delete all[code][playerId];
    if (Object.keys(all[code]).length === 0) delete all[code];
    writeLocal(all);
  }
  const cur = currentSeat();
  if (cur && cur.code === code && cur.playerId === playerId) clearCurrent();
}

export function clearCurrent(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}
