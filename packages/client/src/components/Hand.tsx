import { card, type Action, type PlayerView } from '@property-deal/shared';
import { actionsForHandCard, groupByType, nextStep } from '../game/choices';
import { money } from '../game/describe';
import { useApp } from '../store';
import { motion } from 'motion/react';
import { Card, cardHelp } from './Card';
import { Flyer } from './Flyer';

interface Props {
  view: PlayerView;
  legal: Action[];
}

function groupLabel(type: Action['type'], cardId: number): string {
  const c = card(cardId);
  switch (type) {
    case 'PLAY_PROPERTY':
      return 'Play property';
    case 'PLAY_RENT':
      return 'Charge rent';
    case 'PLAY_ACTION':
      return `Play ${c.name}`;
    case 'PLAY_BANK':
      return `Bank as ${money(c.value)}`;
    default:
      return type;
  }
}

/** Why a selected card can't be played right now. */
function hint(view: PlayerView, cardId: number): string {
  const c = card(cardId);
  if (view.turn.playerId !== view.you) return 'Wait for your turn to play cards.';
  if (view.pending) return 'Waiting for responses first.';
  if (view.turn.phase === 'discard') return 'Discard down to the hand limit.';
  if (view.turn.playsLeft === 0) return 'No plays left: end your turn.';
  if (c.kind === 'action' && c.action === 'cancel') return 'No Way! is played when someone targets you.';
  if (c.kind === 'action' && c.action === 'double_rent') return 'Rent Surge is played with a Rent card.';
  if (c.kind === 'rent') return "You don't own a property in these colours yet.";
  return 'This card cannot be played right now.';
}

export function Hand({ view, legal }: Props) {
  const selected = useApp((s) => s.selectedCard);
  const select = useApp((s) => s.select);
  const send = useApp((s) => s.send);
  const openChoice = useApp((s) => s.openChoice);
  const busy = useApp((s) => s.busy);

  const groups = selected !== null ? groupByType(actionsForHandCard(legal, selected)) : [];

  const run = (group: { type: Action['type']; actions: Action[] }) => {
    const step = nextStep(group.actions, {});
    if (step.action) void send(step.action);
    else {
      const name = card(selected!).name;
      const title =
        group.type === 'PLAY_RENT'
          ? name.replace(/^Rent: /, 'Charge rent: ')
          : group.type === 'PLAY_ACTION'
            ? name
            : `${groupLabel(group.type, selected!)}: ${name}`;
      openChoice({ title, candidates: group.actions });
    }
  };

  const onTap = (id: number) => {
    if (selected === id) {
      const first = groupByType(actionsForHandCard(legal, id))[0];
      if (first) run(first);
      else select(null);
    } else {
      select(id);
    }
  };

  return (
    <section className="hand-area" aria-label="Your hand">
      {selected !== null && <p className="card-help">{cardHelp(selected)}</p>}
      <div className="action-bar" aria-live="polite">
        {selected === null ? (
          <span className="muted">
            {view.hand.length === 0 ? (
              'Your hand is empty.'
            ) : (
              <>
                Tap a card to see what it does<span className="hide-sm"> and how you can play it</span>.
              </>
            )}
          </span>
        ) : groups.length === 0 ? (
          <>
            <span className="muted">{hint(view, selected)}</span>
            <button className="btn btn-ghost" onClick={() => select(null)}>
              Close
            </button>
          </>
        ) : (
          <>
            {groups.map((g) => (
              <button key={g.type} className={`btn ${g.type === 'PLAY_BANK' ? 'btn-secondary' : 'btn-primary'}`} disabled={busy} onClick={() => run(g)}>
                {groupLabel(g.type, selected)}
                {g.actions.length > 1 ? '…' : ''}
              </button>
            ))}
            <button className="btn btn-ghost" onClick={() => select(null)}>
              Cancel
            </button>
          </>
        )}
      </div>
      <motion.div className="hand-scroll" layoutScroll>
        {view.hand.map((id) => {
          const playable = actionsForHandCard(legal, id).length > 0;
          return (
            <Flyer key={id} id={id} className="hand-slot">
              <Card id={id} size="md" selected={selected === id} dim={!playable && selected !== id} onClick={() => onTap(id)} />
            </Flyer>
          );
        })}
      </motion.div>
    </section>
  );
}
