import { useState } from 'react';
import { MAX_PLAYERS, MIN_PLAYERS, TURN_TIMER_OPTIONS, type HouseRules, type RoomView } from '@property-deal/shared';
import { useApp } from '../store';
import { RecordVs, RoomScore } from './Scores';

const RULES: { key: keyof HouseRules; label: string; help: string; options: { value: HouseRules[keyof HouseRules]; label: string }[] }[] = [
  {
    key: 'orphanBuildings',
    label: 'Buildings on a broken set',
    help: 'When a set with a House/Big House stops being complete (stolen card, payment, moved wild).',
    options: [
      { value: 'bank', label: 'Go to the owner’s bank' },
      { value: 'discard', label: 'Are discarded' },
      { value: 'keep', label: 'Stay on the set' },
    ],
  },
  {
    key: 'bigHouseWithoutHouse',
    label: 'Big House before a House',
    help: 'Whether a Big House can go on a complete set that has no House yet.',
    options: [
      { value: true, label: 'Allowed' },
      { value: false, label: 'House first' },
    ],
  },
  {
    key: 'buildingsPayable',
    label: 'Pay debts with buildings',
    help: 'Houses and Big Houses can be handed over as payment.',
    options: [
      { value: true, label: 'Yes' },
      { value: false, label: 'No' },
    ],
  },
  {
    key: 'cancelOnOwnTurnCostsPlay',
    label: 'Say No on your own turn',
    help: 'Whether countering a Say No during your turn uses one of your 3 plays.',
    options: [
      { value: false, label: 'Free' },
      { value: true, label: 'Uses a play' },
    ],
  },
  {
    key: 'wildMoveCostsPlay',
    label: 'Moving a wild',
    help: 'Whether moving a wild or Rainbow card between your sets uses one of your 3 plays.',
    options: [
      { value: true, label: 'Uses a play' },
      { value: false, label: 'Free' },
    ],
  },
  {
    key: 'rainbowOnlySets',
    label: 'Sets of only Rainbow wilds',
    help: 'Whether a set made only of Rainbow wilds counts as complete and can be charged rent.',
    options: [
      { value: false, label: 'Don’t count' },
      { value: true, label: 'Count' },
    ],
  },
  {
    key: 'maxRentSurges',
    label: '2x Rent cards per rent',
    help: 'How many 2x Rent cards can be stacked on one rent card.',
    options: [
      { value: 0, label: '0' },
      { value: 1, label: '1 (×2)' },
      { value: 2, label: '2 (×4)' },
    ],
  },
];

export function Lobby({ room }: { room: RoomView }) {
  const updateSettings = useApp((s) => s.updateSettings);
  const startGame = useApp((s) => s.startGame);
  const leaveRoom = useApp((s) => s.leaveRoom);
  const toggleRules = useApp((s) => s.toggleRules);
  const addBot = useApp((s) => s.addBot);
  const removeBot = useApp((s) => s.removeBot);
  const [copied, setCopied] = useState(false);
  const isHost = room.hostId === room.you;
  const link = `${window.location.origin}/?room=${room.code}`;
  const canStart = room.seats.length >= MIN_PLAYERS;

  const copy = async () => {
    try {
      if (navigator.share && /Mobi/i.test(navigator.userAgent)) await navigator.share({ title: 'Property Deal', url: link });
      else await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* user cancelled */
    }
  };

  return (
    <main className="lobby">
      <div className="panel">
        <p className="muted">Room code</p>
        <div className="big-code" aria-label={`Room code ${room.code.split('').join(' ')}`}>
          {room.code}
        </div>
        <button className="btn btn-secondary btn-wide" onClick={copy}>
          {copied ? 'Copied!' : 'Share invite link'}
        </button>
        <p className="muted small">{link}</p>

        <h2>
          Players {room.seats.length}/{MAX_PLAYERS}
        </h2>
        <ul className="seat-list">
          {room.seats.map((s) => (
            <li key={s.playerId}>
              <span className={`dot ${s.connected ? 'on' : 'off'}`} />
              {s.bot && <span aria-label="Computer player">🤖&nbsp;</span>}
              {s.name}
              {s.playerId === room.you && <span className="muted"> (you)</span>}
              {s.playerId === room.hostId && <span className="badge">Host</span>}
              {s.bot && isHost && (
                <button className="btn btn-ghost btn-small seat-remove" onClick={() => void removeBot(s.playerId)} aria-label={`Remove ${s.name}`}>
                  ✕
                </button>
              )}
            </li>
          ))}
          {Array.from({ length: MAX_PLAYERS - room.seats.length }, (_, i) => (
            <li key={`empty${i}`} className="muted">
              Waiting for a player…
            </li>
          ))}
        </ul>
        {isHost && room.seats.length < MAX_PLAYERS && (
          <button className="btn btn-secondary btn-wide" onClick={() => void addBot()}>
            🤖 Add a computer player
          </button>
        )}
        <RoomScore room={room} />
        <RecordVs room={room} />

        <h2>Settings</h2>
        <label className="setting">
          <span>
            Turn timer
            <small className="muted">When time runs out the turn ends.</small>
          </span>
          <select
            disabled={!isHost}
            value={room.settings.turnTimerSec}
            onChange={(e) => void updateSettings({ turnTimerSec: Number(e.target.value) })}
          >
            {TURN_TIMER_OPTIONS.map((t) => (
              <option key={t} value={t}>
                {t === 0 ? 'Off' : `${t} seconds`}
              </option>
            ))}
          </select>
        </label>
        <details className="house-rules">
          <summary>House rules</summary>
          {RULES.map((r) => (
            <label key={r.key} className="setting">
              <span>
                {r.label}
                <small className="muted">{r.help}</small>
              </span>
              <select
                disabled={!isHost}
                value={String(room.settings.houseRules[r.key])}
                onChange={(e) => {
                  const opt = r.options.find((o) => String(o.value) === e.target.value)!;
                  void updateSettings({ houseRules: { [r.key]: opt.value } as Partial<HouseRules> });
                }}
              >
                {r.options.map((o) => (
                  <option key={String(o.value)} value={String(o.value)}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </details>

        {isHost ? (
          <button className="btn btn-primary btn-wide" disabled={!canStart} onClick={() => void startGame()}>
            {canStart ? (room.gameNumber > 0 ? 'Start the rematch' : 'Start game') : `Need at least ${MIN_PLAYERS} players`}
          </button>
        ) : (
          <p className="waiting center">Waiting for the host to start…</p>
        )}
        <div className="row center">
          <button className="btn btn-link" onClick={() => toggleRules(true)}>
            How to play
          </button>
          <button className="btn btn-link" onClick={() => void leaveRoom()}>
            Leave room
          </button>
        </div>
      </div>
    </main>
  );
}
