# Avatar system

## Goals and constraints

- Every player gets a recognisable 3D character. The picker offers self-hosted, realistic human
  avatars from the Microsoft Rocketbox library (MIT), converted by `rocketbox-threejs` and stored
  under `apps/web/public/avatars/rocketbox/`. No paid avatar API or third-party runtime service is
  used.
- All choices are ids from `@maju-ng/avatar-system`, validated and normalised on both client and
  server (`normalizeAvatarConfig`), so a profile can never smuggle arbitrary geometry, shaders,
  URLs or strings into the room.
- The 2D fallback and non-WebGL surfaces show the Rocketbox thumbnail for every preset, so a
  player without WebGL still sees who is who.

## Data model

```ts
interface AvatarConfig {
  model?: string;      // AVATAR_MODELS id; defaults to "Female_Adult_08"
  body: "slim" | "average" | "tall" | "petite" | "broad";
  skin: string;        // SKIN_TONES id
  hairStyle: "short" | "crop" | "bob" | "bun" | "long";
  hairColor: string;   // HAIR_COLORS id
  topColor: string;    // TOP_COLORS id
  bottomColor: string; // BOTTOM_COLORS id
  accentColor: string; // ACCENT_COLORS id
  accessory: "none" | "glasses" | "headband" | "earrings";
  hat: "none" | "songkok" | "cap" | "kain";
}
```

Each preset is a complete ready-made look, so the editor only offers the character picker. The
styling fields remain in the normalised config for backward compatibility with saved profiles but
are no longer editable. Profiles saved with a removed model id (including the old `Female_Adult_01`, `03`, `06`, `15`,
`17`, `Male_Adult_04` or `procedural`) or before `model` existed migrate to `Female_Adult_08`
through `normalizeAvatarConfig`.

`packages/avatar-system` exports:

- `AVATAR_MODELS`: the two realistic presets (`Female_Adult_08` Grey tee and `Male_Adult_08` Blue
  shirt), each with a label, thumbnail path, the NatuPy one-breast volume and skin tone used by the
  optional local adult layer.
- Legacy styling tables (`BODY_PRESETS`, colour options), `DEFAULT_AVATAR`, `avatarModel(id)`,
  `isRealisticModel(id)`, `avatarPalette(config)` and `AVATAR_CLIPS` metadata (`idle`, `thinking`,
  `draw`, `discard`, `win`, `lose`, `react`).

## Rendering in the web client

- `Avatar3D` renders every preset through `RocketboxAvatar3D`.
- `RocketboxAvatar3D` calls `loadAvatar({ id, lod, baseUrl })` and the shared
  `loadClipSet(clipSetUrl(skeleton))` from `rocketbox-threejs`, plays clips through
  `AvatarAnimator`, and disposes its avatar/animator when unmounted or when the model changes.
  `detail: "low"` loads the `.low.glb` LOD; medium/high load the `.high.glb` LOD with 2048px
  textures and the shared 80-bone skeleton. Clip mapping is:
  `idle → idle_breathe`, `thinking/lose → listen`, `draw → idle_look_around`, `discard → talk`,
  `win/react → wave` (once, then crossfading back to idle). Reduced motion pauses the mixer on
  the idle pose.
- `RocketboxAvatar3D` loads its assets from `/avatars/rocketbox/<id>.<lod>.glb` and
  `/avatars/rocketbox/animations/rocketbox-anims-<female|male>.glb`. Asset references are static
  and same-origin; nothing is fetched from a third-party host at runtime.
- `AvatarPreview` uses the Rocketbox WebP thumbnail cropped to a portrait frame.
  `LiveAvatarPreview` mounts the live R3F studio preview with the same thumbnail as an accessible
  fallback, so it works before hydration and without WebGL.
- The avatar editor (`/avatar`) and the in-lobby avatar sheet share `AvatarOptions`: a character
  picker with the two realistic thumbnails, the live 3D studio preview, and Idle / React / Win
  preview controls. The studio preview uses `OrbitControls`:
  drag to rotate around the avatar, drag with two fingers (or right mouse button) to pan,
  pinch (touch) or scroll (mouse) to zoom, with the pan target radius and vertical angles
  clamped so the avatar cannot be lost off-screen. When a realistic model is selected the live preview
  updates immediately and the physics layer can be checked before entering a game.
