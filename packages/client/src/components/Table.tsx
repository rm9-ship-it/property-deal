import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { card, type GameUpdate, type LogEntry, type PlayerView, type RoomView } from '@property-deal/shared';
import { movesForWild } from '../game/choices';
import { bankTotal, completeCount, money, playerName, waitingLines } from '../game/describe';
import { playSound } from '../fx/sound';
import { useWakeLock } from '../fx/device';
import { useApp } from '../store';
import { Card, CardBack } from './Card';
import { ChoiceDialog } from './ChoiceDialog';
import { Flyer } from './Flyer';
import { Hand } from './Hand';
import { MyArea, OpponentArea } from './PlayerArea';
import { Prompts } from './Prompts';

/** A colour per seat, used for log entries and the win screen. */
const SEAT_COLOURS = ['#f5b942', '#5cc8ff', '#ff86b0', '#9be564', '#c9a2ff'];

function useCountdown(deadline: number | null): number | null {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [deadline]);
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** Whether the running clock is waiting on you (your turn, or your response/payment). */
function clockIsMine(view: PlayerView, kind: 'turn' | 'response' | undefined): boolean {
  if (kind === 'turn') return view.turn.playerId === view.you;
  const p = view.pending;
  if (!p) return false;
  return p.targets.some((t) => (t.player === view.you && (t.awaiting === 'target' || t.awaiting === 'pay')) || (p.actor === view.you && t.awaiting === 'actor'));
}

