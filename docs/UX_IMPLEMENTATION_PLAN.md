# Physical Table UX — Implementation Plan

**Status:** Phase 0 complete; Phases 1–5 implemented; Phase 6 emulated/automated browser validation complete (physical-device sign-off pending); Phase 8 expressive avatar system and Phase 10 accessibility/caption polish implemented.  
**Confirmed direction:** physical tile interaction, seat-perspective camera, integrated 3D local hand.

## 1. Scope and invariants

This is a client presentation/interaction refactor. Preserve the existing mahjong engine, Colyseus server, room protocol, rulesets, scoring, and sanitised snapshots. The server remains authoritative: visual optimism is temporary; only an accepted authoritative action commits a discard. Rejection, timeout, or reconnect reconciles from the server. Do not alter Malaysian 3-player rules.

## 2. Current baseline (reviewed 2027-01-02)

- `apps/web/src/components/Table3D.tsx` owns the R3F scene, table, avatars, melds, discards and approximate wall. Camera is hard-coded at `(0, 6.9, 8.9)`, not a deliberate seat-relative camera.
- `GameScreen.tsx` renders Table3D and the local hand separately. It passes sorted `TileKind[]` to `HandStrip`.
- `HandStrip.tsx` is a 2D strip with tap-twice-to-discard; selection is array-index based and keys are tile-kind plus index, not stable visual identity.
- The wall is approximated from `wallRemaining`; it does not represent actual draw-head/tail or replacement-draw position.
- Preserve the 2D fallback, WebGL detection, ActionBar, ResultPanel, reconnect flow, and existing server action validation.

## 3. Interaction contract

### Camera and seats
- Local player is always at the near/front edge; opponents are left and right.
- Convert server seats to viewer-relative presentation coordinates only. Never rewrite server seat identity.
- Use a stable, slightly elevated seated viewpoint. Keep local hand, both opponents, centre discards and relevant melds readable on mobile.
- No unrestricted orbit during a hand. Any focus movement is brief/bounded and respects reduced-motion settings.

### Integrated hand and privacy
- Local concealed tiles are 3D face-up tiles physically arranged on the near table edge and oriented toward the player.
- Opponent concealed hands render backs only, using public `handCount`; opponent tile kinds must never enter the render model.
- Preserve sorted ordering and forbidden-discard feedback. Remove the separate DOM hand from 3D mode once the integrated hand is ready; retain accessible fallback controls.

### Physical interaction
- Tap-to-select and touch/mouse drag-to-discard use the same state machine: idle → selected/dragging → pending → accepted/idle or rejected/selected.
- Only enable interaction during the viewer's legal discard turn. Forbidden tiles remain visibly unavailable.
- Prevent duplicate submissions while pending. Releasing outside the discard zone cancels or returns to selected; it must not submit.
- Use lift, shadow and slight tilt for feedback. No free rigid-body physics for gameplay tiles.

### Visual identity and events
- Add client-only visual tile IDs; never send them to the server or use them for legality.
- IDs should survive sorting/re-rendering. Where identical copies cannot be distinguished by the engine, reconcile deterministically using previous hand plus confirmed events.
- Use authoritative event sequence numbers to deduplicate/order draw, discard, replacement, claim, meld and result animations.
- On reconnect, rebuild from the latest sanitised snapshot and suppress historical animation replay. Animate only information visible to that seat.

## 4. Component boundaries

Keep repository conventions; extract incrementally under existing `apps/web/src/components` and `apps/web/src/lib` rather than adding a package prematurely.

Suggested responsibilities:
- `Table3D`: scene composition and Canvas boundary.
- `SeatCamera`: viewer-relative camera and responsive framing.
- `TableGeometry`: table, felt, trim and centre.
- `PlayerSeat3D`: avatar, name/score/turn marker and opponent hand backs.
- `ConcealedHand3D`: local face-up hand, layout and selection.
- `Tile3D`: reusable geometry/material and interaction surface.
- `TileInteractionController`: select/drag/pending/discard-target state.
- `Wall3D`: explicit wall layout and draw positions.
- `DiscardArea3D` / `MeldArea3D`: per-seat public state.
- `GameEventAnimator`: sequence-aware animation queue.

Names are guidance, not a mandate. Prefer small extractions over a wholesale scene rewrite.

## 5. Protocol/privacy invariants

