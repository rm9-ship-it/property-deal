import { useState } from 'react';
import { MAX_NAME_LENGTH, normaliseRoomCode } from '@property-deal/shared';
import { recentSeats, seatsForRoom, type SavedSeat } from '../net/seats';
import { useApp } from '../store';
import { HeadToHeadList } from './Scores';

const NAME_KEY = 'pd:name';

export function Home() {
  const createRoom = useApp((s) => s.createRoom);
  const playSolo = useApp((s) => s.playSolo);
  const joinRoom = useApp((s) => s.joinRoom);
  const rejoin = useApp((s) => s.rejoin);
  const connected = useApp((s) => s.connected);
  const toast = useApp((s) => s.toast);
  const toggleRules = useApp((s) => s.toggleRules);
  const urlCode = new URL(window.location.href).searchParams.get('room')?.toUpperCase() ?? '';
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [code, setCode] = useState(urlCode);
  const [busy, setBusy] = useState(false);
  const saved = normaliseRoomCode(code) ? seatsForRoom(normaliseRoomCode(code)!) : [];

  const go = async (fn: () => Promise<boolean>) => {
    setBusy(true);
    localStorage.setItem(NAME_KEY, name.trim());
    await fn();
    setBusy(false);
  };
  // Recent games, for when the app reopens at the home page (e.g. from a home-screen icon).
  const [recent, setRecent] = useState(() => (urlCode ? [] : recentSeats()));
  const continueGame = async (seat: SavedSeat) => {
    setBusy(true);
    const ok = await rejoin(seat);
    setBusy(false);
    if (!ok) {
      toast(`Room ${seat.code} has ended.`, 'info');
      setRecent(recentSeats());
    }
  };
  const nameOk = name.trim().length > 0;
  const codeOk = normaliseRoomCode(code) !== null;

  return (
    <main className="home">
      <div className="brand">
        <div className="brand-cards" aria-hidden>
          <span className="mini red" />
          <span className="mini green" />
          <span className="mini blue" />
        </div>
        <h1>Property Deal</h1>
        <p className="tagline">Collect three full property sets before your friends do. 2–4 players, each on their own device, or you against the computer.</p>
      </div>

      <div className="panel">
        <label className="field">
          <span>Your name</span>
          <input
            value={name}
            maxLength={MAX_NAME_LENGTH}
            autoComplete="nickname"
            placeholder="e.g. Sam"
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        {recent.length > 0 && (
          <div className="continue">
            <span className="continue-label">Continue your game</span>
            {recent.map((s) => (
              <button key={`${s.code}:${s.playerId}`} className="btn btn-primary btn-wide" disabled={busy || !connected} onClick={() => void continueGame(s)}>
                Room {s.code} as {s.name}
              </button>
            ))}
          </div>
        )}

        {!urlCode && (
          <button className={`btn ${recent.length > 0 ? 'btn-secondary' : 'btn-primary'} btn-wide`} disabled={!nameOk || busy || !connected} onClick={() => go(() => createRoom(name))}>
            Create a new room
          </button>
        )}
        {!urlCode && (
          <button className="btn btn-secondary btn-wide" disabled={!nameOk || busy || !connected} onClick={() => go(() => playSolo(name))}>
            🤖 Play against the computer
          </button>
        )}

        <div className="divider">{urlCode ? 'Join room' : 'or join a friend'}</div>

        <form
          className="join-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (nameOk && codeOk) void go(() => joinRoom(code, name));
          }}
        >
          <input
            className="code-input"
            value={code}
            maxLength={5}
            placeholder="CODE"
            aria-label="Room code"
            autoCapitalize="characters"
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <button className="btn btn-secondary" type="submit" disabled={!nameOk || !codeOk || busy || !connected}>
            Join
          </button>
        </form>

        {saved.length > 0 && (
          <div className="rejoin">
            <p className="muted">You've played in this room before. Rejoin as:</p>
            <div className="row">
              {saved.map((s) => (
                <button key={s.playerId} className="btn btn-secondary" onClick={() => go(() => rejoin(s))}>
                  {s.name}
                </button>
              ))}
            </div>
          </div>
        )}
        {urlCode && (
          <button className="btn btn-link" onClick={() => (window.location.href = window.location.pathname)}>
            Create a new room instead
          </button>
        )}
        {!connected && <p className="muted">Connecting to the server…</p>}
      </div>
      <HeadToHeadList />
      <button className="btn btn-secondary" onClick={() => toggleRules(true)}>
        How to play
      </button>
      <footer className="home-foot muted">An original card game. Rules are enforced automatically – just play.</footer>
    </main>
  );
}