export function Table({ room, update }: { room: RoomView; update: GameUpdate }) {
  const { view, legal } = update;
  const send = useApp((s) => s.send);
  const busy = useApp((s) => s.busy);
  const openChoice = useApp((s) => s.openChoice);
  const choice = useApp((s) => s.choice);
  const toggleLog = useApp((s) => s.toggleLog);
  const logOpen = useApp((s) => s.logOpen);
  const muted = useApp((s) => s.muted);
  const toggleMute = useApp((s) => s.toggleMute);
  const turnFlash = useApp((s) => s.turnFlash);

  // Opponents in turn order, starting after you.
  const myIndex = view.players.findIndex((p) => p.id === view.you);
  const opponents = view.players.map((_, i) => view.players[(myIndex + 1 + i) % view.players.length]!).filter((p) => p.id !== view.you);
  const myTurn = view.turn.playerId === view.you;
  const canEnd = legal.some((a) => a.type === 'END_TURN');
  const seconds = useCountdown(room.timer?.deadline ?? null);
  const waiting = waitingLines(view);
  const winner = view.winner;
  // Keep the phone screen on while the game is running.
  useWakeLock(!winner);

  // Tick during the last five seconds of a clock that is waiting on you.
  const mine = clockIsMine(view, room.timer?.kind);
  useEffect(() => {
    if (seconds !== null && seconds > 0 && seconds <= 5 && mine && !winner) playSound('tick');
  }, [seconds, mine, winner]);

  // "Your turn" flash, replayed each time your turn starts.
  const [flash, setFlash] = useState(false);
  const flashSeen = useRef(turnFlash);
  useEffect(() => {
    // Only flash for a turn that starts while the table is open, not on mount.
    if (turnFlash === flashSeen.current) return;
    flashSeen.current = turnFlash;
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 1300);
    return () => clearTimeout(t);
  }, [turnFlash]);

  const movableWilds = new Set(legal.flatMap((a) => (a.type === 'MOVE_WILD' ? [a.card] : [])));
  const onWildClick = (id: number) => openChoice({ title: `Move ${card(id).name}`, candidates: movesForWild(legal, id) });

  return (
    <div className={`table ${myTurn ? 'my-turn' : ''}`}>
      <header className="turn-bar">
        <span className="room-chip hide-sm" title="Room code">
          {room.code}
        </span>
        <span className="turn-who">
          {winner ? (
            <strong>{playerName(view, winner)} won!</strong>
          ) : myTurn ? (
            <strong>Your turn</strong>
          ) : (
            <>
              <strong>{playerName(view, view.turn.playerId)}</strong>'s turn
            </>
          )}
        </span>
        {!winner && (
          <span className="plays" aria-label={`${view.turn.playsLeft} plays left`} title="Plays left this turn">
            {Array.from({ length: view.config.playsPerTurn }, (_, i) => (
              <span key={i} className={`pip ${i < view.turn.playsLeft ? 'on' : ''}`} />
            ))}
          </span>
        )}
        {seconds !== null && !winner && (
          <span className={`timer ${seconds <= 10 ? 'low' : ''}`} title={room.timer?.kind === 'response' ? 'Time to respond' : 'Time left this turn'}>
            ⏱ {seconds}s{room.timer?.kind === 'response' && <span className="hide-sm"> to respond</span>}
          </span>
        )}
        <span className="spacer" />
        {myTurn && !winner && (
          <button className="btn btn-primary" disabled={!canEnd || busy} onClick={() => void send({ type: 'END_TURN' })}>
            End turn
          </button>
        )}
        <button className="btn btn-ghost btn-icon" onClick={toggleMute} aria-pressed={muted} title={muted ? 'Sound off' : 'Sound on'} aria-label={muted ? 'Turn sound on' : 'Turn sound off'}>
          {muted ? '🔇' : '🔊'}
        </button>
        <button className="btn btn-ghost btn-log" onClick={() => toggleLog()} aria-expanded={logOpen} aria-label="Game log" title="Game log">
          <span aria-hidden>📜</span>
          <span className="hide-sm"> Log</span>
        </button>
      </header>

      <div className="opponents" data-count={opponents.length}>
        {opponents.map((p) => (
          <OpponentArea key={p.id} view={view} player={p} seat={room.seats.find((s) => s.playerId === p.id)} />
        ))}
      </div>

      <div className="centre">
        <div className="piles">
          <div className="pile">
            <CardBack size="sm" count={view.deckCount} />
            <span className="pile-label">Draw</span>
          </div>
          <div className="pile">
            <div className="discard-slot">
              {view.discardTop !== null ? (
                <Flyer key={view.discardTop} id={view.discardTop}>
                  <Card id={view.discardTop} size="sm" />
                </Flyer>
              ) : (
                <div className="card card-sm card-empty" />
              )}
            </div>
            <span className="pile-label">Discard ({view.discardCount})</span>
          </div>
        </div>
        <div className="status-lines" aria-live="polite">
          {view.pending && <div className="pending-desc">{view.pending.description}</div>}
          {waiting.map((w) => (
            <div key={w} className="waiting">
              {w}
            </div>
          ))}
          {!view.pending && !winner && (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={view.log.at(-1)?.seq} className="last-log" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
                {view.log.at(-1)?.text}
              </motion.div>
            </AnimatePresence>
          )}
        </div>
      </div>

      <MyArea view={view} movableWilds={movableWilds} onWildClick={onWildClick} />
      <Hand view={view} legal={legal} />

      {choice && <ChoiceDialog key={JSON.stringify(choice.candidates[0])} view={view} />}
      {!winner && <Prompts view={view} legal={legal} />}
      <AnimatePresence>{logOpen && <LogPanel key="log" view={view} onClose={() => toggleLog(false)} />}</AnimatePresence>
      <AnimatePresence>
        {flash && !winner && (
          <motion.div
            key={turnFlash}
            className="turn-flash"
            role="status"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.15 }}
            transition={{ duration: 0.25 }}
          >
            Your turn!
          </motion.div>
        )}
      </AnimatePresence>
      {winner && <WinScreen view={view} />}
    </div>
  );
}

function seatColour(view: PlayerView, id: string | undefined): string | undefined {
  const i = view.players.findIndex((p) => p.id === id);
  return i < 0 ? undefined : SEAT_COLOURS[i % SEAT_COLOURS.length];
}

