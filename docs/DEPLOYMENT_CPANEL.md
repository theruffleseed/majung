# Deploying Maju-ng on cPanel (CloudLinux Node.js Selector)

`majung.learning.com.my` is deployed as one CloudLinux Node.js 22 app using the unified
single-port server (`apps/web/server.mjs`, started by the root `app.js`). Next.js serves the web
client and the Colyseus game server on the same origin, so matchmaking, `/health`, `/rooms/:code`
and WebSocket upgrades all share one hostname.

## Layout on the account

- App root / document root: `/home/learningcom/majung.learning.com.my`
- Node.js version: 22 (CloudLinux selector app `majung.learning.com.my`, startup file `app.js`)
- `.env` (mode 600): `NODE_ENV=production`, `PORT`, `HOST`, `WEB_APP_URL`,
  `NEXT_PUBLIC_GAME_SERVER_URL` (the client falls back to the current origin when unset)
- App dependencies live in the app root `node_modules` (linux-x64 pnpm install)
- SSL: Let's Encrypt certificate issued with `acme.sh` and installed through the cPanel
  `SSL::install_ssl` API; renewal runs from the account crontab and reloads through
  `~/.acme.sh/reload-majung.sh`

## Build / deploy notes

- Dependencies must include the linux-x64 optional binaries (`@next/swc-linux-x64-gnu`,
  `@esbuild/linux-x64`, `lightningcss-linux-x64-gnu`, `@tailwindcss/oxide-linux-x64-gnu`). If the
  host cannot run a full `pnpm install` under its LVE limits, install in a staging copy with:
  ```json
  "pnpm": { "supportedArchitectures": { "os": ["linux"], "cpu": ["x64"], "libc": ["glibc"] } }
  ```
  and upload `node_modules` (pnpm symlinks are relative).
- The host glibc is older than the Next native SWC binary requires, so build on the server with
  `next build --webpack`; Next falls back to WASM SWC automatically. The account LVE memory cap is
  about 1 GB, so `apps/web/next.config.ts` sets `experimental.webpackMemoryOptimizations`,
  `experimental.cpus: 1`, and `experimental.webpackBuildWorker: false` (a separate build worker
  doubles the footprint and gets SIGKILLed). Run the build from `apps/web` with:
  ```bash
  source ~/nodevenv/majung.learning.com.my/22/bin/activate
  NODE_OPTIONS=--max-old-space-size=320 NEXT_SKIP_TYPECHECK=1 \
    NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_GAME_SERVER_URL= \
    ./node_modules/.bin/next build --webpack
  ```
  The type check is skipped in-process to keep the peak below the cap; run
  `NODE_OPTIONS=--max-old-space-size=512 ./node_modules/.bin/tsc -p tsconfig.json --noEmit`
  separately when needed. Keep `.next/cache` between deployments: a cold webpack compile plus
  page-data worker reaches the cap, while a warm cache builds in a few seconds well under it. If
  the cache is ever lost and a cold build still hits the cap, set `NEXT_SKIP_MINIFY=1` for that
  one build (the config disables SWC minification only for that env flag) and rebuild after the
  cache exists.
- The build must happen with the app's `NEXT_PUBLIC_GAME_SERVER_URL` unset (or set to the public
  origin) before restarting Passenger via `touch tmp/restart.txt`.
- `public/avatars/rocketbox/` contains the self-hosted realistic avatar GLBs (low and high LOD),
  shared animation sets, thumbnails, the stripped outfit base bodies, clean 2048px body/head skin
  maps and per-style normal/roughness maps (about 50 MB). Sync that folder together with source changes and run `pnpm install` on the
  server after dependency updates such as `rocketbox-threejs`.
- `.htaccess` keeps the CloudLinux Passenger block and adds deny rules for source, dependencies,
  logs and `.env`, blocks direct access to repo folders, forces HTTPS (except ACME challenges),
  and leaves `/.well-known/acme-challenge/` reachable.
- Static files in the repo root (such as `/.well-known/acme-challenge/*`) are served by LiteSpeed
  directly; everything else is handled by the unified Next + Colyseus server.

## Checks

```bash
curl -sS https://majung.learning.com.my/health
curl -sS -I https://majung.learning.com.my/
curl -sS -o /dev/null -w '%{http_code}\n' https://majung.learning.com.my/package.json
```

A full three-player room can be created/joined through the public HTTPS/WSS origin with any
Colyseus SDK client; the web client uses the same origin by default.
