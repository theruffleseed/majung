# Implementation plan

Phases are ordered so each one leaves a testable artefact. Status is updated as work lands.

## Phase 0 — Foundations and decisions

- [x] Private repository, pnpm workspace, shared TypeScript config, gitignore.
- [x] Ruleset research and `MY_3P_KL_V1` with decision register D-01..D-14.
- [x] `docs/GAME_RULES.md`, `RULESET_DECISIONS.md`, `ARCHITECTURE.md`, `NETWORKING.md`,
      `AVATAR_SYSTEM.md`, `PRODUCT.md`, `TESTING.md`, `IMPLEMENTATION_PLAN.md`.
- [x] deslop-ui skill vendored in `.agents/skills/deslop-ui` and applied to all UI work.

## Phase 1 — Engine

- [x] Tile model, 84-tile inventory, seeded RNG/shuffle.
- [x] Hand decomposition, special hands (Seven Pairs, Thirteen Orphans, Seven Flowers,
      Eight Flowers, Seven Robs One), No Flower Win.
- [x] Fan evaluation, Bombs, minimum/cap, settlements, dangerous bomb discard.
- [x] Claims (win/pong/kong/chow), Fei use and raising, robbery window, Kongs and payments.
- [x] Game flow, dealer rotation, next hand, replay, state hash, client view sanitisation.
- [x] 33 engine tests (`node:test` + `tsx`).

## Phase 2 — Shared contracts and avatars

- [x] `@maju-ng/shared-types`: lobby views, snapshots, client/server messages, validation helpers.
- [x] `@maju-ng/rulesets`: 6 ruleset tests (`node:test` + `tsx`).
- [x] `@maju-ng/avatar-system`: presets, palettes, clip metadata, normalisation.
- [x] `@maju-ng/avatar-physics`: NatuPy TS port, data tables, license/notices, 49 parity tests.
- [x] `@maju-ng/ui`: tile face SVG primitives.

## Phase 3 — Authoritative server

- [x] Colyseus 0.18 room: codes, guest seats, resume keys, host migration, reconnection and
      takeover, ready/settings/start, action validation, chat/reactions, rate limits.
- [x] Server timers: turn auto-play, claim/robbery timeout, next-hand delay, unanimous early start.
- [x] Per-seat sanitised snapshots; seed/wall/hand isolation verified by tests.
- [x] HTTP `/health`, `/rooms/:code`, `/invite/:code`.
- [x] Optional Prisma persistence adapter + `prisma/schema.prisma`.
- [x] Integration tests with real SDK clients (12 tests) and persistence adapter tests (6 tests).

## Phase 4 — Web client

- [x] Next.js 16 App Router, Tailwind v4, Zustand store, PWA manifest and service worker.
- [x] Home: name, avatar editor, create room, join by code, invite-link prefill.
- [x] Lobby: three seats, copy code, WhatsApp invite, ready, host settings, start.
- [x] 3D table (React Three Fiber): avatars, tiles, melds, discards, turn markers,
      animations, reactions, sound synthesis.
- [x] 2D fallback table, quality settings, reconnect banner, resume after reload.
- [x] Result screen with fan breakdown and settlements; next-hand and rematch flows.
- [x] Optional 18+ NatuPy physics toggle (local only, lazy-loaded data).
- [x] Web pure-helper tests (9 tests: text helpers, storage, sway drive).

## Phase 5 — Packaging and operations

- [x] Dockerfiles for web and game server, docker-compose with PostgreSQL and Caddy (authored in
      `apps/web/Dockerfile`, `apps/game-server/Dockerfile` and `infra/docker/`).
- [x] Scripts for physics data sync and local dev.
- [x] README with quick start, environment variables, deployment notes.

## Phase 6 — Verification and release

- [x] Engine, physics, avatar-system, shared-types, UI and server tests pass locally.
- [x] Typecheck across the workspace.
- [x] Next.js production build verified with `next build --webpack` on this Android PRoot
      environment (Turbopack native bindings are unavailable here); see TESTING.md.
- [ ] Container build verified (Docker is not available in the development environment; configs
      were reviewed but not executed).
- [x] Prisma client generation, migration SQL and persistence verified against PGlite
      (PostgreSQL 19 WASM) wire server; native PostgreSQL 16 and Docker were unavailable here.

## Phase 8 — Production deployment

- [x] Prisma 6.19 dependencies, initial migration, `db:generate`/`db:migrate` scripts, mid-match
      profile support, and generated client in the game-server Docker image.
- [x] Compose defaults to PostgreSQL, runs migrations on game-server start, health checks for web,
      game server and database, Caddy waits for healthy services; `.env.example` added.
