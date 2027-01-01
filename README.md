# Maju-ng

Maju-ng is a browser-based, cross-platform three-player Malaysian mahjong game. Three guests can
share a six-character room code or a link and play a full match (East, South and West rounds) on a
3D table, with an authoritative Colyseus server, a deterministic seeded engine, a 2D fallback table
and installable PWA support.

The default ruleset is `MY_3P_KL_V1` (84 tiles: Dots, four winds, three Fundamentals, 16 bonus
tiles and four Fei; 5 fan minimum, 10 paid fan cap). Rules that Malaysian tables disagree on are
named options with a decision register in [`docs/RULESET_DECISIONS.md`](docs/RULESET_DECISIONS.md).

## Repository layout

```
apps/web                 Next.js 16 web client (React 19, Tailwind v4, R3F, Zustand, PWA, Rocketbox avatars)
apps/game-server         Colyseus 0.18 authoritative game server
packages/mahjong-engine  Deterministic seeded rules engine and state views
packages/rulesets        Versioned rulesets (MY_3P_KL_V1)
packages/shared-types    Wire protocol, lobby views, snapshots, validation helpers
packages/avatar-system   Avatar presets, palettes, clip metadata
packages/avatar-physics  Optional adult-only NatuPy TS port and coefficient tables
packages/ui              SVG tile faces and label helpers
prisma/schema.prisma     Optional PostgreSQL persistence schema
infra/docker             Dockerfiles, docker-compose, Caddy reverse proxy
scripts                  Physics data sync and PWA icon generation
docs                     Product, architecture, rules, networking, avatar and testing docs
```

## Quick start (local development)

Requirements: Node.js 22 or newer and pnpm 9 (`corepack enable`). The workspace is pinned to
`pnpm@9.15.9`.

```bash
pnpm install
pnpm dev:server   # game server on http://localhost:2567
pnpm dev:web      # web app on http://localhost:3000 (run in a second terminal)
```

Open <http://localhost:3000>, pick a name and avatar (lifelike Rocketbox presets or the procedural
custom figure), create a room, then join from two more
browser profiles (normal and private windows work) with the room code. The game server runs fully
in memory by default.

Useful checks:

```bash
pnpm test                      # all package test scripts
pnpm typecheck                 # tsc --noEmit across the workspace
pnpm --filter @maju-ng/web build   # production web build
```

See [`docs/TESTING.md`](docs/TESTING.md) for test inventory and the browser checklist.

## Environment variables

| Variable | Used by | Default | Meaning |
| --- | --- | --- | --- |
| `PORT` | game server | `2567` | HTTP + WebSocket port |
| `HOST` | game server | `0.0.0.0` | Bind address |
| `WEB_APP_URL` | game server | – | Public web URL; enables the `/invite/:code` redirect |
| `DATABASE_URL` | game server | – | Enables Prisma persistence when a generated Prisma client is present |
| `NEXT_PUBLIC_GAME_SERVER_URL` | web build | `http://localhost:2567` | Game server URL the browser connects to (inlined at build time) |

The game server runs in memory unless `DATABASE_URL` is set and a Prisma client has been generated.
For local database development:

```bash
pnpm db:generate   # generate @prisma/client for prisma/schema.prisma
DATABASE_URL=postgresql://user:pass@localhost:5432/majung pnpm db:migrate
DATABASE_URL=postgresql://user:pass@localhost:5432/majung pnpm dev:server
```

The Docker image generates the Prisma client at build time and applies pending migrations on start
when `DATABASE_URL` is non-empty. Persistence writes are fire-and-forget with logged failures, so a
database outage never blocks a live hand. Without a generated client or database the server logs a
warning and keeps running in memory.

## Docker

The Docker configuration is in `infra/docker`. The images were authored but not built in the
original development environment (no Docker daemon there); the Prisma migration and persistence path
was verified separately against a Postgres wire-compatible server. Review before relying on it in
production.

```bash
# Local stack: web on :3000, game server on :2567, Postgres and Caddy
docker compose -f infra/docker/docker-compose.yml up --build

# Deployed host: set these in infra/docker/.env first
#   NEXT_PUBLIC_GAME_SERVER_URL=https://game.example.com
#   WEB_APP_URL=https://play.example.com
#   WEB_DOMAIN=play.example.com
#   GAME_DOMAIN=game.example.com
```