- The 3D table is a human-scale **square** mahjong table (`TABLE_HALF = 1.05`, tabletop surface
  `TABLE_SURFACE_Y = 0.94`) with a rounded dark-timber frame, inset jade felt, apron, four legs and a
  subtle rug/contact-shadow stage. Seats occupy three cardinal sides: viewer at bottom (+Z), next on
  the right (+X), previous on the left (-X); the top (-Z) side is empty. Hands, discards, melds,
  bonuses and the wall ring scale by `TABLE_LAYOUT_SCALE` and run along the square sides.
- Opponent avatars are **seated** using the rig's built-in `sit_table_idle` clip (`RocketboxAvatar3D`
  `seated` prop) with chairs aligned behind them. They are scaled `AVATAR_SCALE = 1.3` at
  `AVATAR_DISTANCE = TABLE_HALF + 0.06`, so pelvises rest on the jade chair cushions, knees/feet fit
  under the tabletop, hands rest near the table edge and chests stay above/clear of the tabletop.
  Reaction face/upper-body layers still play while lower-body gesture bones are filtered in seated
  mode. Chairs use dark timber frames, jade cushions and subtle brass caps.
- The camera sits at a seated eye-level viewpoint (`[0, 2.05, 3.0]` looking at `[0, 0.82, -0.08]`)
  with a responsive pullback/wider FOV on narrow portrait canvases; OrbitControls zoom/pan remain.
- Layout constants and pure placement helpers live in `apps/web/src/lib/tableLayout.ts`;
  furniture components live in `TableFurniture3D.tsx` and are shared by `Table3D`, `TableHand3D`
  and `tableSequence`.
- Quality settings scale device pixel ratio, antialiasing and LOD for phones. A WebGL probe falls
  back to the 2D table automatically; the player can also force 2D in settings.

## Assets and licensing

- The Rocketbox models, animations and thumbnails under `apps/web/public/avatars/rocketbox/` come
  from the Microsoft Rocketbox Avatar Library, Copyright (c) 2020 Microsoft, MIT License. The
  unchanged licence is in `LICENSE-ROCKETBOX.md`; `CREDITS.md` includes the citation request.
- The GLB conversion is from the `rocketbox-threejs` project, MIT License, Copyright (c) 2026
  bassem chagra (licence in `LICENSE-ROCKETBOX-THREEJS.md`); the runtime npm dependency
  `rocketbox-threejs@0.3.0` is installed in `apps/web` and bundles the meshopt loader/animator
  helpers.
- The outfit base bodies `Outfit_Female.high.glb` and `Outfit_Male.high.glb` are texture-stripped
  derivatives of Rocketbox `Sports_Female_01` and `Sports_Male_01`; the clean skin maps in
  `outfit/` remove their original swimwear fabric and retain the photographic skin
  colour/normal/roughness detail (MIT, same Rocketbox licence and credits).
- Files use `EXT_meshopt_compression`, `EXT_texture_webp` and `KHR_mesh_quantization`; the
  package loads three's meshopt decoder lazily when the first realistic avatar opens. A model's
  textures and geometry stay on the same origin and are cached by the browser; the service worker
  does not pre-cache them.

## Optional adult-only soft-body layer (NatuPy)

- `packages/avatar-physics` is a TypeScript port of NatuPy's reduced-order model of thorax-driven
  soft-tissue displacement (MIT License, Copyright (c) 2026 るー). The license and third-party
  notices are copied into the package (`NATUPY_LICENSE`, `NATUPY_THIRD_PARTY_NOTICES.md`).
- The model is off by default and only loads when a player opens Settings, confirms they are 18
  or older, and enables "Adult avatar physics" on their own device. The confirmation is stored
  locally; it is never enabled by default, never turned on by another player, and never sent to
  the server. When disabled, the coefficient tables are not fetched.
- Every constructor call requires `{ adult: true }`; `SwayModel` throws `NotAdultError` otherwise.
  The toggle is hidden on profiles that are not confirmed adults.
- The physics model only affects local rendering of the player's own avatar's chest forms in the
  table and studio preview; it does not change hit boxes, gameplay, networking, avatar config, or
  what other players see.
- While the adult physics layer is enabled, the local avatar also wears the outfit matching the
  selected clothing style: **Light clothing** paints a fitted tank top and shorts, **Bra** paints a
  bra and briefs, **Sports bra** paints a sports bra with trim and athletic shorts, and **Bikini**
  paints triangle cups with halter straps and a high-cut bikini bottom. The style can be changed in
  Settings or with the "Clothing preview" chips on the avatar page and lobby avatar sheet.