function LogPanel({ view, onClose }: { view: PlayerView; onClose: () => void }) {
  // Newest turn first; entries within a turn in the order they happened.
  const turns = useMemo(() => {
    const byTurn = new Map<number, LogEntry[]>();
    for (const e of view.log) byTurn.set(e.turn, [...(byTurn.get(e.turn) ?? []), e]);
    return [...byTurn.entries()].reverse();
  }, [view.log]);

  return (
    <motion.aside
      className="log-panel"
      aria-label="Game log"
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.22 }}
    >
      <header className="modal-head">
        <h2>Game log</h2>
        <button className="btn btn-ghost btn-small" onClick={onClose} aria-label="Close log">
          ✕
        </button>
      </header>
      <div className="log-legend">
        {view.players.map((p) => (
          <span key={p.id} className="log-who">
            <span className="log-dot" style={{ background: seatColour(view, p.id) }} />
            {playerName(view, p.id)}
          </span>
        ))}
      </div>
      <div className="log-scroll">
        {turns.map(([turn, entries]) => (
          <section key={turn} className="log-turn-group">
            <h3 className="log-turn-head">{turn === 0 ? 'Deal' : `Turn ${turn}`}</h3>
            <ol className="log-list">
              {entries.map((e) => (
                <li key={e.seq} className={e.actor === view.you ? 'mine' : ''}>
                  <span className="log-dot" style={{ background: seatColour(view, e.actor) ?? 'transparent' }} />
                  {e.text}
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <p className="muted small log-note">Showing the last {view.log.length} events.</p>
    </motion.aside>
  );
}

function WinScreen({ view }: { view: PlayerView }) {
  const rematch = useApp((s) => s.rematch);
  const toggleLog = useApp((s) => s.toggleLog);
  const winner = view.winner!;
  const youWon = winner === view.you;

  const standings = [...view.players].sort(
    (a, b) => Number(b.id === winner) - Number(a.id === winner) || completeCount(view, b) - completeCount(view, a) || bankTotal(b) - bankTotal(a),
  );

  // Confetti pieces with fixed random-looking positions (stable across renders).
  const confetti = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        left: (i * 37) % 100,
        delay: ((i * 53) % 20) / 10,
        colour: SEAT_COLOURS[i % SEAT_COLOURS.length],
        spin: (i * 71) % 360,
      })),
    [],
  );

  return (
    <div className="win-overlay">
      {youWon && (
        <div className="confetti" aria-hidden>
          {confetti.map((c, i) => (
            <span key={i} style={{ left: `${c.left}%`, animationDelay: `${c.delay}s`, background: c.colour, rotate: `${c.spin}deg` }} />
          ))}
        </div>
      )}
      <motion.div className="win-card" initial={{ opacity: 0, y: 30, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }}>
        <div className="win-emoji">{youWon ? '🏆' : '🏁'}</div>
        <h2>{youWon ? 'You win!' : `${playerName(view, winner)} wins!`}</h2>
        <p className="muted">
          {view.config.setsToWin} complete sets on turn {view.turn.number}.
        </p>
        <ol className="standings">
          {standings.map((p, i) => (
            <li key={p.id} className={p.id === winner ? 'is-winner' : ''}>
              <span className="standing-pos">{i + 1}</span>
              <span className="log-dot" style={{ background: seatColour(view, p.id) }} />
              <span className="standing-name">{playerName(view, p.id)}</span>
              <span className="standing-stat">
                ★ {completeCount(view, p)} · 🏦 {money(bankTotal(p))}
              </span>
            </li>
          ))}
        </ol>
        <div className="row center">
          <button className="btn btn-primary" onClick={() => void rematch()}>
            Rematch
          </button>
          <button className="btn btn-ghost" onClick={() => toggleLog(true)}>
            See the log
          </button>
        </div>
        <p className="muted small">Rematch takes everyone back to the lobby with the same seats. The host starts the next game.</p>
      </motion.div>
    </div>
  );
}
