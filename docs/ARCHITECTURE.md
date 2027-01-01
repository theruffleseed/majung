# Architecture

## Shape of the repository

```
apps/
  game-server/        Colyseus 0.18 authoritative server (Node, TypeScript, tsx)
  web/                Next.js 16 / React 19 / Tailwind v4 / React Three Fiber client
packages/
  rulesets/           Versioned Ruleset objects (default: MY_3P_KL_V1)
  mahjong-engine/     Pure deterministic engine: tiles, wall, hands, scoring, claims, game flow
  shared-types/       Wire protocol: lobby views, snapshots, messages, validation helpers
  avatar-system/      Procedural avatar presets, palettes, clip metadata, normalisation
  avatar-physics/     TypeScript port of NatuPy's reduced-order soft-body model (adult-only, optional)
  ui/                 Shared React primitives (tile face SVG)
prisma/schema.prisma   Optional PostgreSQL persistence schema
docs/                 Product, architecture, rules, decisions, networking, avatar, plan, testing
infra/docker/         Dockerfiles, docker-compose, Caddy reverse proxy
```

## Trust boundary

The client is a thin renderer plus input collector. It never evaluates rules, never sees another
player's hand, the wall order, the seed, or another seat's private draw events, and never decides
who may act.

```
browser (web)                          game server (Colyseus room)
-----------                            ---------------------------
room.send("action", {action})  ---->   validate envelope + rate limit
                                       applyAction(gameState, {...action, seat})
                                       engine returns new state + events
room.onMessage("snapshot", s)  <----   toClientState(state, seat) per connected player
```

- `packages/mahjong-engine` is a pure library. `applyAction` clones the state, validates against
  phase/seat/hand, and returns either a new state with the emitted events or a typed failure.
  There is no I/O, no randomness at action time (all randomness comes from the seeded shuffle at
  deal), so `replayGame(config, actions)` reproduces `stateHash` exactly.
- `apps/game-server` owns the only `GameState`. Every seat receives a private `snapshot`
  containing `ClientGameState` built by `toClientState(state, seat)`, the viewer's `choices`
  (self actions, claim option, robbery option), absolute deadlines and the server clock.
- The Colyseus room schema (`MajungRoomState`) holds only lobby presence for matchmaking
  metadata and monitoring. Snapshots travel as per-client messages so no schema delta can leak
  another seat's data.

## Lobby and match lifecycle

```
LOBBY  --host starts when 3 seated, connected, non-host ready-->  PLAYING
PLAYING --hand completes, !matchComplete--> PLAYING (next hand after timer or unanimous ready)
PLAYING --matchComplete--> FINISHED --all connected vote rematch--> PLAYING (fresh match, seat 0 deals)
```

- Room codes are six characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no `0/O/1/I`). The code is
  assigned as the Colyseus `roomId` in `onCreate`, so `joinById(code)` and the WhatsApp invite link
  use the same value. The HTTP probe `GET /rooms/:code` reads room metadata without exposing state.
- Guest identity is a client-generated `playerId` (8–64 URL-safe chars) plus a server-issued
  `resumeKey` returned in `welcome`. The web client stores both locally. A refresh or lost socket
  first tries Colyseus reconnection with the saved reconnection token; if that fails it rejoins
  with `playerId` + `resumeKey`, and the server rebinds the seat if it is offline and rejects
  hijacks (`AUTH_FAILED`, `SEAT_IN_USE`).

## Timers and disconnects

- Server timers run on Colyseus's room clock. Turn, claim window, robbery, and next-hand timers
  are shown to clients as absolute epoch deadlines so the UI counts down without trusting the
  client clock.
- On turn timeout the server auto-wins if the hand is complete, otherwise discards the least
  represented legal non-Fei tile. On claim/robbery timeout it force-passes pending seats. Games
  therefore never stall on a disconnected player; a dropped player can still resume their seat
  when they return.
- A dropped socket is held for 45 seconds (`RECONNECT_GRACE_SECONDS`) via `allowReconnection`.
  After that, lobby seats are freed and host migrates to the next connected seat; seats in a
  running or finished match stay reserved for the same `playerId` + `resumeKey`.

## Persistence

`apps/game-server/src/persistence.ts` defines a small `Persistence` interface. With no
`DATABASE_URL` the server uses `NoopPersistence` and runs entirely in memory. With
`DATABASE_URL` set and a generated Prisma client (`@prisma/client` 6.19, generated from
`prisma/schema.prisma`), `PrismaPersistence` writes rooms, guest sessions, completed hands with
per-player rows, and final match summaries. Writes are fire-and-forget with logged failures so a
database outage never blocks a live hand.

`prisma/migrations/20270101000000_init` is the initial PostgreSQL schema. `pnpm db:generate`
regenerates the client and `pnpm db:migrate` applies migrations. The game-server Docker image
generates the client for x64 and arm64 Debian OpenSSL 3 targets during build and runs
`prisma migrate deploy` before startup when `DATABASE_URL` is set. Local development without a
database needs neither step.

## Testing hooks

`createGameServer({ timerScale })` scales only the server-side timeout durations and exists for
timed integration tests (3% in `tests/timers.test.ts`); production uses the default of 1. The
server timers remain authoritative for every client.

## Packages and build

- All workspace packages are TypeScript source consumed directly (`"exports": "./src/index.ts"`),
  type-checked by `tsc --noEmit`. Tests run with `node --import tsx --test` (see TESTING.md).
- The web app depends on `@maju-ng/{mahjong-engine,rulesets,shared-types,avatar-system,avatar-physics,ui}`.
  `packages/avatar-physics/data` (36 JSON coefficient tables) is copied to `apps/web/public/physics`
  by `scripts/sync-physics-data.mjs` before dev/build so the adult-only physics model is lazy-loaded
  only when a player turns it on.
