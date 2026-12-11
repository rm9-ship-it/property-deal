import { useMemo, useState } from 'react';
import { card, isRainbow, type Action, type PlayerView } from '@property-deal/shared';
import { effectText, money, playerName } from '../game/describe';
import { useApp } from '../store';
import { Card } from './Card';
import { Modal } from './Modal';

/** Shows whichever decision you owe right now: respond, answer a block, pay, or discard. */
export function Prompts({ view, legal }: { view: PlayerView; legal: Action[] }) {
  const [hidden, setHidden] = useState<string | null>(null);
  const p = view.pending;
  const mine = p?.targets.find((t) => t.player === view.you && (t.awaiting === 'target' || t.awaiting === 'pay'));
  const blocks = p && p.actor === view.you ? p.targets.filter((t) => t.awaiting === 'actor') : [];
  const mustDiscard = view.turn.playerId === view.you && view.turn.phase === 'discard';

  // Key identifying the current decision, so "Hide" only hides this one.
  const key = p ? `${view.version}:${mine?.awaiting ?? ''}:${blocks.map((b) => b.player).join(',')}` : mustDiscard ? `discard:${view.turn.number}` : null;
  if (!key) return null;
  if (hidden === key) {
    return (
      <button className="btn btn-primary floating-prompt" onClick={() => setHidden(null)}>
        {mustDiscard ? 'Discard cards' : mine?.awaiting === 'pay' ? 'Pay now' : 'Respond'}
      </button>
    );
  }
  const hide = () => setHidden(key);

  if (mine?.awaiting === 'pay' && p) return <PaymentPicker view={view} legal={legal} onHide={hide} key={key} />;
  if (mine?.awaiting === 'target' && p) return <RespondPrompt view={view} legal={legal} onHide={hide} />;
  if (blocks.length > 0) return <BlockPrompt view={view} legal={legal} onHide={hide} />;
  if (mustDiscard) return <DiscardPicker view={view} onHide={hide} key={key} />;
  return null;
}

function RespondPrompt({ view, legal, onHide }: { view: PlayerView; legal: Action[]; onHide: () => void }) {
  const send = useApp((s) => s.send);
  const busy = useApp((s) => s.busy);
  const p = view.pending!;
  const t = p.targets.find((x) => x.player === view.you)!;
  const canCancel = legal.some((a) => a.type === 'RESPOND' && a.cancel);
  const actor = playerName(view, p.actor);
  const counter = t.cancels > 0;
  return (
    <Modal
      tone="alert"
      title={counter ? `${actor} countered your No Way!` : `${actor} played ${card(p.card).name}`}
      onHide={onHide}
      footer={
        <>
          <button className="btn btn-secondary" disabled={busy} onClick={() => void send({ type: 'RESPOND', cancel: false })}>
            {p.effect.type === 'debt' ? 'Accept and pay' : 'Accept'}
          </button>
          <button
            className="btn btn-danger"
            disabled={busy || !canCancel}
            title={canCancel ? undefined : 'You have no No Way! card'}
            onClick={() => void send({ type: 'RESPOND', cancel: true })}
          >
            ✋ Play No Way!
          </button>
        </>
      }
    >
      <div className="prompt-cards">
        <Card id={p.card} size="md" />
        {p.surges.map((s) => (
          <Card key={s} id={s} size="md" />
        ))}
      </div>
      <p className="question">
        {counter ? 'If you accept, ' : ''}You must {effectText(view, p)}.
      </p>
      {!canCancel && <p className="muted">You have no No Way! card in your hand.</p>}
    </Modal>
  );
}

function BlockPrompt({ view, legal, onHide }: { view: PlayerView; legal: Action[]; onHide: () => void }) {
  const send = useApp((s) => s.send);
  const busy = useApp((s) => s.busy);
  const p = view.pending!;
  const blocks = p.targets.filter((t) => t.awaiting === 'actor');
  return (
    <Modal tone="alert" title={`No Way! against your ${card(p.card).name}`} onHide={onHide}>
      {blocks.map((t) => {
        const canCounter = legal.some((a) => a.type === 'RESPOND' && a.cancel && a.target === t.player);
        return (
          <div key={t.player} className="block-row">
            <p>
              <strong>{playerName(view, t.player)}</strong> played No Way!{t.cancels > 1 ? ` (chain of ${t.cancels})` : ''}.
            </p>
            <div className="row">
              <button className="btn btn-secondary" disabled={busy} onClick={() => void send({ type: 'RESPOND', cancel: false, target: t.player })}>
                Let it go
              </button>
              <button
                className="btn btn-danger"
                disabled={busy || !canCounter}
                title={canCounter ? undefined : 'You have no No Way! card'}
                onClick={() => void send({ type: 'RESPOND', cancel: true, target: t.player })}
              >
                ✋ No Way! back
              </button>
            </div>
          </div>
        );
      })}
    </Modal>
  );
}

