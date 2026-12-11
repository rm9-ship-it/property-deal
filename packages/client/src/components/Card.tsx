import { ACTION_INFO, card, COLOUR_INFO, COLOURS, type Colour } from '@property-deal/shared';
import { textOn } from '../game/describe';

export type CardSize = 'xs' | 'sm' | 'md' | 'lg';

interface CardProps {
  id: number;
  size?: CardSize;
  /** For a wild in a set: the colour it is currently used as. */
  as?: Colour;
  selected?: boolean;
  dim?: boolean;
  onClick?: () => void;
  title?: string;
}

const ICONS: Record<string, string> = {
  steal_set: '⚑',
  cancel: '✋',
  steal_one: '➚',
  swap: '⇄',
  collect: '✉',
  party: '✦',
  draw2: '＋2',
  house: '⌂',
  hotel: '▥',
  double_rent: '×2',
};

function gradient(colours: readonly Colour[]): string {
  if (colours.length >= COLOURS.length) {
    const stops = COLOURS.map((c, i) => `${COLOUR_INFO[c].hex} ${(i / COLOURS.length) * 100}% ${((i + 1) / COLOURS.length) * 100}%`);
    return `linear-gradient(90deg, ${stops.join(', ')})`;
  }
  const [a, b] = colours.map((c) => COLOUR_INFO[c].hex);
  return `linear-gradient(90deg, ${a} 0 50%, ${b} 50% 100%)`;
}

/** An original CSS card face for any card in the deck. */
export function Card({ id, size = 'md', as, selected, dim, onClick, title }: CardProps) {
  const c = card(id);
  const cls = ['card', `card-${size}`, `card-${c.kind}`, selected ? 'is-selected' : '', dim ? 'is-dim' : '', onClick ? 'is-clickable' : '']
    .filter(Boolean)
    .join(' ');
  const corner = c.kind === 'wild' && c.any ? '—' : `$${c.value}M`;
  const Tag = onClick ? 'button' : 'div';
  const common = { className: cls, onClick, title: title ?? c.name, 'aria-pressed': onClick ? !!selected : undefined } as const;

  switch (c.kind) {
    case 'money':
      return (
        <Tag {...common} type={onClick ? 'button' : undefined} data-value={c.value}>
          <span className="card-corner">{corner}</span>
          <span className="money-value">${c.value}M</span>
          <span className="card-foot">Cash</span>
        </Tag>
      );
    case 'property': {
      const info = COLOUR_INFO[c.colour];
      return (
        <Tag {...common} type={onClick ? 'button' : undefined}>
          <span className="prop-band" style={{ background: info.hex, color: textOn(info.hex) }}>
            <span className="card-corner">{corner}</span>
            <span className="prop-name">{c.name}</span>
          </span>
          <span className="prop-group">{info.name}</span>
          <RentTable colour={c.colour} />
        </Tag>
      );
    }
    case 'wild': {
      const band = as ? COLOUR_INFO[as].hex : undefined;
      return (
        <Tag {...common} type={onClick ? 'button' : undefined}>
          <span className="prop-band wild-band" style={{ background: gradient(c.colours) }}>
            <span className="card-corner">{corner}</span>
            <span className="prop-name">{c.any ? 'Rainbow' : 'Wild'}</span>
          </span>
          {as ? (
            <span className="wild-as" style={{ background: band, color: textOn(band!) }}>
              as {COLOUR_INFO[as].name}
            </span>
          ) : (
            <span className="prop-group">{c.any ? 'Any colour' : c.colours.map((x) => COLOUR_INFO[x].name).join(' or ')}</span>
          )}
          <span className="card-text">{c.any ? 'No cash value' : 'Property wild card'}</span>
        </Tag>
      );
    }
    case 'rent':
      return (
        <Tag {...common} type={onClick ? 'button' : undefined}>
          <span className="card-corner dark">{corner}</span>
          <span className="rent-disc" style={{ background: c.any ? `conic-gradient(${COLOURS.map((x) => COLOUR_INFO[x].hex).join(',')})` : gradient(c.colours) }}>
            <span>RENT</span>
          </span>
          <span className="card-title">{c.any ? 'Any colour' : c.colours.map((x) => COLOUR_INFO[x].name).join(' / ')}</span>
          <span className="card-text">{c.any ? 'One player pays rent for one of your sets.' : 'Every other player pays rent for one of these sets.'}</span>
        </Tag>
      );
    case 'action': {
      const info = ACTION_INFO[c.action];
      return (
        <Tag {...common} type={onClick ? 'button' : undefined} data-action={c.action}>
          <span className="card-corner dark">{corner}</span>
          <span className="action-icon">{ICONS[c.action]}</span>
          <span className="card-title">{info.name}</span>
          <span className="card-text">{info.text}</span>
        </Tag>
      );
    }
  }
}

function RentTable({ colour }: { colour: Colour }) {
  const info = COLOUR_INFO[colour];
  return (
    <span className="rent-table">
      {info.rent.map((r, i) => (
        <span key={i} className="rent-row">
          <span>{i + 1 === info.setSize ? `${i + 1} ✓` : i + 1}</span>
          <span>${r}M</span>
        </span>
      ))}
    </span>
  );
}

/** A one-line plain description of a card, readable where the card face is too small. */
export function cardHelp(id: number): string {
  const c = card(id);
  switch (c.kind) {
    case 'money':
      return `$${c.value}M cash. Bank it to pay debts.`;
    case 'property': {
      const info = COLOUR_INFO[c.colour];
      return `${info.name} property. ${info.setSize} make a full set. Rent ${info.rent.map((r) => `$${r}M`).join(' / ')}.`;
    }
    case 'wild':
      return c.any
        ? 'Rainbow wild: joins any colour set. Has no cash value.'
        : `Wild: counts as ${c.colours.map((x) => COLOUR_INFO[x].name).join(' or ')}. Worth $${c.value}M.`;
    case 'rent':
      return c.any
        ? `Rent (any colour): one player pays rent for one of your sets. Or bank it as $${c.value}M.`
        : `Rent (${c.colours.map((x) => COLOUR_INFO[x].name).join(' / ')}): everyone else pays rent for one of these sets. Or bank it as $${c.value}M.`;
    case 'action': {
      const info = ACTION_INFO[c.action];
      return `${info.name}: ${info.text} Or bank it as $${c.value}M.`;
    }
  }
}

export function CardBack({ size = 'sm', count }: { size?: CardSize; count?: number }) {
  return (
    <div className={`card card-${size} card-back`} title={count !== undefined ? `${count} cards` : undefined}>
      <span className="back-mark">PD</span>
      {count !== undefined && <span className="back-count">{count}</span>}
    </div>
  );
}