- These outfits are **local-only** like the physics layer: they are driven by the local device's
  `physicsCondition` setting, are never added to `AvatarConfig`, are never sent to the server, and
  are never shown on other players' avatars. Confirming 18+ and enabling the physics layer are
  required before any outfit preview appears; turning physics off restores the original outfit.
- For realistic avatars the outfit layer swaps in the complete skinned sports model derived from
  Rocketbox `Sports_Female_01` / `Sports_Male_01` (same rig and bone positions as the two
  presets). That is why the picker keeps one female and one male character rather than several
  presets that would all resolve to the same outfit base.
  Both the body and its original head are kept together so the neck and collar share one
  continuous skinned surface and one matched photographic skin tone, with no head-swap seam,
  filler patch or gap at the shoulders and chest. Its 2048px body skin colour and matching head
  colour/normal/roughness maps are loaded from `/avatars/rocketbox/outfit/`.
- Disconnected leftover swimwear shells (the original halter neck loop and side/back tie strips)
  are filtered out of the base body geometry at load. The selected preset is hidden only while
  the local outfit model is active and its unused textures are disposed until the layer is
  switched off.
- Outfit albedo is painted on-device at 2048px over the base body's UV surface: tank top, bra,
  sports bra, briefs and bikini shapes are evaluated from bind-pose coordinates, with woven cloth
  variation and matching trim. Bra/sports straps are narrow continuous bands over the shoulder
  and down the back. Per-style static normal and roughness maps keep fabric matte with a subtle
  weave while exposed skin keeps its photographic normal/roughness detail. The same base body
  receives the NatuPy chest deformation, so the clothes and skin move together. Generated
  textures and loaded maps are disposed when the avatar unloads or changes style.
- The studio preview adds a procedural RoomEnvironment PMREM light probe plus warm key, cool fill
  and rim lights, with stronger skin normal response and tuned roughness, so skin and fabric show
  soft specular highlights and less flat shading without any external HDR files.
- Displacements are visually amplified for the small on-screen character and clamped to the
  model's documented limits; softness and damping are exposed only as the model's documented
  ranges.
- `RocketboxAvatar3D` builds a Gaussian chest weight map on the body
  mesh's rest pose around the two chest centres (derived from the spine and upper-arm bones),
  maps each vertex's skinning linear transform into model space, and writes the N3 offset into a
  dynamic position attribute each frame. Turning physics off restores the original geometry
  attribute exactly. The weight map and inverse transforms are computed once per loaded model.
- The port is checked against NatuPy's Python golden fixtures (`tests/fixtures/golden.json`,
  36 volume/condition tables × 8 sampled frames) within `1e-6` mm, plus tests for reset, side
  mirroring, tuning limits, bounded response and drive-from-poses derivatives.
- Coefficient JSON files live in `packages/avatar-physics/data` and are copied to
  `apps/web/public/physics` by `scripts/sync-physics-data.mjs` before web dev/build. They are
  fetched on demand from `/physics/<volume>_<condition>.json`.
- In the client, each animation clip has a looping drive profile derived from the same body bob,
  sway, lean and arm motion through `driveFromPoses` (nine values per frame: specific force,
  angular velocity, angular acceleration). The resulting N3 point displacement moves, tilts and
  gently bulges the clothed chest forms. Clips switch the drive without rebuilding the model.

## Privacy and moderation

- Guest-only identity: no accounts, no photos, no avatar uploads, no voice or video.
- Names and chat text are sanitised for control characters, trimmed and length-capped on the
  server. Chat is capped at 4 messages per 5 s, reactions at one per 500 ms.
- Quick chat and reactions are fixed lists; free text is limited to 100 characters and rendered
  as plain text.

## Expressive avatar system (Phase 8)

### Rig and animation findings

- Both shipped character models (`Female_Adult_08`, `Male_Adult_08`) and the outfit bases expose **67 ARKit blendshapes** (`AA_VI_*` visemes and `AK_01_*`…`AK_52_*` facial shapes: brows, cheeks, eyes, jaw, mouth, nose, tongue, cheek puff). Expressions use these existing shapes through `rocketbox-threejs` `FaceExpression`; models without a shape simply ignore that weight.
- The shared clip packs contain 25 body clips (`idle_breathe`, `idle_look_around`, `yawn`, `talk`, `listen`, `wave`, `knock_door`, `work_table`, …) but **no dedicated facepalm/point/clap/dance clips**. Expressive gestures and dances therefore use an existing base clip plus a procedural additive bone layer (`lib/avatarAnimations.ts` sampled inside `RocketboxAvatar3D`).

