# Property Deal

A real-time multiplayer property-trading card game for 2–4 players. Each player uses their own device. One player creates a room and shares the code, and the server enforces every rule.

All names, card text and artwork are original. The game uses generic colour groups and makes no reference to any commercial board or card game brand.

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | Pure rules engine and unit tests (`packages/shared`) | **Done**: 120 tests passing, 99% line coverage |
| 2 | Server, rooms/lobby, real-time sync (`packages/server`) | **Done**: 27 tests passing, including a full 4-bot game over real sockets |
| 3 | Playable UI (`packages/client`) | **Done**: React + Vite. Home, lobby, table, every choice dialog, payment picker, response prompts, discard, win screen, phone layout |
| 4 | Polish (animations, sounds, reconnection, log, rematch) | **Done**: cards fly between zones, synthesised sounds with mute, "Your turn" flash, reconnect banner, win screen with standings, deploy files for Render, Fly.io and Docker |

## Requirements

- Node.js 20 or newer (22 LTS recommended). npm comes with it.

## Running locally

```bash
npm install          # installs all workspaces
npm test             # engine + server tests
npm run coverage     # same, with coverage reports (packages/*/coverage/index.html)
npm run typecheck
npm run dev          # game server (:3001) + client with hot reload (:5173). Open http://localhost:5173
npm run build        # build the client into packages/client/dist
npm start            # production: one server on :3001 serving the game AND the built client
```

Set `PORT` (default 3001) and `HOST` (default `0.0.0.0`) to change where the server listens.

### Playing

1. Open http://localhost:5173 (dev) or http://localhost:3001 (after `npm run build && npm start`).
2. Enter a name and **Create a new room**. Share the invite link (`/?room=CODE`) or the 5-character code.
3. Friends open the link, enter a name and **Join**. To test alone, open more tabs: each tab is its own player.
4. The host picks the turn timer and house rules, then presses **Start game**.

**On your turn:** tap a card to see what it can do (for example *Play property*, *Charge rent…*, or *Bank as $3M*). Tap it again to do the first option. Choices that need more input (colour, set, player, property, 2x Rent) open a step-by-step dialog. That dialog only ever offers moves the server will accept. Tap a wild in your property area to move it, which uses a play unless the host has made it free. **End turn** is in the top bar.

**When you're targeted**, a prompt asks you to **Accept** or **Play Say No**. If you owe money, the payment picker shows your bank and properties with a running total against the amount owed. **Suggest** picks the smallest overpayment. **Hide** lets you look at the table first.

**Reconnecting:** refreshing a tab puts you back in your seat. A new tab, or a restarted browser, on the same room link offers **Rejoin as …** for any seat this browser held. It doesn't rejoin automatically, so several tabs in one browser can still be different players.

**Sound and motion:** cards fly between your hand, bank, sets and the discard pile. Sound effects are synthesised in the browser, so there are no audio files. The 🔊 button in the top bar mutes them, and the setting is remembered. If your system has *reduce motion* turned on, cards jump into place instead of flying.

**Connection drops:** a banner shows while the game reconnects. Your seat is kept and you go straight back in. Other players see an *Offline* badge on your area. When the game ends, **Rematch** takes everyone back to the lobby with the same seats.

**Playing against the computer:** on the home page, enter your name and tap **🤖 Play against the computer**. That creates a room with one computer player (Robo Rita) and starts the game straight away. When the game ends, **Play again** starts the next one. In any lobby, the host can also **🤖 Add a computer player**, up to 4 seats in total, and mix them with friends. The host can remove a computer player with its ✕ button.

How the computer plays:
- **It runs on the server** (`chooseBotAction` in `packages/shared/src/bot.ts`), with a short pause before each move so you can follow it.
- **It decides only from what its own seat could see:** its own hand, the table, and other players' bank card counts. It never sees your hand or how much money you have.
- **Its moves go through the same rule checks as yours,** so it can't cheat.
- **Its strategy** is to complete sets and steal ones that would help it, charge the biggest rent it can, keep Say No for big threats, and discard what it values least.

Games against the computer count towards the room score and the head-to-head record like any other game.

**How to play:** the ❓ button in the top bar, and the **How to play** buttons on the home page and in the lobby, open the rules. They cover how to win (3 complete sets of different colours), a turn, paying, the property sets with their rent, every action card, and the house rules chosen for this game. The rules are built from the card catalogue and the room's settings, so they always match the game being played. There is no game log; the line in the middle of the table shows the latest thing that happened.

