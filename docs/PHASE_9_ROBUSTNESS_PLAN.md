# Phase 9 — Robustness, soak/load and performance hardening plan

## Goals

1. Complete the remaining automated items of the roadmap's Robustness phase: long-running matches, concurrent room load, reconnects and bounded memory/state growth.
2. Harden the Phase 8 expressive layers for mobile sessions:
   - remove per-frame object/array allocation from procedural gesture sampling;
   - defer voice asset downloads until a user gesture / actual voice permission instead of fetching every clip at page mount;
   - keep reaction/controller state bounded over long sessions.
3. Profile the local browser stack where possible and clearly separate software-rendered measurements from real-device validation (still pending).

## Work items

- **Gesture sampler:** add a reusable-buffer sampler (`sampleAvatarGestureInto`) backed by a fixed bone-name table; keep `sampleAvatarGesture` as a pure wrapper for consumers/tests. Use the buffer and pre-resolved bones inside `RocketboxAvatar3D` so no per-frame objects are allocated for three avatars.
- **Voice loading:** do not preload on hook mount. `AvatarVoiceManager.unlock()` preloads only when voice is enabled/volume > 0; cue playback loads lazily and caches. Add tests for disabled unlock and lazy lookup.
- **Controller soak test:** drive the reaction controller through many simulated hands/ticks/manual reactions and assert active/queue/cooldown/manual-dedupe structures stay bounded and all cues remain valid.
- **Engine soak test:** simulate repeated complete matches and verify zero-sum scores, tile conservation, deterministic replay/state hash and no stuck states.
- **Server load test:** run multiple three-client rooms concurrently through real Colyseus SDK sockets, play hands via bot policy, drop/reconnect a client, confirm sanitised snapshots, zero-sum scores, no client errors and rooms clean up to zero.
- **Standalone soak script:** add `scripts/soak-load.mjs` for larger local loads with printed timings/heap metrics; run it and record results.
- **Docs:** update `docs/IMPLEMENTATION_PLAN.md` Phase 9, `docs/TESTING.md` inventory/counts and add `docs/PHASE_9_VALIDATION.md` with actual measurements and limitations.

## Non-goals / limits

- No rules/scoring/protocol changes; no production deployment.
- Real low-end phone frame-rate/battery profiling still requires physical devices and remains part of the Phase 6 hardware gate.