- No protocol change is authorised by this plan.
- Engine/server remain sole authorities for legal actions, claim priority, settlement and turn progression.
- Local hand data comes only from the viewer's private PlayerView; opponent hands use public counts only.
- Any protocol change requires a demonstrated need and separate review plus sanitisation/replay/reconnect tests.
- Animation state is ephemeral client presentation state, never game truth.

## 6. Accessibility and performance

- Keep the 2D fallback and a usable tap interaction; respect reduced motion.
- Maintain visible focus, selected, disabled and pending states; critical actions remain accessible.
- Target ≥30 FPS on agreed baseline mobile devices, 60 FPS preferred.
- Lazy-load avatar/animation assets, select lower GLB tiers on mobile, compress textures where practical, instance repeated static geometry, and dispose replaced resources.
- Do not load every avatar quality tier or animation at match start.

## 7. Delivery phases and gates

### Phase 0 — UX and implementation preparation
- [x] Confirm physical interaction, seat-perspective camera, integrated local hand.
- [x] Audit current scene, hand, camera, wall and fallback.
- [x] Record server authority, privacy, reconnect and accessibility invariants.
- [x] Define component boundaries and acceptance gates.
- [ ] Confirm baseline phone/browser devices for performance sign-off.

### Phase 1 — Seat-perspective foundation
- [x] Reuse the existing viewer-relative seat mapping for all table zones.
- [x] Move the camera onto the viewer's +Z seat axis; use responsive portrait/landscape framing.
- [x] Place the viewer at the camera seat, orient all opponent avatars inward toward the table, and keep the viewer avatar hidden so it cannot block their own cards.
- [x] Keep the ActionBar and 2D fallback intact; replace the visible DOM hand with the integrated 3D hand while retaining sr-only accessible controls.
- [ ] Verify all three viewer seats on iOS Safari and Android Chrome in portrait and landscape.
- [ ] Confirm framing/readability on agreed baseline phones.
**Implementation commit:** `b436d64538eef555e98af27b4e82a9e1fdabf6ed`.  
**Acceptance:** code now uses viewer-relative presentation only; device/readability sign-off remains pending.

### Phase 2 — Physical tiles and integrated hand
- [x] Add stable client-only visual IDs and reconciliation tests (`lib/hand3d.ts`, `tests/hand3d.test.ts`).
- [x] Render local concealed hand face-up on the near table edge (`TableHand3D.tsx`), with tap-to-select, tap-again discard and drag-to-discard.
- [x] Add lift, selection dimming, drag target ring, pending lockout, rejection/cancel restore and pointer handling that does not pan the camera while dragging a tile.
- [x] Render opponent concealed hand backs from public `handCount` only; never pass opponent tile kinds into the 3D scene.
- [x] Remove the visible DOM hand strip in 3D mode; keep an sr-only HandStrip fallback for accessibility and visible HandStrip in 2D fallback.
**Acceptance:** no duplicate visible hand UI in 3D; pending state blocks duplicate discards; rejected actions restore the selected tile; identical copies keep stable IDs; all verified by unit tests and local browser touch/mouse tests.

### Phase 3 — Physical table sequence
- [x] Replace the approximate wall with an explicit 40-slot, 20-stack wall layout with distinct head draw and tail replacement markers (`TableSequence3D.tsx`, `lib/tableSequence.ts`).
- [x] Drive wall removals and draw/replacement origins from authoritative `wallRemaining` and sanitized `recentEvents`.
- [x] Queue ordered ghost-tile transitions for draws, tail replacements, bonus reveals, discards, concealed/added/claimed melds and claim wins.
- [x] Merge claimed-discard `CLAIM_RESOLVED` + declared meld events into a discard-to-meld transition so the claimed discard is handled once, in order.
- [x] Suppress historical replay on first mount, new hand, sequence gaps and explicit GameScreen reconnect resets.
**Acceptance:** event order is preserved; claimed discards fly from the discard area to the claimer meld; reconnect/new-hand snapshots rebuild from current state without replaying old animations; covered by `tests/tableSequence.test.ts` and local browser checks.

