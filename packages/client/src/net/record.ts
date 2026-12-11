/**
 * Head-to-head record kept on this device, so it survives server restarts and new rooms.
 * Opponents are matched by name (case-insensitive), so play under the same names.
 *
 * Scoring: when you win, you get a win against every opponent in that game. When an
 * opponent wins, that is a loss against them only. Games between other players count nothing.
 */
export interface HeadToHead {
  name: string;
  won: number;
  lost: number;
}

interface Stored {
  /** Keys of games already counted, so a reload or reconnect never counts a game twice. */
  games: string[];
  vs: Record<string, HeadToHead>;
}

const KEY = 'pd:record';
const MAX_KEYS = 300;

function read(): Stored {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Stored | null;
    if (s && Array.isArray(s.games) && s.vs && typeof s.vs === 'object') return s;
  } catch {
    /* fall through */
  }
  return { games: [], vs: {} };
}

function write(s: Stored): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage full or disabled: the record just isn't kept */
  }
}

/**
 * Counts a finished game once. `gameKey` identifies the game (room code + game number);
 * returns false if it was already counted.
 */
export function recordGame(gameKey: string, youWon: boolean, winnerName: string, opponentNames: string[]): boolean {
  const s = read();
  if (s.games.includes(gameKey)) return false;
  const bump = (name: string, field: 'won' | 'lost') => {
    const k = name.trim().toLowerCase();
    const cur = s.vs[k] ?? { name: name.trim(), won: 0, lost: 0 };
    s.vs[k] = { ...cur, name: name.trim(), [field]: cur[field] + 1 };
  };
  if (youWon) for (const n of opponentNames) bump(n, 'won');
  else bump(winnerName, 'lost');
  s.games = [...s.games, gameKey].slice(-MAX_KEYS);
  write(s);
  return true;
}

/** Your record against each opponent, most-played first. */
export function headToHead(): HeadToHead[] {
  return Object.values(read().vs).sort((a, b) => b.won + b.lost - (a.won + a.lost) || a.name.localeCompare(b.name));
}

/** Your record against one opponent, if you have played them. */
export function recordAgainst(name: string): HeadToHead | undefined {
  return read().vs[name.trim().toLowerCase()];
}

export function clearRecord(): void {
  write({ games: [], vs: {} });
}
