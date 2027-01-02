# Testing

## How to run

Workspace scripts (from the repository root):

```bash
pnpm test          # every package's test script
pnpm typecheck     # tsc --noEmit in every package
```

The packages use Node's built-in test runner with `tsx`:

```bash
# engine (34 tests)
pnpm --filter @maju-ng/mahjong-engine test

# ruleset invariants (6 tests)
pnpm --filter @maju-ng/rulesets test

# NatuPy parity and safety (49 tests)
pnpm --filter @maju-ng/avatar-physics test

# avatar presets, config migration/validation, model compatibility and randomisation (11 tests)
pnpm --filter @maju-ng/avatar-system test

# shared protocol helpers (4 tests)
pnpm --filter @maju-ng/shared-types test

# tile helpers (4 tests)
pnpm --filter @maju-ng/ui test

# server integration with real Colyseus SDK clients (12), persistence (6),
# timed timeout tests (4), unified HTTP (1) and concurrent soak/load (1);
# plus optional Prisma integration (2; skipped unless
# RUN_PRISMA_TESTS=1 + DATABASE_URL)
pnpm --filter @maju-ng/game-server test

# web helpers, render/presentation smoke tests and live connection test (73 tests)
pnpm --filter @maju-ng/web test
```

All packages use Node's built-in test runner with `tsx`. Vitest is not used for these packages.
On the development machine (Android aarch64 under PRoot, Node 26) Vitest fails at startup because
the native `@rolldown/binding-android-arm64` / `@rollup/rollup-android-arm64` binaries are
unavailable; `node --import tsx --test` runs without native bindings.

## What is covered

### Engine (`packages/mahjong-engine/tests`)

- `core.test.ts`: tile inventory (84 tiles), seeded shuffle determinism, hand decomposition,
  special hands, fan evaluation, Fei rules, bombs, minimum fan and paid cap, settlement maths,
  dangerous bomb discard, robberies, claim tie-breaking.
- `game-flow.test.ts`: full-match simulation with a deterministic policy, `replayGame` producing
  an identical `stateHash`, dealer rotation and match completion, hidden-information checks on
  `toClientState` (no other hands, no wall, no seed, sanitised draw events).

### Avatar physics (`packages/avatar-physics/tests/parity.test.ts`)

- 36 coefficient tables (9 volumes × 4 conditions) against NatuPy's Python golden fixtures,
  sampled every 20 frames over 160 steps, tolerance `1e-6` mm.
- Adult confirmation guard, volume/condition validation and aliases, standing-still rest,
  left/right mirror symmetry, reset repeatability, bounded response to violent input, tuning
  limits, monotonic sway response to softness/damping, jump-free tuning, and `driveFromPoses`
  rest/loop/validation cases.

### Server (`apps/game-server/tests/server.test.ts`)

Boots a real `Server` + `WebSocketTransport` on an ephemeral port and drives it with
`@colyseus/sdk` clients:

- room code format, HTTP `/health` and `/rooms/:code`
- bad join payload, three seats, fourth player rejected
- host-only settings, ready checks, profile sanitisation
- match start, private snapshots (other hands absent, no seed/wall internals)
- out-of-turn rejection with request id
- full hand played to settlement by three bots, persisted hand record, zero-sum scores,
  no seed leakage in any snapshot
- unanimous next-hand start
- quick/text chat sanitisation and reactions, invalid payloads rejected
- three consecutive transparent socket drops with SDK auto-reconnect (seat, lobby presence and
  hand number survive each cycle)
- resume by `playerId` + `resumeKey` (wrong key rejected, connected seat protected with
  `SEAT_IN_USE`, offline seat taken over)

### Soak/load (`apps/game-server/tests/soak.test.ts`, `apps/game-server/scripts/soak-load.ts`)

- Concurrent three-client rooms play two hands each through real WebSocket SDK clients, with a
  transparent guest reconnect during the run, sanitised snapshot checks, zero-sum score checks and
  cleanup to `/health rooms == 0`.
- Standalone `pnpm --filter @maju-ng/game-server soak` scales load via `SOAK_ROOMS`,
  `SOAK_HANDS` and `SOAK_RECONNECT` and prints elapsed time, throughput and heap metrics.
- Engine `soak.test.ts` runs repeated full matches checking tile conservation, zero-sum scores,
  finite state hashes and no stuck states.
- Web reaction-controller/voice soak tests check bounded queues/cooldowns/dedupe sets and cached
  audio handles over long simulations.

### Timers (`apps/game-server/tests/timers.test.ts`)