### Phase 4 — Claims and decisions
- [x] Render only sanitized server `claimOption` choices in a shared `ClaimChoices` component used by multiplayer `ActionBar` and solo mode: Win with provided fan preview, Kong, every Pong Fei alternative, every Chow alternative and Pass.
- [x] Show contributing tile faces from the sanitized option payloads (claimed discard, Pong `fromHand`, ordered Chow `tiles`, optional `winPreview.winningHand`) and label Fei substitutions (`Fei as …`).
- [x] Show robbery options and tile from sanitized `robberyWindow` / `robberyCanWin` with Rob Kong only when allowed, plus Pass.
- [x] Expose `turnDeadlineAt` for claim and robbery windows from the server and show a live countdown; disable decisions after timeout while the server force-passes.
- [x] Lock out duplicate decisions while a response is pending; show all choices as disabled with “Time up” after the deadline.
**Acceptance:** UI renders only server-supplied choices and contributing tiles, never recomputes legality/priority/scoring; Chow alternatives remain distinct; timeouts disable decisions and resolve through the server; covered by `tests/claims.test.tsx`, render tests and server timeout tests.

### Phase 5 — Results and polish
- [x] Share one authoritative `ResultSummary` between multiplayer `ResultPanel` and Solo Test Mode: outcome/source, paid/raw fan and fan rows from `result`, winning hand, per-hand settlements, per-hand net deltas and match scores. The panel never recomputes fan or settlement.
- [x] Add reduced-motion-aware result choreography (staggered result stages, result banner over the table) while keeping Next hand/Rematch immediately usable; the HUD and result banner are non-interactive (`pointer-events-none`) and never block decisions.
- [x] Map chat reactions to available avatar clips (Huat/Nice → win, Oops/Sakit → lose, Breathe → thinking, GG → react) with a 2.2s expiry timer; fix stale reaction poses; show winner/loser clips from authoritative results and settle on idle with reduced motion.
- [x] Refine the table HUD with status, round/hand/wall, viewer-relative seat names, winds, dealer/offline markers, match scores and a turn/claim/robbery deadline progress bar.
- [x] Add a persisted Haptics setting (default on) and best-effort `playHaptic` cues for own tile selection/discard, turn start, claim/robbery decisions and hand results; haptics silently no-op when unsupported or disabled.
- [x] Respect both the OS `prefers-reduced-motion` media query and the in-app Reduce motion setting for result/banner animations and avatar poses.
**Acceptance:** presentation agrees with authoritative result/settlement; effects are CSS-only or render-only and never intercept or delay decisions; covered by `tests/presentation.test.tsx`, `tests/render.test.tsx` and local browser checks.

### Phase 6 — Real-device validation
- [x] Emulated mobile browser matrix (Chromium/ANGLE with Android Chrome UA portrait/landscape, iPhone Safari UA emulation, 360×640 small phone): touch tap-twice discard and touch drag-to-discard, no console errors, hit targets reachable by scrolling on short Solo layouts; multiplayer landscape HUD/table fit inside the viewport with no horizontal overflow.
- [x] Three-player live match validation: room create/join/start, all three viewer-relative HUD/seat perspectives, forced socket drop → Reconnecting banner → automatic reconnect restoring the saved seat, hand count, session and HUD.
- [x] Background/resume lifecycle simulation via CDP: pending claim/bot timers resolve after resume and a fresh touch discard works without stuck state.
- [x] Full-match browser validation to **Match complete** (32 logged hands in automated 2D run; 14 hands in 3D run) with Next-hand transitions, zero-sum match-score deltas on every hand, and New-match action; no duplicate/missing hand tiles or console errors.
- [x] Reduced-motion validation for both OS `prefers-reduced-motion: reduce` and in-app Reduce motion: result stages/banners compute `animationName: none`, Next hand stays usable, and play continues normally.
- [x] Fallback validation: explicit 2D mode and a forced no-WebGL context render the 2D table with visible accessible HandStrip and working discard. Fixed Solo Test Mode to honour `tableMode` / WebGL availability via `TableBoundary` + `Table2D` labels, and propagate runtime 3D failures to the 2D hand strip.
- [ ] Physical iOS Safari and Android Chrome sign-off on agreed baseline devices, including ≥30 FPS performance measurement. Not available in this environment (only Chromium is installed and WebGL runs through software rendering); tracked in `docs/PHASE_6_VALIDATION.md`.
**Acceptance:** automated/emulated validation found no stuck gestures, missing/duplicated tiles, duplicate actions or blocking defects; privacy remains covered by engine/server hidden-information tests and public `handCount`-only opponent backs. Hardware performance/real-device sign-off remains the only open gate.

