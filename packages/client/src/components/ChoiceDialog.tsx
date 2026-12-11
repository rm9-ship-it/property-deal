import { useState } from 'react';
import { card, COLOUR_INFO, type Action, type Colour, type PlayerView } from '@property-deal/shared';
import { nextStep, type Chosen, type Field, type FieldValue } from '../game/choices';
import { bankCards, colourName, findSet, money, ownerOfCard, playerName, setRent, textOn } from '../game/describe';
import { useApp } from '../store';
import { Card } from './Card';
import { Modal } from './Modal';

const QUESTIONS: Record<Field, string> = {
  type: 'What do you want to do?',
  colour: 'Which colour?',
  setId: 'Which set?',
  target: 'Which player?',
  targetCard: 'Which property do you want?',
  giveCard: 'Which of your properties do you give?',
  surges: 'Add 2x Rent?',
};

/** Step-by-step choice built from the legal moves: colour, set, player, card, surges. */
export function ChoiceDialog({ view }: { view: PlayerView }) {
  const choice = useApp((s) => s.choice);
  const openChoice = useApp((s) => s.openChoice);
  const send = useApp((s) => s.send);
  const busy = useApp((s) => s.busy);
  const [chosen, setChosen] = useState<Chosen>({});
  if (!choice) return null;

  const step = nextStep(choice.candidates, chosen);
  const close = () => {
    setChosen({});
    openChoice(null);
  };
  const pick = (field: Field, value: FieldValue) => {
    const next = { ...chosen, [field]: value };
    const s = nextStep(choice.candidates, next);
    if (s.action) {
      setChosen({});
      void send(s.action);
    } else {
      setChosen(next);
    }
  };
  const history = Object.keys(chosen).length;

  return (
    <Modal
      title={choice.title}
      onClose={close}
      footer={
        history > 0 && (
          <button className="btn btn-ghost" onClick={() => setChosen({})}>
            ← Start over
          </button>
        )
      }
    >
      {step.action && (
        <>
          <p className="question">{actionSummary(view, step.action)}</p>
          <div className="options">
            <button className="btn btn-primary" disabled={busy} onClick={() => void send(step.action!)}>
              Confirm
            </button>
          </div>
        </>
      )}
      {step.field && step.options && (
        <>
          <p className="question">{QUESTIONS[step.field]}</p>
          <div className={`options options-${step.field}`}>
            {step.options.map((value) => (
              <button key={String(value)} className="option" disabled={busy} onClick={() => pick(step.field!, value)}>
                <OptionLabel view={view} field={step.field!} value={value} chosen={chosen} remaining={step.remaining} />
              </button>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}

/** One-line description of a fully chosen action, for the confirm step. */
function actionSummary(view: PlayerView, a: Action): string {
  switch (a.type) {
    case 'MOVE_WILD':
      return `Move ${card(a.card).name} to ${colourName(a.colour)}? ${view.config.houseRules.wildMoveCostsPlay ? '(Uses one of your plays.)' : "(Free, doesn't use a play.)"}`;
    case 'PLAY_PROPERTY':
      return `Play ${card(a.card).name} as ${colourName(a.colour)}?`;
    case 'PLAY_BANK':
      return `Bank ${card(a.card).name} as ${money(card(a.card).value)}?`;
    case 'PLAY_RENT': {
      const found = findSet(view, a.setId);
      return `Charge rent for your ${found ? colourName(found.set.colour) : ''} set${a.target ? ` to ${playerName(view, a.target)}` : ''}?`;
    }
    case 'PLAY_ACTION':
      return `Play ${card(a.card).name}${a.target ? ` on ${playerName(view, a.target)}` : ''}?`;
    default:
      return 'Confirm?';
  }
}

function OptionLabel({
  view,
  field,
  value,
  chosen,
  remaining,
}: {
  view: PlayerView;
  field: Field;
  value: FieldValue;
  chosen: Chosen;
  remaining: Action[];
}) {
  switch (field) {
    case 'colour': {
      const info = COLOUR_INFO[value as Colour];
      return (
        <span className="swatch" style={{ background: info.hex, color: textOn(info.hex) }}>
          {info.name}
        </span>
      );
    }
    case 'setId': {
      if (value === undefined) return <span>Wherever it fits best</span>;
      const found = findSet(view, value as string);
      if (!found) return <span>{String(value)}</span>;
      const owner = found.owner.id === view.you ? 'Your' : `${found.owner.name}'s`;
      return (
        <span className="option-set">
          <span className="swatch" style={{ background: COLOUR_INFO[found.set.colour].hex, color: textOn(COLOUR_INFO[found.set.colour].hex) }}>
            {owner} {colourName(found.set.colour)}
          </span>
          <span className="mini-cards">
            {found.set.cards.map((c) => (
              <Card key={c} id={c} size="xs" as={card(c).kind === 'wild' ? found.set.colour : undefined} />
            ))}
          </span>
          <span className="muted">Rent {money(setRent(view, found.set))}</span>
        </span>
      );
    }
    case 'target': {
      const p = view.players.find((x) => x.id === value);
      return (
        <span className="option-player">
          <strong>{playerName(view, value as string)}</strong>
          {p && (
            <span className="muted">
              {bankCards(p.bankCount)} in bank · {p.sets.length} set{p.sets.length === 1 ? '' : 's'}
            </span>
          )}
        </span>
      );
    }
    case 'targetCard':
    case 'giveCard': {
      const owner = ownerOfCard(view, value as number);
      const set = owner?.sets.find((s) => s.cards.includes(value as number));
      return (
        <span className="option-card">
          <Card id={value as number} size="sm" as={card(value as number).kind === 'wild' ? set?.colour : undefined} />
          {owner && field === 'targetCard' && <span className="muted">from {playerName(view, owner.id)}</span>}
        </span>
      );
    }
    case 'surges': {
      const n = value as number;
      // The set may have been fixed automatically (only one option), so read it from the remaining actions.
      const setId = (chosen.setId as string | undefined) ?? (remaining[0] && 'setId' in remaining[0] ? remaining[0].setId : undefined);
      const found = setId ? findSet(view, setId) : null;
      const base = found ? setRent(view, found.set) : 0;
      return (
        <span className="option-player">
          <strong>{n === 0 ? 'No 2x Rent' : `${n === 1 ? 'One' : 'Two'} 2x Rent card${n > 1 ? 's' : ''} (×${2 ** n})`}</strong>
          {found && <span className="muted">charge {money(base * 2 ** n)}{n > 0 ? ` · uses ${n} more play${n > 1 ? 's' : ''}` : ''}</span>}
        </span>
      );
    }
    case 'type':
    default:
      return <span>{String(value)}</span>;
  }
}
