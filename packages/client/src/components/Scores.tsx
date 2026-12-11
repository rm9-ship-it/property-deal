import type { RoomView } from '@property-deal/shared';
import { headToHead, recordAgainst, type HeadToHead } from '../net/record';

/** Games won in this room so far (kept across rematches), highest first. */
export function RoomScore({ room }: { room: RoomView }) {
  const rows = room.seats
    .map((s) => ({ id: s.playerId, name: s.name, wins: room.wins?.[s.playerId] ?? 0 }))
    .sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name));
  const played = Object.values(room.wins ?? {}).reduce((a, b) => a + b, 0);
  if (played === 0) return null;
  return (
    <div className="scoreboard">
      <div className="scoreboard-head">
        Score in this room <span className="muted small">· {played} game{played === 1 ? '' : 's'}</span>
      </div>
      <ol className="score-rows">
        {rows.map((r, i) => (
          <li key={r.id} className={r.id === room.you ? 'mine' : ''}>
            <span className="score-name">
              {i === 0 && r.wins > 0 ? '👑 ' : ''}
              {r.name}
              {r.id === room.you ? ' (you)' : ''}
            </span>
            <strong className="score-wins">{r.wins}</strong>
          </li>
        ))}
      </ol>
    </div>
  );
}

function recordLine(h: HeadToHead): string {
  return `${h.won}–${h.lost}`;
}

/** Your all-time record (on this device) against each opponent in the room. */
export function RecordVs({ room }: { room: RoomView }) {
  const rows = room.seats
    .filter((s) => s.playerId !== room.you)
    .map((s) => ({ name: s.name, rec: recordAgainst(s.name) }))
    .filter((r): r is { name: string; rec: HeadToHead } => !!r.rec);
  if (rows.length === 0) return null;
  return (
    <p className="record-vs">
      All-time on this phone:{' '}
      {rows.map((r, i) => (
        <span key={r.name}>
          {i > 0 && ' · '}
          you <strong>{recordLine(r.rec)}</strong> {r.name}
        </span>
      ))}
    </p>
  );
}

/** Home page: your head-to-head record against everyone you've played on this device. */
export function HeadToHeadList() {
  const rows = headToHead();
  if (rows.length === 0) return null;
  return (
    <div className="panel h2h">
      <h2>Head to head</h2>
      <p className="muted small">Your wins and losses against each player, from games on this device.</p>
      <ol className="score-rows">
        {rows.slice(0, 8).map((h) => (
          <li key={h.name}>
            <span className="score-name">vs {h.name}</span>
            <span className={`score-wins ${h.won > h.lost ? 'ahead' : h.won < h.lost ? 'behind' : ''}`}>
              <strong>{h.won}</strong> won · <strong>{h.lost}</strong> lost
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