Runs against a real server created with `createGameServer({ timerScale: 0.03 })`, which scales only
the server-side timeout durations (production default is 1):

- turn timer auto-discards for an idle player and advances play
- turn timer auto-wins on a winning hand, records the result, then the next-hand deadline starts the
  next hand with no votes
- claim window timeout force-passes pending seats and resolves the claim
- robbery window timeout force-passes and completes the added Kong (payment and replacement draw)
- the timer APIs remain server-authoritative; clients only observe the resulting snapshots

### Shared packages

- `@maju-ng/rulesets`: default ruleset validity, tile set/limits/payments, decision flags,
  broken-ruleset validation, deterministic hash, lookup errors.
- `@maju-ng/shared-types`: name/chat sanitisation, room/timeout normalisation.
- `@maju-ng/avatar-system`: avatar normalisation, palette lookup, presets.
- `@maju-ng/ui`: tile label helpers.
- `@maju-ng/web`:
  - `tests/helpers.test.ts`: relative seat mapping, match winner/ties, host start checks, labels
    and invite text, room-code input and timer clamps, settings defaults, 18+ gating and Phase 8
    avatar settings persistence/clamping, profile/player-id/session round trips, fan list
    deduplication, sway drive frame shape.
  - `tests/hand3d.test.ts`: visual hand ID reconciliation across sorts/draws/removals, the 3D hand interaction state machine (tap, drag, target, pending, rejection, cancel) and seat arc placement.
  - Character Studio helpers in `tests/helpers.test.ts`: legacy profile migration, custom character persistence, saved-outfit validation/cap/delete, and modular outfit painter coverage/colour independence.
  - `tests/tableSequence.test.ts`: explicit wall layout, draw/tail-replacement origins, event-order animation queue, claimed-discard meld transition and reconnect/new-hand replay suppression.
  - `tests/tableLayout.test.ts`: square table cardinal sides (three occupied, empty top side), seated avatar/chair/table human-scale proportions, chest clearance, hand reach, straight hand/discard/meld/bonus placement fitting inside the table bounds, canonical two-layer tile size/layer split, flush wall stacks, cached rounded/beveled tile geometry, inward hand rows and per-seat lower-right chow/kong meld placement.
  - `tests/claims.test.tsx`: sanitized claim option rendering (Win/Pong/Kong/Chow/Pass), contributing tiles, Fei substitutions, distinct Chow alternatives, robbery options, timeout countdown and disabled choices.
  - `tests/presentation.test.tsx`: reaction-to-clip mapping and expiry, avatar clip selection from reactions/result/reduced motion, timer fractions, settlement net deltas, result stage delays, haptic patterns/settings, authoritative result rendering, non-blocking result banner, compact HUD, Solo 2D seat labels and the table error boundary.
  - `tests/avatarReactions.test.ts`: Phase 8 manifests (required expressions/gestures/dances), personality profiles/selection, event→reaction mapping, target-seat resolution, three-player simultaneous reactions, sequence dedupe/new-hand/gap/reconnect suppression, useful-draw privacy, priority interruption/queueing, cooldowns, frequency gating, manual emote dedupe and animation/reduced-motion hiding.
  - `tests/avatarVoice.test.ts`: Mandarin manifest/placeholder flags and placeholder file presence, default placeholder-audio muting with caption line retention, opt-in playback mechanics, preload/caching, mute/volume/ambient settings, muted-line caption selection, priority/cooldown/no-overlap, missing assets/edit failures/autoplay rejection, gesture unlock and disposal.
  - `tests/voiceCaptions.test.tsx`: caption construction/clamping, same-seat replacement, hard cap, expiry, Mandarin/translation rendering, non-overlapping reserved caption strip and live-region semantics.
  - `tests/render.test.tsx`: server-side render smoke tests for the avatar preview and editor, Character Studio categories/actions/capability notes, hand
    strip, action bar (self turn, claim and robbery choices), 2D table and result panel. These
    catch render-time crashes and missing labels without needing a browser.
  - `tests/connection.test.ts`: starts the real game server as a child process and drives the web
    client's connection layer and Zustand store as host while two SDK clients join as guests:
    room creation, saved session, profile and settings updates, readiness gating, match start,
    hidden-hand checks, chat and reactions, a played-out hand using the ActionBar payload shapes,
    zero-sum scoring, fan row deduplication, next-hand votes, leaving with the session kept, and
    resuming the seat with a shared concurrent-enter attempt.

## Manual checklist for the web client

These require a browser and are listed for release verification:

1. Create a room on a phone-sized viewport; confirm the code and invite link copy correctly.
2. Join from two more browser profiles via `/join?code=...`; verify seats, avatars, ready states.
3. Play a hand on the 3D table; check claim buttons appear only when legal, timer counts down,
   and the result screen matches the server snapshot.
4. Force 2D mode and repeat a hand (no WebGL).
5. Drop the network on one seat; verify reconnect banner, automatic resume, and takeover after
   reload.
6. Enable adult physics in Settings only after confirming 18+; verify it is off by default and
   does not load `/physics/*.json` while disabled.
7. Install as a PWA and open the home screen offline.

## Build verification

- Workspace typecheck (`pnpm -r typecheck`) and every package test pass.
- The production Next.js build succeeds with `next build --webpack` in this environment. Standard
  `next build` uses Turbopack, which requires native `@next/swc` bindings that are not published
  for android/arm64; Next falls back to WASM SWC. On Android PRoot the webpack build also needs
  environment overrides so the android native `lightningcss` and Tailwind oxide binaries can be
  loaded from an accessible path (`MAJUNG_LIGHTNINGCSS_NATIVE` and `NAPI_RS_NATIVE_LIBRARY_PATH`).
  On normal Linux/macOS/Windows and in the Docker images none of these workarounds are needed.
- `apps/web/tsconfig.json` sets `allowImportingTsExtensions` so the Node test runner files can
  import `../src/...ts` directly while Next type-checks the same project.

## Prisma integration verification

The optional `apps/game-server/tests/prisma.integration.test.ts` suite runs against a migrated
PostgreSQL-compatible database:

```bash
RUN_PRISMA_TESTS=1 DATABASE_URL=postgresql://... pnpm --filter @maju-ng/game-server test:prisma
```

In this environment native PostgreSQL 16 could not start under PRoot (`shmget` returns `EIO`), and
Docker is unavailable. Instead the migration and persistence path were verified against PGlite
0.6.4 (PostgreSQL 19 WASM) exposed through a `pglite-server` wire-protocol socket, using the glibc
Node 22 runtime for the Prisma engine:

- `prisma migrate deploy` applied `20270101000000_init` successfully.
- `prisma.integration.test.ts` passed both tests: room/guest/hand/match writes and reads through
  `PrismaPersistence`, guest hand counters, and `createPersistenceFromEnv` selecting
  `PrismaPersistence` (and the no-op adapter without `DATABASE_URL`).

In the standard test run that suite is skipped and not executed.

## Phase 7 test notes

- Real Chromium click-through was not possible in the build environment: the cached Playwright
  Chromium directory contains no `chrome` executable, and Playwright refuses to run on the
  Android platform without the platform shim. The manual browser checklist above is therefore
  still the release gate for layout, touch input and WebGL rendering.
- Fixes made from code review and the new render/connection tests:
  - Changing avatar from the lobby now opens an in-room sheet instead of navigating away and
    dropping the host's seat or room.
  - The room page's unmount cleanup waits one macrotask, so React StrictMode's dev mount probe no
    longer leaves the room; repeated `enterRoom` calls for the same room/profile share one
    in-flight attempt so a double effect cannot race two joins for the same seat.
  - Fan breakdown no longer lists Bomb rows twice (the engine already includes them in
    `fanItems`); the result panel scrolls inside a capped height on short screens.
  - The 3D canvas is wrapped in an error boundary that falls back to the 2D table if WebGL or the
    renderer fails.
  - Concealed Kong tile kinds are shown consistently on both tables (they are public in the
    engine's Kong event); profile/avatar updates are allowed during a match so an open avatar
    sheet does not error after the host starts; Rules is reachable from Settings during play.

## Known gaps

- Real-time soak/load runs are automated (see `docs/PHASE_9_VALIDATION.md`); timed timeout paths
  still use scaled timers rather than waiting full production 10–40 second turns.
- Expressive-avatar browser measurements use software WebGL; real-phone frame-rate/battery
  profiling remains pending.
- Mobile performance (frame rate, GPU memory, battery) was not profiled on physical devices;
  local Chromium software-rendered measurements are recorded in `docs/PHASE_9_VALIDATION.md`.
- No browser end-to-end suite (Playwright) is configured in this environment.
- Docker images and Compose were not built or run locally (no Docker daemon). The game-server
  Dockerfile runs `prisma generate` at build time and `prisma migrate deploy` at start when
  `DATABASE_URL` is set.
- Native PostgreSQL 16 and Caddy/TLS on public hostnames were not run locally; Prisma migration and
  persistence were verified with PGlite's Postgres wire server (see above).
