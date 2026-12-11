import { ACTION_INFO, COLOUR_INFO, COLOURS, HOTEL_RENT, HOUSE_RENT, type ActionKind, type GameConfig } from '@property-deal/shared';
import { textOn } from '../game/describe';
import { Modal } from './Modal';

/** Display order for action cards in the rules. */
const ACTIONS: ActionKind[] = ['steal_set', 'steal_one', 'swap', 'collect', 'party', 'cancel', 'draw2', 'double_rent', 'house', 'hotel'];

/**
 * "How to play": the goal, a turn, paying, and every card. Built from the real card
 * catalogue and this room's house rules, so it always matches the game being played.
 */
export function Rules({ config, onClose }: { config: GameConfig; onClose: () => void }) {
  const r = config.houseRules;
  return (
    <Modal title="How to play" onClose={onClose}>
      <div className="rules">
        <section className="rules-win">
          <h3>🏆 How to win</h3>
          <p>
            Be the first to collect <strong>{config.setsToWin} complete property sets</strong>, each a <strong>different colour</strong>. You win
            the moment you have them, even in the middle of someone else&rsquo;s turn (for example, when a payment or a swap completes a set).
          </p>
          <p className="muted small">
            A set is complete when it has as many cards as its colour needs (see the table below). Two complete sets of the same colour only
            count once.
          </p>
        </section>

        <section>
          <h3>Your turn</h3>
          <ol>
            <li>
              Draw <strong>{config.drawPerTurn} cards</strong> (or {config.drawWhenEmpty} if your hand is empty).
            </li>
            <li>
              Play up to <strong>{config.playsPerTurn} cards</strong>. Each of these uses a play:
              <ul>
                <li>Put a money or action card in your bank, where it counts as money.</li>
                <li>Put a property down in front of you.</li>
                <li>Play an action or rent card.</li>
                {r.wildMoveCostsPlay && <li>Move a wild or Rainbow card between your own sets.</li>}
              </ul>
            </li>
            <li>
              Press <strong>End turn</strong>. If you have more than {config.handLimit} cards, discard down to {config.handLimit}.
            </li>
          </ol>
        </section>

        <section>
          <h3>Paying</h3>
          <p>
            When you owe money, you choose what to hand over from your <strong>bank and your properties</strong>. Cards in your hand don&rsquo;t
            count, and there is no change. If you can&rsquo;t cover the full amount, you give everything you have on the table. Properties you
            pay with go into the other player&rsquo;s property area. Rainbow cards have no value and can&rsquo;t be used to pay.
          </p>
          <p className="muted small">Other players can see how many cards are in your bank, but not how much money they add up to.</p>
        </section>

        <section>
          <h3>Property sets</h3>
          <table className="rules-table">
            <thead>
              <tr>
                <th>Colour</th>
                <th>Full set</th>
                <th>Rent (by cards owned)</th>
              </tr>
            </thead>
            <tbody>
              {COLOURS.map((c) => {
                const info = COLOUR_INFO[c];
                return (
                  <tr key={c}>
                    <td>
                      <span className="swatch rules-swatch" style={{ background: info.hex, color: textOn(info.hex) }}>
                        {info.name}
                      </span>
                    </td>
                    <td>{info.setSize} cards</td>
                    <td>{info.rent.map((x) => `$${x}M`).join(' · ')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="muted small">
            A House adds ${HOUSE_RENT}M and a Big House ${HOTEL_RENT}M to a complete set&rsquo;s rent (not on Train or Utility).
            {r.bigHouseWithoutHouse ? ' A Big House can go down with or without a House.' : ' A Big House needs a House on the set first.'} Wild cards
            count as either of their colours; Rainbow cards count as any colour.
          </p>
        </section>

        <section>
          <h3>Action cards</h3>
          <ul className="rules-cards">
            {ACTIONS.map((a) => (
              <li key={a}>
                <strong>{ACTION_INFO[a].name}</strong> <span className="muted">(${ACTION_INFO[a].value}M)</span>: {ACTION_INFO[a].text}
              </li>
            ))}
            <li>
              <strong>Rent</strong>: two-colour rent cards charge <strong>every other player</strong> the rent for one of your sets in either
              colour. Any-colour rent charges <strong>one player</strong> of your choice.
            </li>
          </ul>
          <p className="muted small">
            When someone plays an action against you, you can answer with <strong>Say No</strong> to cancel it. They can Say No back, and so on.
            Any action card can also be banked as money instead of being played.
          </p>
        </section>

        <section>
          <h3>House rules in this game</h3>
          <ul className="rules-house">
            <li>Moving a wild or Rainbow: {r.wildMoveCostsPlay ? 'uses a play' : 'free'}.</li>
            <li>Say No on your own turn: {r.cancelOnOwnTurnCostsPlay ? 'uses a play' : 'free'}.</li>
            <li>
              {r.maxRentSurges === 0
                ? '2x Rent cards can’t be played (bank them instead).'
                : `Up to ${r.maxRentSurges} 2x Rent card${r.maxRentSurges === 1 ? '' : 's'} on one rent card.`}
            </li>
            <li>
              A House or Big House on a set that stops being complete{' '}
              {r.orphanBuildings === 'bank' ? 'goes to its owner’s bank' : r.orphanBuildings === 'discard' ? 'is discarded' : 'stays on the set'}.
            </li>
            <li>Big House before a House: {r.bigHouseWithoutHouse ? 'allowed' : 'not allowed (House first)'}.</li>
            <li>Paying with buildings: {r.buildingsPayable ? 'allowed' : 'not allowed'}.</li>
            <li>A set of only Rainbow cards {r.rainbowOnlySets ? 'counts' : 'doesn’t count'} as complete.</li>
          </ul>
          <p className="muted small">The host can change these in the lobby before a game starts.</p>
        </section>
      </div>
    </Modal>
  );
}
