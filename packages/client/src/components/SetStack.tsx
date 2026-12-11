import { card, COLOUR_INFO, type PlayerView, type PropertySet } from '@property-deal/shared';
import { money, setComplete, setRent, textOn } from '../game/describe';
import { Card, type CardSize } from './Card';
import { Flyer } from './Flyer';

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
            <Flyer className="set-card" key={id} id={id}>
              <Card
                id={id}
                size={size}
                as={isWild ? set.colour : undefined}
                onClick={canClick ? () => onCardClick?.(id) : undefined}
                title={canClick ? `${card(id).name}: tap to move` : undefined}
              />
            </Flyer>
          );
        })}
        {set.house !== null && (
          <Flyer className="set-card building" id={set.house}>
            <Card id={set.house} size={size} />
          </Flyer>
        )}
        {set.hotel !== null && (
          <Flyer className="set-card building" id={set.hotel}>
            <Card id={set.hotel} size={size} />
          </Flyer>
        )}
      </div>
      <div className="set-rent">{rent > 0 ? `Rent ${money(rent)}` : 'No rent'}</div>
    </div>
  );
}
