# Property Deal

A real-time multiplayer property-trading card game for 2–4 players. Each player uses their own device. One player creates a room and shares the code, and the server enforces every rule.

All names, card text and artwork are original. The game uses generic colour groups and makes no reference to any commercial board or card game brand.

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | Pure rules engine and unit tests (`packages/shared`) | **Done**: 114 tests passing, 99% line coverage |
| 2 | Server, rooms/lobby, real-time sync | Not started |
| 3 | Playable UI | Not started |
| 4 | Polish (animations, sounds, reconnection, log, rematch) | Not started |

## Requirements

- Node.js 20 or newer (22 LTS recommended). npm comes with it.

## Running locally

```bash
npm install          # installs all workspaces
npm test             # engine unit tests + fuzz test
npm run coverage     # same, with a coverage report (packages/shared/coverage/index.html)
npm run typecheck
```

Phase 2 will add `npm run dev` to start the server and client together.

## Repository layout

```
packages/
  shared/   rules engine: pure, deterministic, no dependencies
    src/cards.ts          the 106-card catalogue
    src/config.ts         house rules and defaults
    src/rng.ts            seedable shuffle (mulberry32)
    src/types.ts          GameState, Action (intents), PlayerView
    src/engine/apply.ts   applyAction(state, action, actorId) -> { ok, state } | { ok: false, error }
    src/engine/legal.ts   legalActions(state, playerId)
    src/engine/view.ts    getPlayerView(state, playerId): hides other hands and the deck
  server/   (phase 2) Node + Express + Socket.IO; authoritative
  client/   (phase 3) React + Vite
```

### Engine contract

- `createGame(seed, seats, config)` shuffles with the seed, deals 5 cards each, and the first player draws 2.
- `applyAction(state, action, actorId)` never mutates its input. It returns a new state with `version + 1`, or an error message for any illegal intent. The server is the only caller and passes through only what a client *intends*. The engine checks everything else.
- The RNG state is stored in `GameState`, so a game is fully reproducible from `seed + list of actions`. The server will store games as an event log. That makes a Redis or database store easy to add later.
- A win check runs after every action, including on the receiving side of a payment, a steal or swap, and a wild being moved.

## Card names

| Card | Count | Value | Effect |
|---|---|---|---|
| Hostile Takeover | 2 | $5M | Take a complete set (with buildings) from any player |
| No Way! | 3 | $4M | Cancel an action against you; can be countered by another No Way! |
| Swipe | 3 | $3M | Take one property not in a complete set |
| Swap Meet | 3 | $3M | Swap one of your properties for another player's (neither from a complete set) |
| Collections | 3 | $3M | One chosen player pays you $5M |
| Party Time | 3 | $2M | Every other player pays you $2M |
| Payday | 10 | $1M | Draw 2 cards |
| House | 3 | $3M | +$3M rent on a complete set (not Transit or Utility) |
| Tower | 2 | $4M | +$4M rent on a complete set that has a House |
| Rent Surge | 2 | $1M | Played with a rent card to double it (uses a play) |
| Rent (two colours) | 10 | $1M | Charge **all** other players for one of your sets in either colour |
| Rent (any colour) | 3 | $3M | Charge **one** player for any one of your sets |
| Rainbow Wild | 2 | — | Any colour; no cash value; can't be used to pay |

Colour groups: Brown, Sky, Pink, Orange, Red, Yellow, Green, Navy, Transit (4-card set), Utility.

## Rules interpretations and house rules

Wherever the rules were ambiguous, the choice is a setting in `HouseRules` (`packages/shared/src/config.ts`). The host can change these in the lobby (phase 2). **Defaults are in bold.**

| Setting | Options | Meaning |
|---|---|---|
| `orphanBuildings` | **`bank`** / `discard` / `keep` | What happens to a House/Tower on a set that is no longer complete (after a steal, a payment, or a wild being moved away). `keep` leaves the building on the set, but it adds no rent until the set is complete again. If the set empties completely, the building always goes to the owner's bank. |
| `buildingsPayable` | **`true`** / `false` | Houses and Towers on the table can be used to pay debts. They go to the receiver's **bank** as money. A House can't be paid while its Tower stays behind. |
| `cancelOnOwnTurnCostsPlay` | **`false`** / `true` | Whether the active player's counter-No Way! uses one of their 3 plays. |
| `rainbowOnlySets` | **`false`** / `true` | Whether a set made only of Rainbow wilds counts as complete, and whether rent can be charged on it. |
| `maxRentSurges` | 0 / 1 / **2** | How many Rent Surges can stack on one rent card (×2, ×4). Each one uses a play. |

The engine also handles these points in a fixed way (they are not settings):

1. **Extra properties** beyond a full set start a new set of the same colour. Incomplete sets of the same colour are always merged automatically.
2. **Cards arriving without a choice** (payment, Swipe, Swap Meet, Hostile Takeover) go into the receiver's property area. A wild is placed in the colour where it gets closest to completing a set. Its owner can move it for free during their own turn.
3. **Moving wilds** is free. You can only do it on your own turn, in the play phase, and while no response is pending.
4. **Paying:** the debtor chooses the cards. Cards in hand never count, and no change is given. If the debtor's table total is at or below the amount owed, everything is taken automatically. If they have nothing, the debt is cancelled at once. This happens without asking about No Way!, so nothing about their hand is revealed.
5. **Multi-target actions** (Party Time, two-colour rent) give each target their own No Way! chain and their own payment. Responses can arrive in any order. The active player can't make other plays until every target has resolved.
6. **No Way! chains:** odd chain length means the action is cancelled, even means it goes through. A chain can be any length.
7. **Rent** can only be charged on a set you own in one of the card's colours.
8. **Timer expiry (when a timer is set):** ends the turn and discards the newest cards down to 7. While responses are pending, everyone still deciding accepts, and debtors pay automatically with the smallest possible overpayment (bank cards before properties).
9. **Empty deck:** the discard pile is shuffled to form a new deck. If both are empty, players draw what's available.
10. **Simultaneous wins** (for example after a swap) are checked starting with the active player.

## Testing

`packages/shared/src/__tests__/` contains:

- `catalogue.test.ts`: the deck composition (106 cards, counts, values, rent tables) and the RNG
- `turn.test.ts`: dealing, draw 2 / draw 5, the 3-play limit, ending early, discarding to 7, reshuffle, timeouts, immutability
- `properties.test.ts`: banking, placing properties and wilds, overfull sets, moving wilds (completing and breaking sets), the rent table
- `rent.test.ts`: two-colour and any-colour rent, Rent Surge ×2 and ×4, limits, rent only on owned colours, Rainbow-only sets
- `actions.test.ts`: every action card
- `payment.test.ts`: choosing cards, underpaying and overpaying, paying with nothing, Rainbow wilds, buildings, auto-suggested payment
- `noway.test.ts`: chains of 1–4, house rules, multi-target debts resolved independently, timeouts
- `win-and-buildings.test.ts`: wins mid-turn, on receiving payment, on a wild move, by a non-active player; orphaned buildings under each house rule
- `view.test.ts`: hidden information
- `fuzz.test.ts`: 500 seeded random games plus each house-rule variant. It checks card conservation and set invariants after every step, and that `legalActions` never offers an illegal move.

## Deployment

The plan is for a single Node service, where the server also serves the built client. The full Render and Fly.io instructions will be added in phases 2 and 4.
