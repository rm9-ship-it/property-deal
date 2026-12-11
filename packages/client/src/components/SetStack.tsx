import { card, COLOUR_INFO, type PlayerView, type PropertySet } from '@property-deal/shared';
import { money, setComplete, setRent, textOn } from '../game/describe';
import { Card, type CardSize } from './Card';

interface Props {
  view: PlayerView;
  set: PropertySet;
  size?: CardSize;
  /** Cards (wilds) that can be tapped, e.g. to move them. */
  clickable?: Set<number>;
  onCardClick?: (cardId: number) => void;
}

export function SetStack({ view, set, size = 'sm', clickable, onCardClick }: Props) {
  const info = COLOUR_INFO[set.colour];
  const complete = setComplete(view, set);
  const rent = setRent(view, set);
  return (
    <div className={`set-stack set-${size} ${complete ? 'is-complete' : ''}`} style={{ ['--set-colour' as string]: info.hex }}>
      <div className="set-head" style={{ background: info.hex, color: textOn(info.hex) }}>
        <span>{info.name}</span>
        <span className="set-count">
          {set.cards.length}/{info.setSize}
          {complete && ' ✓'}
        </span>
      </div>
      <div className="set-cards">
        {set.cards.map((id) => {
          const isWild = card(id).kind === 'wild';
          const canClick = clickable?.has(id) ?? false;
          return (
            <div className="set-card" key={id}>
              <Card
                id={id}
                size={size}
                as={isWild ? set.colour : undefined}
                onClick={canClick ? () => onCardClick?.(id) : undefined}
                title={canClick ? `${card(id).name}: tap to move` : undefined}
              />
            </div>
          );
        })}
        {set.house !== null && (
          <div className="set-card building">
            <Card id={set.house} size={size} />
          </div>
        )}
        {set.hotel !== null && (
          <div className="set-card building">
            <Card id={set.hotel} size={size} />
          </div>
        )}
      </div>
      <div className="set-rent">{rent > 0 ? `Rent ${money(rent)}` : 'No rent'}</div>
    </div>
  );
}