**Hidden money:** you see your own bank, but for other players only the *number* of cards in their bank. The server leaves other players' bank cards out of each player's view entirely, so the amounts can't be read from the network either. Banking is logged as "put a card in their bank", without the amount. All banks are revealed on the win screen. Rent amounts and payments are still announced, as they are public events.

**Scores:**
- **Room score:** the room counts each player's wins across rematches. It shows in the lobby and on the win screen. It lasts as long as the room, so it's lost if the server restarts (for example when Render's free plan puts it to sleep).
- **Head to head:** each phone also keeps its own all-time record in `localStorage`: your wins and losses against each opponent, matched by name. It shows on the home page and the win screen. When you win, it counts a win against every opponent in that game. When someone else wins, it counts a loss against them only. Each game is counted once, even after a reload.

**On a phone:** the table fits on one portrait screen:
- A one-line top bar, swipeable opponents, small piles, your bank as a fan, and your hand pinned to the bottom.
- Selecting a card shows a plain-text description of it above the buttons. Dialogs open as sheets from the bottom.
- The screen stays on during a game (Screen Wake Lock, where supported).
- Android phones buzz when your turn starts or someone targets you.

**Install as an app:** add it to the home screen for a full-screen app with its own icon:
- **iPhone:** in Safari, tap Share, then **Add to Home Screen**.
- **Android:** in Chrome, tap ⋮, then **Add to Home screen** or **Install app**.

The home-screen app opens at the home page, which offers **Continue your game** for any seat used in the last 24 hours. The icons are drawn by `node scripts/make-icons.mjs`.

To play from phones on your Wi-Fi, run `npm run dev` and open `http://<your-PC's-IP>:5173`. Vite prints the address. Windows may ask you to allow Node through the firewall.

### Debug client

**http://localhost:3001/debug** is a bare-bones test client. It lists every legal move as a button and has a raw JSON intent box. It's useful for checking server behaviour directly. Open it in several tabs. Each tab is a separate player: the debug client stores its seat per tab in `sessionStorage`, so one browser can hold all four players. In the first tab, enter a name and **Create room**. In the others, enter a name and the room code, then **Join**. The host can set the turn timer and a house rule, then **Start game**.

Each tab shows:
- its own hand
- your bank, other players' bank card counts, and every player's property sets
- a list of **legal moves** you can click to send

Payment and discard options in that list are examples only (a suggested payment, and paying everything). To send any other move, use **Send a custom intent**. Refresh a tab to see it reclaim its seat.

To play from another device on your network, open `http://<your-PC's-IP>:3001/debug`.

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
    src/protocol.ts       socket event types + validation of untrusted client input
  server/   Node + Express + Socket.IO; authoritative
    src/store.ts          Room/GameRecord types, RoomStore interface, InMemoryRoomStore
    src/rooms.ts          RoomManager: lobby, seats/tokens, start, intents, timers, rematch, replayGame
    src/server.ts         HTTP + Socket.IO wiring, per-player broadcasts
    public/debug.html     phase-2 test client
  client/   React + Vite + Zustand
    src/store.ts          app state + socket wiring + auto-rejoin
    src/net/seats.ts      seat tokens: this tab (sessionStorage) and all seats (localStorage)
    src/game/choices.ts   narrows the server's legal moves into step-by-step choices
    src/fx/sound.ts       Web Audio sound effects + mute setting
    src/fx/effects.ts     picks a sound by comparing the previous and new view
    src/components/       Card faces, Table, Hand, PlayerArea, SetStack, ChoiceDialog, Prompts, Lobby, Home
Dockerfile, fly.toml, render.yaml   deployment (see Deployment)
```

### Client design

The client never builds a move by itself. The server sends a list of legal moves with every update. `choices.ts` narrows that list one field at a time: action type, colour, set, player, property you take, property you give, 2x Rent cards. Every option shown is therefore one the server will accept, and no rule is duplicated in the UI.

### Server design

- **Authoritative:** clients send only intents (`game:intent { action }`). The server first checks the payload's shape with `parseAction`, which drops unknown fields and rejects anything malformed or server-only such as `TIMEOUT`. It then runs the intent through `applyAction` and pushes each player their own `PlayerView` plus their legal moves. Hands, the deck order, the RNG state and seat tokens are never sent to anyone else.
- **One change at a time per room:** every mutation runs under a per-room lock, so simultaneous responses (for example 3 players answering Party Time at once) are applied in order without races.
- **Event-sourced games:** a `GameRecord` is `seed + config + seats + action log`, with the current state cached. `replayGame(record)` rebuilds the state exactly. To add Redis or a database, implement `RoomStore` (`get`/`set`/`delete`/`codes`). Rooms are plain JSON.
- **Seats and reconnection:** joining gives you a `playerId` (public) and a `token` (secret). Rejoining with the token reclaims the seat, including mid-game. Several tabs can share one seat: a player only counts as disconnected when their last tab closes.

### Socket events

| Client → server (each with an ack `{ ok, error? }`) | |
|---|---|
| `room:create { name }` | → `{ code, playerId, token }` |
| `room:join { code, name?, token? }` | With a token: reclaim your seat. Without: take a new seat (lobby only, max 4, unique names). |
| `room:leave {}` | Lobby or finished games only |
| `room:settings { turnTimerSec?, houseRules? }` | Host only, not mid-game |
| `room:addBot {}` / `room:removeBot { playerId }` | Host only, lobby only: add or remove a computer player |
| `game:start {}` | Host only, 2–4 players (computer players count). The seating order is shuffled. |
| `game:intent { action }` | Any move: see `Action` in `packages/shared/src/types.ts` |
| `game:rematch {}` | After a win, anyone can return the room to the lobby. The host then starts again. |

| Server → client | |
|---|---|
| `room:state` | Seats (names, connected), host, settings, status, current timer deadline |
| `game:update` | `{ view: PlayerView, legal: Action[] }` personalised for you |
| `room:closed { reason }` | You left, or your lobby seat expired |

### Engine contract

- `createGame(seed, seats, config)` shuffles with the seed, deals 5 cards each, and the first player draws 2.
- `applyAction(state, action, actorId)` never mutates its input. It returns a new state with `version + 1`, or an error message for any illegal intent. The server is the only caller and passes through only what a client *intends*. The engine checks everything else.
- The RNG state is stored in `GameState`, so a game is fully reproducible from `seed + list of actions`. The server will store games as an event log. That makes a Redis or database store easy to add later.
- A win check runs after every action, including on the receiving side of a payment, a steal or swap, and a wild being moved.

## Card names

| Card | Count | Value | Effect |
|---|---|---|---|
| Deal Break | 2 | $5M | Take a complete set (with buildings) from any player |
| Say No | 3 | $4M | Cancel an action against you; can be countered by another Say No |
| Steal | 3 | $3M | Take one property not in a complete set |
| Swap | 3 | $3M | Swap one of your properties for another player's (neither from a complete set) |
| Collections | 3 | $3M | One chosen player pays you $5M |
| Party Time | 3 | $2M | Every other player pays you $2M |
| Pickup 2 | 10 | $1M | Draw 2 cards |
| House | 3 | $3M | +$3M rent on a complete set (not Train or Utility) |
| Big House | 2 | $4M | +$4M rent on a complete set (a hotel). By default it doesn't need a House first (house rule `bigHouseWithoutHouse`). |
| 2x Rent | 2 | $1M | Played with a rent card to double it (uses a play) |
| Rent (two colours) | 10 | $1M | Charge **all** other players for one of your sets in either colour |
| Rent (any colour) | 3 | $3M | Charge **one** player for any one of your sets |
| Rainbow Wild | 2 | — | Any colour; no cash value; can't be used to pay |

Colour groups: Brown, Sky, Pink, Orange, Red, Yellow, Green, Navy, Train (4-card set), Utility.

Property names are streets and Metrolink stops in Whitefield and Prestwich, Manchester. They are set in `PROPERTY_NAMES` in `packages/shared/src/cards.ts`.

| Colour | Properties |
|---|---|
| Brown | Hilton Lane, Whittaker Lane |
| Sky | Heywood Road, Simister Lane, Butterstile Lane |
| Pink | Ribble Drive, Moss Lane, Pinfold Lane |
| Orange | Thatch Leach Lane, Higher Lane, Victoria Avenue |
| Red | Scholes Lane, Rectory Lane, Church Lane |
| Yellow | Bury Old Road, Radcliffe New Road, Stanley Road |
| Green | Sandgate Road, Old Hall Lane, Ringley Road |
| Navy | Bury New Road, Ferndale Avenue |
| Train | Prestwich, Heaton Park, Besses o’ th’ Barn, Whitefield |
| Utility | Heaton Park Reservoir, Whitefield Electric |

## Rules interpretations and house rules

Wherever the rules were ambiguous, the choice is a setting in `HouseRules` (`packages/shared/src/config.ts`). The host can change these in the lobby (phase 2). **Defaults are in bold.**

| Setting | Options | Meaning |
|---|---|---|
| `orphanBuildings` | **`bank`** / `discard` / `keep` | What happens to a House/Big House on a set that is no longer complete (after a steal, a payment, or a wild being moved away). `keep` leaves the building on the set, but it adds no rent until the set is complete again. If the set empties completely, the building always goes to the owner's bank. |
| `buildingsPayable` | **`true`** / `false` | Houses and Big Houses on the table can be used to pay debts. They go to the receiver's **bank** as money. A House can't be paid while its Big House stays behind. |
| `cancelOnOwnTurnCostsPlay` | **`false`** / `true` | Whether the active player's counter-Say No uses one of their 3 plays. |
| `rainbowOnlySets` | **`false`** / `true` | Whether a set made only of Rainbow wilds counts as complete, and whether rent can be charged on it. |
| `maxRentSurges` | 0 / 1 / **2** | How many 2x Rent cards can stack on one rent card (×2, ×4). Each one uses a play. |
| `wildMoveCostsPlay` | **`true`** / `false` | Whether moving a wild or Rainbow card between your own sets uses one of your 3 plays. |
| `bigHouseWithoutHouse` | **`true`** / `false` | Whether a Big House can go on a complete set before (or without) a House. A House can still be added under it later. With `false`, a House must come first. |

The engine also handles these points in a fixed way (they are not settings):

1. **Extra properties** beyond a full set start a new set of the same colour. Incomplete sets of the same colour are always merged automatically.
2. **Cards arriving without a choice** (payment, Steal, Swap, Deal Break) go into the receiver's property area. A wild is placed in the colour where it gets closest to completing a set. Its owner can move it later on their own turn.
3. **Moving wilds** uses one of your 3 plays (house rule `wildMoveCostsPlay`; the host can make it free). You can only do it on your own turn, in the play phase, and while no response is pending.
4. **Paying:** the debtor chooses the cards. Cards in hand never count, and no change is given. If the debtor's table total is at or below the amount owed, everything is taken automatically. If they have nothing, the debt is cancelled at once. This happens without asking about Say No, so nothing about their hand is revealed.
5. **Multi-target actions** (Party Time, two-colour rent) give each target their own Say No chain and their own payment. Responses can arrive in any order. The active player can't make other plays until every target has resolved.
6. **Say No chains:** odd chain length means the action is cancelled, even means it goes through. A chain can be any length.
7. **Rent** can only be charged on a set you own in one of the card's colours.
8. **Timer expiry (when a timer is set):** ends the turn and discards the newest cards down to 7. While responses are pending, everyone still deciding accepts, and debtors pay automatically with the smallest possible overpayment (bank cards before properties).
9. **Empty deck:** the discard pile is shuffled to form a new deck. If both are empty, players draw what's available.
10. **Simultaneous wins** (for example after a swap) are checked starting with the active player.

Room and session behaviour:

11. **Turn timer** (host setting: off / 60 / 90 / 120 s). The clock starts at the beginning of each turn. While players are deciding how to respond, the turn clock pauses and a **response clock** of the same length runs instead. It restarts after every response. When it runs out, everyone still deciding accepts, and debtors pay automatically. The turn clock then resumes with its remaining time, but never less than 10 s.
12. **Disconnected players:** a player who drops mid-game keeps their seat and can rejoin with their token. Without a turn timer, the game waits for them. With a timer, their turns time out normally. In the lobby, a disconnected player's seat is released after 60 s. Rooms where nobody has been connected for 30 minutes are deleted.
13. **Host:** whoever creates the room. If the host leaves the lobby, the next connected player becomes host. Players can't leave a game in progress; they just close the tab.
14. **Rematch** returns everyone to the lobby with the same seats and settings. The host can change settings, players can join or leave, and then the host starts the next game.

## Testing

`packages/server/src/__tests__/` contains:

- `rooms.test.ts`: the room manager with a fake clock. Covers codes, names, capacity, tokens, host-only actions, leaving and host hand-over, lobby seat expiry, idle-room sweeping, replaying the action log, the turn timer (expiry, pausing for responses, resuming, stale timers) and rematch.
- `bots.test.ts`: computer players. Covers adding and removing them (host only, lobby only, distinct names), a human and a computer playing a whole game, two computers finishing a game, the move delay, and rooms with only computers left being closed and swept.
- `socket.test.ts`: a real server with `socket.io-client`s. Covers joining and leaving, hidden information (no other hands, deck or tokens in any message), malformed, illegal and out-of-turn intents, reconnecting by token, two tabs on one seat, timer expiry, and **four bots playing a complete game to a winner, then a rematch**.

`packages/client/src/game/choices.test.ts` covers turning legal moves into choices. `packages/client/src/fx/effects.test.ts` covers picking the right sound for each change: win, loss, your turn, being targeted, Say No, payment, steal, bank, place and draw.

`packages/shared/src/__tests__/` contains (plus `protocol.test.ts` for input validation):

- `catalogue.test.ts`: the deck composition (106 cards, counts, values, rent tables) and the RNG
- `turn.test.ts`: dealing, draw 2 / draw 5, the 3-play limit, ending early, discarding to 7, reshuffle, timeouts, immutability
- `properties.test.ts`: banking, placing properties and wilds, overfull sets, moving wilds (completing and breaking sets), the rent table
- `rent.test.ts`: two-colour and any-colour rent, 2x Rent ×2 and ×4, limits, rent only on owned colours, Rainbow-only sets
- `actions.test.ts`: every action card
- `payment.test.ts`: choosing cards, underpaying and overpaying, paying with nothing, Rainbow wilds, buildings, auto-suggested payment
- `noway.test.ts`: chains of 1–4, house rules, multi-target debts resolved independently, timeouts
- `win-and-buildings.test.ts`: wins mid-turn, on receiving payment, on a wild move, by a non-active player; orphaned buildings under each house rule
- `view.test.ts`: hidden information
- `bot.test.ts`: the computer player makes only legal moves and finishes games, beats a random player, completes sets, says no to a Deal Break, keeps its best cards when discarding, and only ever sees its own view
- `fuzz.test.ts`: 500 seeded random games plus each house-rule variant. It checks card conservation and set invariants after every step, and that `legalActions` never offers an illegal move.

## Deployment

The game deploys as **one Node service**: the server handles HTTP and Socket.IO (WebSockets) and also serves the built client. Any host that runs Node 20+ (or a Docker image) and allows WebSockets will work.

**Important: run exactly one instance.** Rooms are kept in memory, so a second instance wouldn't see the first one's rooms, and a restart or redeploy ends any games in progress. To scale out later, implement `RoomStore` on Redis and add the Socket.IO Redis adapter.

The server reads two environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3001` (`8080` in the Docker image) | Port to listen on. Render and Fly set it for you. |
| `HOST` | `0.0.0.0` | Interface to bind. |

Health check: `GET /health` returns `{"ok":true}`.

### Render

The repository includes a Render Blueprint, `render.yaml`.

1. Push the repository to GitHub or GitLab.
2. In Render: **New + → Blueprint**, pick the repository, and apply. Render runs `npm ci && npm run build`, then `npm start`.
3. Open the service URL, for example `https://property-deal.onrender.com`, and share room links from there.

The blueprint uses the **free** plan, which sleeps after about 15 idle minutes. The first visit after that takes around 30 s, and sleeping clears any open rooms. Change `plan` to `starter` if you want it always on.

To set it up by hand instead: create a **Web Service** with runtime Node, build command `npm ci && npm run build`, start command `npm start`, health check path `/health`, environment variable `NODE_VERSION=22`, and one instance.

### Fly.io

The repository includes a `Dockerfile` and `fly.toml`.

```bash
fly auth login
fly launch --no-deploy --copy-config   # choose a unique app name and a region; keep the settings from fly.toml
fly deploy --ha=false                  # --ha=false: one machine, because rooms live in memory
fly open
```

`fly.toml` stops the machine when nobody is connected (an open game keeps a WebSocket open, so it isn't stopped mid-game) and starts it again on the next visit. To keep it always on, set `min_machines_running = 1`.

### Docker (any host)

```bash
docker build -t property-deal .
docker run --rm -p 8080:8080 property-deal    # → http://localhost:8080
```

The image is a two-stage `node:22-alpine` build. It runs as the unprivileged `node` user, includes a health check, and starts Node directly, so a stop signal shuts the server down cleanly.

### Without Docker

On any machine with Node 20+:

```bash
npm ci
npm run build
PORT=8080 npm start
```

Put it behind a reverse proxy with TLS (Caddy, nginx) that forwards WebSocket upgrades for `/socket.io/`.