function PaymentPicker({ view, legal, onHide }: { view: PlayerView; legal: Action[]; onHide: () => void }) {
  const send = useApp((s) => s.send);
  const busy = useApp((s) => s.busy);
  const p = view.pending!;
  const amount = p.effect.type === 'debt' ? p.effect.amount : 0;
  const me = view.players.find((x) => x.id === view.you)!;
  const rules = view.config.houseRules;
  const suggestion = (legal.find((a) => a.type === 'PAY') as Extract<Action, { type: 'PAY' }> | undefined)?.cards ?? [];
  const [picked, setPicked] = useState<number[]>([]);

  const payable = useMemo(() => {
    const props: { id: number; colour?: string; isBuilding?: boolean; hotelOf?: number }[] = [];
    for (const s of me.sets) {
      for (const c of s.cards) if (!isRainbow(c)) props.push({ id: c, colour: s.colour });
      if (rules.buildingsPayable) {
        if (s.house !== null) props.push({ id: s.house, isBuilding: true, hotelOf: s.hotel ?? undefined });
        if (s.hotel !== null) props.push({ id: s.hotel, isBuilding: true });
      }
    }
    return { bank: me.bank, props };
  }, [me, rules.buildingsPayable]);

  const allIds = [...payable.bank, ...payable.props.map((x) => x.id)];
  const total = picked.reduce((s, c) => s + card(c).value, 0);
  const allTotal = allIds.reduce((s, c) => s + card(c).value, 0);
  const enough = total >= amount || (picked.length === allIds.length && allTotal <= amount);

  const toggle = (id: number) => {
    setPicked((cur) => {
      if (cur.includes(id)) {
        // Un-picking a tower also un-picks nothing else; un-picking a house whose tower is picked keeps both consistent.
        const house = payable.props.find((x) => x.hotelOf === id);
        return cur.filter((c) => c !== id && !(house && c === house.id));
      }
      const entry = payable.props.find((x) => x.id === id);
      // A House can only go together with its Tower.
      if (entry?.hotelOf !== undefined && !cur.includes(entry.hotelOf)) return [...cur, id, entry.hotelOf];
      return [...cur, id];
    });
  };

  return (
    <Modal
      tone="alert"
      title={`Pay ${playerName(view, p.actor)} ${money(amount)}`}
      onHide={onHide}
      footer={
        <>
          <span className={`pay-total ${enough ? 'ok' : ''}`}>
            {money(total)} of {money(amount)}
            {total > amount && <span className="muted"> (no change given)</span>}
          </span>
          <button className="btn btn-ghost" onClick={() => setPicked(suggestion)}>
            Suggest
          </button>
          <button className="btn btn-primary" disabled={busy || !enough} onClick={() => void send({ type: 'PAY', cards: picked })}>
            Pay {money(total)}
          </button>
        </>
      }
    >
      <p className="muted">
        Pick cards from your bank and properties. Cards in your hand can't be used. Properties you give go into {playerName(view, p.actor)}'s
        property area.
      </p>
      <h3 className="picker-label">Bank</h3>
      <div className="picker-row">
        {payable.bank.length === 0 && <span className="muted">Empty</span>}
        {payable.bank.map((id) => (
          <Card key={id} id={id} size="sm" selected={picked.includes(id)} onClick={() => toggle(id)} />
        ))}
      </div>
      <h3 className="picker-label">Properties{rules.buildingsPayable ? ' and buildings' : ''}</h3>
      <div className="picker-row">
        {payable.props.length === 0 && <span className="muted">None</span>}
        {payable.props.map((x) => (
          <Card
            key={x.id}
            id={x.id}
            size="sm"
            as={card(x.id).kind === 'wild' ? (x.colour as never) : undefined}
            selected={picked.includes(x.id)}
            onClick={() => toggle(x.id)}
          />
        ))}
      </div>
      {me.sets.some((s) => s.cards.some(isRainbow)) && <p className="muted">Rainbow wilds have no cash value and can't be used to pay.</p>}
    </Modal>
  );
}

function DiscardPicker({ view, onHide }: { view: PlayerView; onHide: () => void }) {
  const send = useApp((s) => s.send);
  const busy = useApp((s) => s.busy);
  const need = view.hand.length - view.config.handLimit;
  const [picked, setPicked] = useState<number[]>([]);
  const toggle = (id: number) =>
    setPicked((cur) => (cur.includes(id) ? cur.filter((c) => c !== id) : cur.length < need ? [...cur, id] : cur));
  return (
    <Modal
      title={`Discard ${need} card${need === 1 ? '' : 's'}`}
      onHide={onHide}
      footer={
        <button className="btn btn-primary" disabled={busy || picked.length !== need} onClick={() => void send({ type: 'DISCARD', cards: picked })}>
          Discard {picked.length}/{need} and end turn
        </button>
      }
    >
      <p className="muted">You can keep at most {view.config.handLimit} cards at the end of your turn.</p>
      <div className="picker-row wrap">
        {view.hand.map((id) => (
          <Card key={id} id={id} size="sm" selected={picked.includes(id)} onClick={() => toggle(id)} />
        ))}
      </div>
    </Modal>
  );
}
