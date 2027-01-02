# Phase 8 — Expressive Avatar System plan

## Repository findings before implementation

- Phase 6 validation is complete in `docs/PHASE_6_VALIDATION.md` (emulated/browser checks); physical-device sign-off remains the only open gate.
- Avatars are rendered exclusively by `RocketboxAvatar3D` (`apps/web/src/components/RocketboxAvatar3D.tsx`) through `rocketbox-threejs` (`loadAvatar`, `ClipSet`, `AvatarAnimator`). There is no second avatar renderer.
- Both shipped rigs (`Female_Adult_08`, `Male_Adult_08`) and the outfit bases carry **67 ARKit face blendshapes** named `AA_VI_*` and `AK_01_*`…`AK_52_*` (brows, eyes, jaw, mouth, tongue, cheek puff, eye look/blink). `rocketbox-threejs` already exposes `FaceExpression` and tuned `EXPRESSIONS` tables, so expressions can be layered without replacing models.
- The shared clip packs contain 25 full-body clips (`idle`, `idle_breathe`, `idle_look_around`, `yawn`, `walk`, …, `talk`, `listen`, `wave`, `knock_door`, `work_table`, etc.). There are **no dedicated facepalm/point/clap/dance clips**, so expressive gestures will reuse existing clips plus a procedural bone-offset layer. We will document exactly which parts are recorded clips, ARKit blendshape expressions, and procedural approximations.
- Authoritative presentation events already arrive as sanitized `game.recentEvents` with monotonically increasing `seq` numbers; the engine/server need no rule or protocol changes. Existing `reactions` (`ReactionMessage`) provide the server-broadcast manual emote channel.
- Existing audio is synthesised Web Audio SFX (`lib/sound.ts`). Phase 8 adds an independent HTMLAudio-based Mandarin voice layer; live speech synthesis and third-party APIs are not used.
- Reduced motion, 2D/WebGL fallback, and local settings persistence already exist and will be preserved.

## Architecture

1. **Contracts and resolver (`lib/avatarReactions.ts`)**
   - `ReactionResolver`: pure reconciliation of `handNumber` + `recentEvents` into target-seat `ReactionIntent`s. It uses the same first-snapshot/new-hand/sequence-gap suppression model as `tableSequence.ts`, consumes paired `CLAIM_RESOLVED` + declared meld events once, resolves all three seats, and never reads opponent private hands.
   - Event mappings cover claimed discards (claimer / discarder / third), Pongs, Kongs, robbed Kong, useful viewer draw (viewer-private hand heuristic), hand win/loss, dangerous discard/mistake, draw, match win/loss/draw, and existing manual `ReactionMessage` emotes.
2. **Priority, queue, cooldowns and controller (`lib/avatarReactions.ts`)**
   - `AvatarReactionController` owns per-seat active performances, a bounded priority queue, interruption (higher priority replaces lower), cooldowns scaled by frequency setting, subtle/observer probability, deterministic seeded variation, and explicit `reset()` for reconnect/new hand. It is driven by React effects on snapshots—not per-frame React state.
3. **Animation manifest and personality (`lib/avatarAnimations.ts`, `lib/avatarPersonality.ts`)**
   - `AVATAR_EXPRESSIONS` maps all required emotions (happy, shocked, angry, embarrassed, smug, laughing, sad, pouting) to ARKit blendshape tables; all shapes exist in the shipped rigs. Reduced motion/animations-off falls back to neutral.
   - `AVATAR_GESTURES` maps required body language and dances to an existing base clip plus procedural bone pose sampling. Animations blend in/out and are driven inside the existing `RocketboxAvatar3D` frame loop on both the main rig and optional outfit base; resources remain owned by the existing loader/dispose lifecycle.
   - `PERSONALITY_PROFILES` provides Playful, Tsundere and Elegant profiles (voice rate/volume, energy scale, preferred gesture variants), stored on the normalised `AvatarConfig.personality` field so all clients agree.
4. **Voice (`lib/avatarVoice.ts`, `public/audio/voice/zh/placeholder/*.wav`)**
   - `VOICE_MANIFEST` declares Mandarin lines, translations, priorities, cooldowns and placeholder status. `AvatarVoiceManager` preloads/caches elements, handles autoplay/missing assets gracefully, enforces priority/cooldowns/no-overlap, applies voice volume and personality delivery rate, and supports ambient cues.
   - Actual Mandarin recordings are not available in this repository. Small synthetic placeholder tone WAVs are included and explicitly marked `placeholder: true`; documentation and settings copy state they are not production voice.
5. **Integration (`Table3D`, `Avatar3D`, `RocketboxAvatar3D`, `SettingsSheet`, `AvatarOptions`, `ChatPanel`)**
   - `Table3D` computes active performances for the three seats via the controller hook and passes a presentation-only `AvatarPerformance` prop to the existing `Avatar3D` boundary. Chat reactions become manual emotes with client cooldown; existing game/table interactions are untouched.
   - Settings gain independent Avatar animations, Avatar voice, Voice volume, Reaction frequency and Ambient sounds, persisted in `LocalSettings`; reduced motion disables animation layers while voice remains independently controllable.

## Delivery increments

1. Architecture plan + core resolver/controller/manifests/personality contracts and unit tests.
2. Voice manifest/manager/placeholder assets and tests.
3. Facial expressions + procedural gestures/dances in the existing avatar renderer, plus Table3D event wiring.
4. Personality config/UI, manual emotes, settings and final documentation/test pass.

## Performance and safety

- No engine/scoring/network changes; no animation state in engine. Event processing runs only on snapshots; 3D layers mutate existing bones/morphs in the existing single `useFrame`.
- At most one active performance per seat, bounded queue, short cooldowns, cached audio elements and an allocation-free runtime gesture buffer; all timers/listeners/audio handles are cleaned up. Voice clips preload on first user gesture (when voice is enabled) instead of at page mount.
- Opponent tile kinds are never read (only public events and the viewer's own hand for the useful-draw heuristic).

## Implementation status (delivered)

- **Created:** `apps/web/src/lib/avatarAnimations.ts`, `avatarReactions.ts`, `avatarVoice.ts`, `useAvatarReactions.ts`, `tests/avatarReactions.test.ts`, `tests/avatarVoice.test.ts`, `apps/web/public/audio/voice/zh/placeholder/*.wav` (18 synthetic placeholder tones), `docs/EXPRESSIVE_AVATAR_PLAN.md`.
- **Modified:** `packages/shared-types/src/index.ts` and `packages/avatar-system/src/index.ts` (`personality` contract), `Avatar3DTypes.ts`, `RocketboxAvatar3D.tsx`, `Table3D.tsx`, `GameScreen.tsx`, `SoloClient.tsx`, `AvatarOptions.tsx`, `AvatarPreview3D.tsx`, `ChatPanel.tsx`, `SettingsSheet.tsx`, `lib/storage.ts`, render/helper/server fixtures via default avatar compatibility, documentation/roadmap/testing docs.
- **Assets still required:** recorded Mandarin voice clips with natural/anime-inspired delivery (replace placeholder tone files while keeping manifest ids/text), and optional mocap-quality gesture/dance clips if higher fidelity than the current procedural layer is desired. No external APIs or live speech synthesis were added.
- **Known limitations:** face expressions are ARKit blendshapes on realistic Rocketbox faces rather than anime geometry morphs (no blush/sparkle morphs); body gestures/dances are procedural approximations layered on existing 25 clips; 2D fallback hears voice/manual cues but has no 3D facial/body performance; real iOS/Android hardware performance (including all three avatars + voice) still needs physical-device validation.