### Layers

- **Base clip / idle**: existing `AvatarAnimator` clips and crossfades.
- **Facial expressions**: `AVATAR_EXPRESSIONS` maps happy, shocked, angry, embarrassed, smug, laughing, sad and pouting to ARKit weights plus periodic blinking. Reduced motion or Avatar animations off returns to a neutral paused face.
- **Upper-body / full-body gesture**: `AVATAR_GESTURES` covers facepalm, shrug, pointing, clapping, hands on head, looking away, laughing, celebratory fist pump, frustrated stomp, playful taunt, happy dance, victory dance, embarrassed shuffle and sleepy idle. Gestures fade in/out, are interrupted by higher-priority reaction cues, and are applied to both the main rig and the optional local outfit base.
- **Voice/audio**: independent Mandarin voice layer (below).

### Personalities

`AvatarConfig.personality` is normalised by `@maju-ng/avatar-system` and stored on profiles/lobby seats so all clients agree: **Playful** (big teasing reactions, higher energy and faster delivery), **Tsundere** (pouting/frustration, stomps and fist pumps), and **Elegant** (calm claps, look-aways and controlled delivery). Profiles are selectable in `AvatarOptions` and default through `normalizeAvatarConfig` to Playful.

### Reaction pipeline

- `lib/avatarReactions.ts`: authoritative `recentEvents` → `ReactionResolver` intents (target-seat resolved for all three seats) → `AvatarReactionController` priority queue/interruption/cooldown/frequency/variation. Sequence dedupe uses `GameEvent.seq`; first snapshot, new hand, sequence gaps and `sequenceResetKey` reconnect resets suppress stale replay.
- Event mappings include claimed discards (Pong/Chow/Kong washed through paired declared events once), Kong declarations, robbed Kong, useful viewer draw (viewer-private hand heuristic only), hand win/loss, dangerous discard/mistake, draw, and match win/loss/tie. Manual `ReactionMessage` emotes use the same controller and are seeded on mount/reconnect to avoid replay.
- `lib/useAvatarReactions.ts` runs in `GameScreen` and `SoloClient` (so voice works in 2D fallback too) and passes presentation-only cues into `Table3D`/`RocketboxAvatar3D`; game actions and tile interactions are untouched.

### Mandarin voice infrastructure and current assets

- `lib/avatarVoice.ts` defines `VOICE_MANIFEST` (Mandarin text, translation, duration, priority, cooldown, placeholder flag) and `AvatarVoiceManager` (HTMLAudio preloading/cache, unlock on first gesture, autoplay/missing-asset handling, priority preemption, no-overlap, per-cue cooldown, personality playback-rate/volume profiles, ambient cues). `play` returns the selected line even when muted/off so captions work independently.
- **Accessible captions:** `lib/voiceCaptions.ts` + `VoiceCaptionLayer` show bounded, expiring Mandarin captions with English translation in a reserved strip between the HUD and the table in both 3D and 2D views, so captions never cover avatars or tiles. Controlled by the independent `voiceCaptions` setting; the strip is non-interactive (`pointer-events-none`) and uses `lang="zh-Hans"` + `aria-live="polite"`. Because the bundled WAVs are synthetic placeholder tones, `AvatarVoiceManager` now returns `reason: "placeholder"` and creates no audio elements unless tests/tools explicitly opt in; the intended Mandarin lines still drive captions until recorded voice assets replace the placeholders.
- **Placeholder notice:** recorded Mandarin voice assets are not yet available. The files under `apps/web/public/audio/voice/zh/placeholder/` are small **synthetic placeholder tones** marked `placeholder: true` in the manifest and in Settings. They are not production voice acting and must be replaced by recorded Mandarin clips (keeping manifest text/ids) before release.

### Settings, fallback and performance

- `LocalSettings` persists Avatar animations, Avatar voice, Voice volume (0–1), Reaction frequency (low/normal/high) and Ambient character sounds alongside existing sound/haptics/reduced-motion settings.
- Reduced motion and Avatar animations off hide facial/gesture layers and pause avatar animation; voice remains independently controlled. 2D/WebGL fallback displays the 2D table without 3D expressions, while the reaction controller/voice still runs.
- At most one active cue per seat, bounded queue, cached audio handles and no per-frame React state updates keep the existing table interaction responsive. The runtime gesture sampler uses a preallocated bone buffer (`sampleAvatarGestureInto`) so three avatars do not allocate objects each frame; the legacy allocating wrapper remains for tests. Voice clips are not downloaded at page mount: the first pointer/key gesture unlocks and preloads when voice is enabled, while playback lazily loads/caches individual clips. `RocketboxAvatar3D` disposes face controllers with each loaded avatar; voice elements/listeners/timers are cleaned up on unmount.