- Copy `infra/docker/.env.example` to `infra/docker/.env` and edit it for a deployed host.
- The web image bakes `NEXT_PUBLIC_GAME_SERVER_URL` at build time, so rebuild after changing it.
- Caddy terminates TLS: `WEB_DOMAIN` proxies to `web:3000`, `GAME_DOMAIN` proxies to
  `game-server:2567` (HTTP and WebSocket). Point both hostnames at the host and let Caddy obtain
  certificates.
- PostgreSQL is enabled by default in Compose. The game-server container runs
  `prisma migrate deploy` before starting when `DATABASE_URL` is set. Set `DATABASE_URL=` (empty) to
  run in memory only.
- The web, game-server and database services have health checks; Caddy waits for the app services to
  become healthy.
- Rooms live in game-server memory on one instance. Run a single game-server instance (do not
  load-balance rooms across replicas) unless you add a shared presence/driver.

## Single-host deployment

For hosts that expose one Node.js app on one hostname (for example CloudLinux Passenger / cPanel),
`apps/web/server.mjs` serves the Next.js app and the Colyseus game server on one HTTP port. The
client defaults to the current browser origin when `NEXT_PUBLIC_GAME_SERVER_URL` is unset. The
production deployment on cPanel is documented in [`docs/DEPLOYMENT_CPANEL.md`](docs/DEPLOYMENT_CPANEL.md).

## PWA and assets

- `apps/web/public/manifest.webmanifest` and `apps/web/public/sw.js` provide the installable app
  shell; the service worker caches the shell and skips live traffic and `/physics/`.
- `apps/web/public/icon-*.png`, `maskable-512.png` and `apple-touch-icon.png` are generated by
  `scripts/generate-icons.mjs`, run automatically before `dev` and `build`.
- `scripts/sync-physics-data.mjs` copies the 36 coefficient tables into `apps/web/public/physics/`
  before `dev` and `build`. That folder is generated and git-ignored.
- `apps/web/public/avatars/rocketbox/` holds the self-hosted Microsoft Rocketbox models
  (low/high LOD), animations and thumbnails, plus the outfit base bodies and clean 2048px skin
  maps (MIT; see the licence and `CREDITS.md` in that folder). The `rocketbox-threejs` npm
  package (MIT) loads and animates them.

## Avatars

The default avatar presets are realistic, self-hosted human GLBs from the Microsoft Rocketbox
library (MIT), converted by `rocketbox-threejs` (MIT). Players can switch between eight ready-made
characters, or choose Custom (procedural) for the original body, hair, clothing and accessory
editor. Avatars animate through shared Rocketbox clips (idle, listen/thinking, talk, wave) or the
procedural clip set.

## Optional adult physics

The table avatar (realistic or procedural) can use an optional soft-body physics layer for the local player only. It is off
by default, requires an explicit 18+ confirmation in Settings, never runs on remote players, and
loads its coefficient tables lazily only after it is enabled. When enabled, the local avatar also
previews the matching local-only clothing style: light clothing (tank top and shorts), bra, sports
bra or bikini. Turning it off restores the normal outfit; no clothing choice is sent to other
players. The physics layer is a TypeScript port of NatuPy; see
`packages/avatar-physics/NATUPY_LICENSE` and `NATUPY_THIRD_PARTY_NOTICES.md`.

## More documentation

- [`docs/PRODUCT.md`](docs/PRODUCT.md) — product behaviour and player flow
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — packages, authoritative model and data flow
- [`docs/GAME_RULES.md`](docs/GAME_RULES.md) — rules as implemented
- [`docs/RULESET_DECISIONS.md`](docs/RULESET_DECISIONS.md) — uncertain rules and chosen defaults
- [`docs/NETWORKING.md`](docs/NETWORKING.md) — protocol, timers, reconnection and HTTP endpoints
- [`docs/AVATAR_SYSTEM.md`](docs/AVATAR_SYSTEM.md) — avatar model, clips and physics boundary
- [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) — phase status
- [`docs/TESTING.md`](docs/TESTING.md) — test coverage, manual checklist and known gaps
