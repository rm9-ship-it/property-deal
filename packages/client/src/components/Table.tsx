import { useEffect, useState } from 'react';
import { card, type GameUpdate, type RoomView } from '@property-deal/shared';
import { movesForWild } from '../game/choices';
import { completeCount, playerName, waitingLines } from '../game/describe';
import { useApp } from '../store';
import { Card, CardBack } from './Card';
import { ChoiceDialog } from './ChoiceDialog';
import { Hand } from './Hand';
import { MyArea, OpponentArea } from './PlayerArea';
import { Prompts } from './Prompts';

function useCountdown(deadline: number | null): number | null {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [deadline]);
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function Table({ room, update }: { room: RoomView; update: GameUpdate }) {
  const { view, legal } = update;
  const send = useApp((s) => s.send);
  const busy = useApp((s) => s.busy);
  const openChoice = useApp((s) => s.openChoice);
  const choice = useApp((s) => s.choice);
  const toggleLog = useApp((s) => s.toggleLog);
  const logOpen = useApp((s) => s.logOpen);
  const rematch = useApp((s) => s.rematch);

  // Opponents in turn order, starting after you.
  const myIndex = view.players.findIndex((p) => p.id === view.you);
  const opponents = view.players.map((_, i) => view.players[(myIndex + 1 + i) % view.players.length]!).filter((p) => p.id !== view.you);
  const myTurn = view.turn.playerId === view.you;
  const canEnd = legal.some((a) => a.type === 'END_TURN');
  const seconds = useCountdown(room.timer?.deadline ?? null);
  const waiting = waitingLines(view);

  const movableWilds = new Set(legal.flatMap((a) => (a.type === 'MOVE_WILD' ? [a.card] : [])));
  const onWildClick = (id: number) => openChoice({ title: `Move ${card(id).name}`, candidates: movesForWild(legal, id) });

  const winner = view.winner;

  return (
    <div className={`table ${myTurn ? 'my-turn' : ''}`}>
      <header className="turn-bar">
        <span className="room-chip" title="Room code">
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
            ⏱ {seconds}s{room.timer?.kind === 'response' ? ' to respond' : ''}
          </span>
        )}
        <span className="spacer" />
        {myTurn && !winner && (
          <button className="btn btn-primary" disabled={!canEnd || busy} onClick={() => void send({ type: 'END_TURN' })}>
            End turn
          </button>
        )}
        <button className="btn btn-ghost" onClick={() => toggleLog()} aria-expanded={logOpen}>
          Log
        </button>
      </header>

      <div className="opponents">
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
            {view.discardTop !== null ? <Card id={view.discardTop} size="sm" /> : <div className="card card-sm card-empty" />}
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
          {!view.pending && !winner && <div className="last-log">{view.log.at(-1)?.text}</div>}
        </div>
      </div>

      <MyArea view={view} movableWilds={movableWilds} onWildClick={onWildClick} />
      <Hand view={view} legal={legal} />

      {choice && <ChoiceDialog key={JSON.stringify(choice.candidates[0])} view={view} />}
      {!winner && <Prompts view={view} legal={legal} />}
      {logOpen && <LogPanel update={update} onClose={() => toggleLog(false)} />}
      {winner && (
        <div className="win-overlay">
          <div className="win-card">
            <div className="win-emoji">🏆</div>
            <h2>{winner === view.you ? 'You win!' : `${playerName(view, winner)} wins!`}</h2>
            <p className="muted">
              {view.players
                .map((p) => `${playerName(view, p.id)}: ${completeCount(view, p)} set${completeCount(view, p) === 1 ? '' : 's'}`)
                .join(' · ')}
            </p>
            <div className="row center">
              <button className="btn btn-primary" onClick={() => void rematch()}>
                Rematch
              </button>
              <button className="btn btn-ghost" onClick={() => toggleLog(true)}>
                See the log
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function LogPanel({ update, onClose }: { update: GameUpdate; onClose: () => void }) {
  const entries = [...update.view.log].reverse();
  return (
    <aside className="log-panel" aria-label="Game log">
      <header className="modal-head">
        <h2>Game log</h2>
        <button className="btn btn-ghost btn-small" onClick={onClose} aria-label="Close log">
          ✕
        </button>
      </header>
      <ol className="log-list">
        {entries.map((e) => (
          <li key={e.seq}>
            <span className="log-turn">T{e.turn}</span> {e.text}
          </li>
        ))}
      </ol>
    </aside>
  );
}
