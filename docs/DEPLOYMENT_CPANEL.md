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
- The host glibc is older than the Next native SWC binary requires, so builds on the server use
  `next build --webpack` with the WASM SWC fallback. The account LVE memory cap is about 1 GB,
  which is tight enough that a cold build can be SIGKILLed during compilation, page-data
  collection or minification. The reliable path is to build on a normal Linux Node 22 machine or
  CI and upload the `.next` output:
  ```bash
  cd apps/web
  NODE_OPTIONS=--max-old-space-size=2048 NEXT_PUBLIC_GAME_SERVER_URL= \
    ./node_modules/.bin/next build --webpack
  # Rewrite the local checkout root embedded in server bundles/manifests.
  root=$(realpath ../..)
  grep -rlI "$root" .next --exclude-dir=cache --exclude-dir=dev | \
    xargs sed -i "s#$root#/home/learningcom/majung.learning.com.my#g"
  tar -czf /tmp/next_build.tar.gz --exclude=cache --exclude=dev .next
  scp /tmp/next_build.tar.gz tlc:~/majung.learning.com.my/apps/web/
  ssh tlc 'cd ~/majung.learning.com.my/apps/web && rm -rf .next && tar -xzf next_build.tar.gz && rm next_build.tar.gz && touch ../../tmp/restart.txt'
  ```
  Run `pnpm --filter @maju-ng/web typecheck` separately (or keep Next's type check on when not
  memory constrained). If a host build is needed, keep `.next/cache` between runs, use
  `NODE_OPTIONS=--max-old-space-size=320 NEXT_SKIP_TYPECHECK=1`, and set `NEXT_SKIP_MINIFY=1` only
  when a cold build would otherwise hit the cap; the config disables the build worker and
  minification only for those env-gated low-memory paths.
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
