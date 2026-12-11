import type { PlayerView, PublicPlayer, SeatView } from '@property-deal/shared';
import { bankCards, bankTotal, completeCount, money } from '../game/describe';
import { Card, CardBack } from './Card';
import { Flyer } from './Flyer';
import { SetStack } from './SetStack';

interface OpponentProps {
  view: PlayerView;
  player: PublicPlayer;
  seat?: SeatView;
}

/** An opponent: name, hand count, bank total and property sets. */
export function OpponentArea({ view, player, seat }: OpponentProps) {
  const isTurn = view.turn.playerId === player.id;
  const waiting = view.pending?.targets.some((t) => t.player === player.id && t.awaiting !== 'done' && t.awaiting !== 'actor');
  return (
    <section className={`opponent ${isTurn ? 'is-turn' : ''} ${waiting ? 'is-waiting' : ''}`} aria-label={`${player.name}'s area`}>
      <header className="opponent-head">
        <span className={`dot ${seat?.connected === false ? 'off' : 'on'}`} title={seat?.connected === false ? 'Disconnected' : 'Connected'} />
        <strong className="opponent-name">
          {seat?.bot && <span aria-label="Computer player">🤖 </span>}
          {player.name}
        </strong>
        {isTurn && <span className="badge turn-badge">Turn</span>}
        {seat?.connected === false && <span className="badge offline-badge">Offline</span>}
        <span className="spacer" />
        <span className="stat" title="Cards in hand">
          <CardBack size="xs" count={player.handCount} />
        </span>
        <span className="stat bank-stat" title="Cards in their bank (amounts are hidden)" aria-label={`${bankCards(player.bankCount)} in bank`}>
          🏦 {bankCards(player.bankCount)}
        </span>
        <span className="stat" title="Complete sets">
          ★ {completeCount(view, player)}/{view.config.setsToWin}
        </span>
      </header>
      <div className="opponent-sets">
        {player.sets.length === 0 ? (
          <span className="muted">No properties yet</span>
        ) : (
          player.sets.map((s) => <SetStack key={s.id} view={view} set={s} size="xs" />)
        )}
      </div>
    </section>
  );
}

interface MyAreaProps {
  view: PlayerView;
  movableWilds: Set<number>;
  onWildClick: (cardId: number) => void;
}

/** Your bank and property area. */
export function MyArea({ view, movableWilds, onWildClick }: MyAreaProps) {
  const me = view.players.find((p) => p.id === view.you)!;
  return (
    <section className="my-area" aria-label="Your bank and properties">
      <div className="my-bank">
        <div className="area-label">
          Bank <strong>{money(bankTotal(me))}</strong>
        </div>
        <div className="bank-cards">
          {me.bank.length === 0 ? <span className="muted">Empty</span> : me.bank.map((id) => (
                <Flyer key={id} id={id}>
                  <Card id={id} size="xs" />
                </Flyer>
              ))}
        </div>
      </div>
      <div className="my-sets">
        <div className="area-label">
          Properties <strong>★ {completeCount(view, me)}/{view.config.setsToWin}</strong>
          {movableWilds.size > 0 && (
            <span className="hint"> · tap a wild to move it{view.config.houseRules.wildMoveCostsPlay ? ' (uses a play)' : ' (free)'}</span>
          )}
        </div>
        <div className="sets-row">
          {me.sets.length === 0 ? (
            <span className="muted">Play property cards from your hand to start sets.</span>
          ) : (
            me.sets.map((s) => <SetStack key={s.id} view={view} set={s} size="sm" clickable={movableWilds} onCardClick={onWildClick} />)
          )}
        </div>
      </div>
    </section>
  );
}