### Phase 8 — Expressive avatars (8.1–8.5)
- [x] **8.1 Reaction infrastructure**: central pure `ReactionResolver` + `AvatarReactionController` in `lib/avatarReactions.ts`; maps authoritative `recentEvents` to target-seat intents (claims/Pong/Chow/Kong, robbed Kong, Kong declarations, useful viewer draw, win/loss/draw, dangerous discard, match win/loss/tie), with `seq` dedupe, first-snapshot/new-hand/gap/reconnect suppression, priority interruption, bounded queue, cooldowns, frequency gating, randomised variants and manual `ReactionMessage` emotes. No engine or protocol changes.
- [x] **8.2 Expressions and body language**: inspected rigs (67 ARKit blendshapes, 25 shared clips); added ARKit expression tables (happy/shocked/angry/embarrassed/smug/laughing/sad/pouting), periodic blinking, procedural gesture/dance layer over existing clips (facepalm, shrug, pointing, clapping, hands on head, look away, laughing, fist pump, stomp, taunt, happy/victory dance, embarrassed shuffle, sleepy idle) and smooth interruption/fallback for missing shapes.
- [x] **8.3 Mandarin voice**: `VOICE_MANIFEST` with Mandarin lines/translations and `AvatarVoiceManager` (preload/cache, gesture unlock, autoplay/missing-asset handling, priority, per-cue cooldown, no overlap, voice volume, personality delivery profiles, ambient cues). Bundled synthetic placeholder tones are clearly marked non-production; recorded Mandarin lines remain an asset task.
- [x] **8.4 Personalities and manual emotes**: Playful, Tsundere and Elegant profiles stored on normalized `AvatarConfig.personality` with picker UI; existing ChatPanel reactions become cooldown-limited manual avatar emotes seen/heard by all players.
- [x] **8.5 Settings**: persisted Avatar animations, Avatar voice, Voice volume, Reaction frequency and Ambient character sounds; reduced-motion and animations-off preserve functionality and keep controls usable.
**Acceptance:** event mappings/target seats/three-player reactions/dedupe/reconnect/priority/queue/cooldown/missing assets/mute/animation-off/reduced-motion/simultaneous events covered by `tests/avatarReactions.test.ts` and `tests/avatarVoice.test.ts`; local native-browser checks confirmed live emote playback, voice asset loading, personality selection and settings persistence with no console errors. Real-device acceptance remains part of the Phase 6 hardware gate.

### Phase 10 — Voice captions, accessibility and social polish
- [x] Add persisted **Voice captions** setting (default on), independent of Avatar voice and Voice volume; Settings explains captions render intended Mandarin lines/translations while clips are placeholder tones.
- [x] `AvatarVoiceManager.play` selects and returns the voice line even when muted/audio-off (without creating audio elements), allowing captions to work independently as an accessibility aid.
- [x] `lib/voiceCaptions.ts` builds bounded, expiring per-seat captions (max 3, same-seat replacement, duration clamped 1.8–3.4 s); `useAvatarReactions` manages timers/cleanup/reconnect clearing and returns captions alongside performances.
- [x] `VoiceCaptionLayer` renders Mandarin (`lang="zh-Hans"`) text + English translation near the reacting seat on both 3D and 2D tables in `GameScreen` and Solo, with `pointer-events-none` and polite live-region semantics.
- [x] Captions work for event reactions and manual ChatPanel emotes while chat bubbles remain separate; voice/audio remains graceful when muted, missing or autoplay-blocked.
**Acceptance:** covered by `tests/voiceCaptions.test.tsx`, `tests/avatarVoice.test.ts` and storage assertions; no gameplay/control interception.

## 8. Test requirements

Add focused tests per phase: viewer-relative seat mapping for all viewer seats; responsive camera/layout calculations; visual-ID reconciliation with duplicate kinds/draw/discard/sort/reconnect; interaction transitions including forbidden/pending/duplicate/rejection/cancel; event deduplication and replay suppression; and an assertion that opponent concealed kinds never reach the render model.

Run workspace typecheck and relevant web tests after each phase. A successful build alone does not complete a phase.

## 9. Technical reference

React Three Fiber supports pointer events on raycastable objects and pointer capture, but its pointer-capture semantics differ from the DOM. Drag handling must be tested on real touch devices. See [R3F Events](https://r3f.docs.pmnd.rs/api/events).

## 10. Out of scope

No rule/scoring changes; no replacement of Colyseus, engine, room lifecycle or networking; no per-frame physics over WebSockets; no unrestricted orbit or rigid-body tile simulation; no monetisation, AI opponents or unrelated avatar expansion.