- [x] Prisma migration and `PrismaPersistence` verified against a Postgres wire-protocol server.
- [ ] Build Docker images and run Compose on a real host (no Docker daemon here).
- [ ] Verify TLS/domains with Caddy on public hostnames and configure production DNS/backups.

## Phase 7 — Browser playtest and polish

- [x] Code-review fixes: in-lobby avatar sheet, StrictMode-safe room cleanup, shared in-flight
      join, fan deduplication, scrollable result panel, 3D error boundary, consistent concealed
      Kong display, mid-match profile updates, Rules from Settings.
- [x] Browserless render smoke tests (5) and live-server connection test (1) for the web client.
- [ ] Manual browser click-through on phone and desktop viewports (real Chromium was unavailable
      in the build environment; checklist in TESTING.md).

## Phase 9 — Robustness

- [x] Scaled-timer test hook (`createGameServer({ timerScale })`, production default 1) and timed
      integration tests for auto-discard, auto-win, next-hand deadline, claim timeout and robbery
      timeout.
- [x] Repeated transparent reconnect test (three drop/reconnect cycles with state preserved).
- [x] Real-time soak/load tests: engine repeated full matches (`packages/mahjong-engine/tests/soak.test.ts`),
      concurrent 3-room server soak with reconnect/cleanup (`apps/game-server/tests/soak.test.ts`),
      standalone `pnpm --filter @maju-ng/game-server soak` runner (validated up to 8 rooms / 24 clients /
      24 hands), bounded reaction-controller soak, and allocation-free gesture sampler + deferred voice
      preload hardening. Results in `docs/PHASE_9_VALIDATION.md`.
- [ ] Low-end mobile frame-rate profiling on real devices (software-rendered browser measurements are
      recorded in `docs/PHASE_9_VALIDATION.md` but physical-device sign-off remains part of Phase 6).

## Phase 10 — Expressive avatars (Phase 8 in UX plan)

- [x] Reaction resolver/controller driven by authoritative events with sequence dedupe, reconnect suppression, priority, queue, cooldowns and randomised variants.
- [x] ARKit blendshape expressions and procedural gesture/dance layer inside the existing Rocketbox renderer (no parallel avatar system).
- [x] Mandarin voice manifest and cached HTMLAudio manager with clear placeholder-tone assets, autoplay/missing-asset handling and independent settings.
- [x] Playful/Tsundere/Elegant personality profiles on `AvatarConfig.personality`, manual emote cooldown in ChatPanel, settings UI and persistence.
- [x] Automated tests (`avatarReactions.test.ts`, `avatarVoice.test.ts`, storage/personality/render assertions) and browser checks for live emotes/settings.
- [ ] Replace placeholder tones with recorded Mandarin voice lines and complete physical-device performance sign-off.

## Phase 11 — Voice captions and accessibility polish (Phase 10 in UX plan)

- [x] Independent persisted `voiceCaptions` setting and caption pipeline returning selected Mandarin line even when muted.
- [x] Bounded/expiring per-seat caption state in `useAvatarReactions` with timer cleanup and reconnect/hand reset clearing.
- [x] `VoiceCaptionLayer` over both 3D and 2D tables (relative seat placement, Mandarin + translation, `zh-Hans`, polite live region, non-blocking).
- [x] Tests for caption reducer bounds/expiry, muted-line caption selection, storage persistence and VoiceCaptionLayer SSR rendering.


## Phase 12 — Character Studio (Phase 9 UX request)

- [x] Asset capability audit and documented matrix (`docs/CHARACTER_STUDIO_PLAN.md`, `docs/AVATAR_SYSTEM.md`).
- [x] Versioned AvatarConfig v2 with migration, numeric clamping, allow-listed catalogues and legacy field sync.
- [x] Dedicated `/avatar` Character Studio plus in-room studio sheet: full-body preview, camera shortcuts, motion/expression previews, collapsible mobile panels, category tabs, sliders/presets/swatches, randomise/reset, saved outfits, Save/Cancel.
- [x] Body proportion deformation, skin/undertone/eye/lip/texture masking, hair colour/highlights, modular painted outfits, procedural bone-attached accessories.
- [x] Multiplayer lobby sync via normalised profile payloads; saved outfit/profile persistence.
- [x] Tests: avatar-system 11, web 70, game-server 24, shared-types 4; workspace typecheck and web production build; Chromium desktop/mobile interactive checks.
- [x] Visual-quality overhaul: restored original high-quality Rocketbox presets, recolour-only mask pipeline for skin/hair/fabric, body presets deform the original clothed skinned mesh, 3/4 view, full-body framing and contact shadow; diagnostic report in `docs/CHARACTER_QUALITY_DIAGNOSIS.md`.
- [ ] Authored facial-shape blend shapes, modular rigged hairstyles and separate skinned garment meshes for future asset phase.