## Phase 9 — Character Studio and advanced customisation

### Config v2

`AvatarConfig` now carries `version: 2` plus structured `appearance`, `bodyParams`, `hair`, `outfit` and `accessories` fields while keeping the legacy flat fields (`body`, `skin`, `hairStyle`, `hairColor`, top/bottom/accent colours, `accessory`, `hat`) synchronised for older profiles. `normalizeAvatarConfig` migrates legacy profiles, clamps all numeric ranges 0–1 and only accepts allow-listed ids. Both client and game server run the normaliser; multiplayer lobby snapshots therefore contain the same documented config without arbitrary asset paths.

Catalogues live in `@maju-ng/avatar-system`: 2 models (`Female_Adult_08`/Mira, `Male_Adult_08`/Adam), 6 body presets + 12 channels, 7 skin tones × 3 undertones, 4 appearance-style presets, 12 hair colours, 6 highlight colours, 6 eye colours, 6 lip colours, model-filtered modular outfits across Everyday/Sportswear/Swimwear/Underwear, independent colour palettes with 8 combinations, 10 accessories, 6 character starting presets (3 per model), deterministic-friendly randomisers and saved-outfit helpers.

### Rendering pipeline

- `RocketboxAvatar3D` renders the original high-quality Rocketbox `Female_Adult_08` / `Male_Adult_08` presets (80-bone rig, 67 ARKit facial blendshapes, natural hair geometry and alpha hair cards, photographic maps, fitted base clothing). The former texture-stripped `Outfit_*` base was rejected for visual quality after the Phase 9 overhaul; see `docs/CHARACTER_QUALITY_DIAGNOSIS.md`.
- `lib/characterBody.ts` captures bind-pose skinning transforms and skin-weight regions once, then deforms the continuous body/head meshes for height, build, shoulders, waist, hips, arms, leg length, thigh/calf, and smooth bilateral chest volume/width/projection. Skeleton clips, expressions, gestures/dances and seated table pose are untouched.
- `lib/characterOriginalLook.ts` recolours the original photographic body/head maps and the alpha hair-card texture using semantic masks (`public/avatars/rocketbox/outfit/{f008,m014}_{body,head}_masks.webp`). Fabric wrinkles/stitching, skin pores, hair strands and facial detail are preserved. Legacy `rocketboxOutfit.ts` painter utilities remain for the optional local physics outfit path and tests.
- Modular garment silhouettes and alternate hair geometry are not faked; the Studio presents the fitted original outfit with fabric recolouring and the original realistic hairstyle with colour/highlights, documenting the required replacement assets.
- `components/CharacterAccessories3D.tsx` adds procedural bone-attached accessories that follow the head/neck/wrist bones through idle, reactions, dances and seated poses.
- Body proportions also select the nearest supported NatuPy soft-body volume table; existing soft-body physics, expressions, seated pose, reactions and Mandarin caption/voice pipeline remain compatible.
- `components/CharacterStudio.tsx` powers `/avatar` and the in-room `AvatarSheet` with a live draft: Save commits/persists/broadcasts, Cancel leaves the saved character unchanged.

### Asset capability limitations

The shipped GLBs contain no permanent facial-shape morph targets, no modular rigged hair meshes and no separate cloth meshes. The studio therefore exposes eye colour, lip makeup and hair colour/highlights, while facial-shape, hairstyle-geometry and separate-garment controls are documented as requiring new assets rather than shown as non-functional sliders. Garments are painted on the continuous skinned body surface, which conforms to body sliders and animations without mesh clipping.


### Underwear outfit layer (Studio)

Selecting the Underwear category (for example **Bra & panties**, Bralette & boyshorts, Camisole & briefs, or Vest & briefs) converts the original Rocketbox body texture's baked shirt/trouser regions to smooth skin and paints a fitted undergarment layer from the same body rest-pose surface (resolved in model space and stored in the synced `outfit` config). It uses the customisable top/bottom/accent colour swatches, follows body-proportion deformation and animations, and is visible to all clients in multiplayer. All shipped characters are adults and the layer remains non-explicit.
