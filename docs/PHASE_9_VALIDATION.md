# Phase 9 — Robustness and performance validation record

## Automated tests

| Check | Result |
| --- | --- |
| Web tests (`avatarReactions`, `avatarVoice`, helpers/render/presentation/table) | **58 passed**. Controller soak ran 500 simulated event/reaction cycles; active cues stayed ≤3, queue ≤8, manual dedupe set ≤128 and cooldown keys bounded. Gesture buffer sampler matched the allocating wrapper for every gesture/progress and reused the same buffer. Voice tests covered disabled unlock (no audio created), lazy single-file loading, cache reuse, mute/volume/ambient, priority/cooldown/overlap, missing assets/autoplay and disposal. |
| Engine soak (`packages/mahjong-engine/tests/soak.test.ts`) | **34 tests passed**, including 4 full matches across seats with tile conservation (84 tiles), zero-sum scores, finite state hashes and no stuck states (~3.8 s). |
| Server soak (`apps/game-server/tests/soak.test.ts`) | **24 tests passed**. 3 concurrent rooms × 3 SDK clients × 2 hands, transparent reconnect during the run, sanitised snapshots checked on every completion, zero-sum scores, no client errors, rooms disposed to `/health rooms == 0` (~1.8 s). |
| Standalone load runner (`pnpm --filter @maju-ng/game-server soak`) | `SOAK_ROOMS=4 SOAK_HANDS=2`: 4 rooms / 12 clients / 8 hands / 1 reconnect in **2571 ms** (3.11 hands/s), heap delta **+5.97 MB**. `SOAK_ROOMS=8 SOAK_HANDS=3`: 8 rooms / 24 clients / 24 hands / 1 reconnect in **6028 ms** (3.98 hands/s), heap delta **+7.75 MB**. No errors or private-hand leaks. |

## Expressive-layer performance hardening

- **Gesture runtime:** `sampleAvatarGestureInto` writes into a fixed 16-bone buffer; `RocketboxAvatar3D` keeps one buffer and pre-resolved bone array per rig and performs no per-frame object/array allocation for gesture sampling across the three avatars.
- **Voice loading:** `useAvatarReactions` now only arms the first-gesture unlock listener at mount. Local Chromium check on `/solo` (3D, voice enabled): **0** `/audio/voice/` requests before any gesture, then **18 unique** placeholder files after the first touch/discard gesture, with **0 duplicate requests** over the rest of the hand. `AvatarVoiceManager.unlock()` does nothing when voice is disabled/volume 0; playback loads single cues lazily.
- **Long-session browser check:** full 3D Solo hand auto-played to `ROUND COMPLETED` (8 touch discards) with expressive reactions enabled; no page/console errors; JS heap did not grow (`68.3 MB → 58.9 MB` after GC-eligible objects; Chromium software WebGL).

## Local browser constraint

Browser measurements were taken in Chromium/ANGLE software rendering under Xvfb. Frame-rate/battery numbers from this environment are not representative of phones and have not been used as a ≥30 FPS sign-off. Physical iOS Safari/Android Chrome profiling remains the open Phase 6 hardware gate.

## Verification commands run

```bash
pnpm --filter @maju-ng/web test
pnpm --filter @maju-ng/mahjong-engine test
pnpm --filter @maju-ng/game-server test
pnpm --filter @maju-ng/game-server typecheck
SOAK_ROOMS=8 SOAK_HANDS=3 pnpm --filter @maju-ng/game-server soak
pnpm typecheck
# production build: next build --webpack
```
