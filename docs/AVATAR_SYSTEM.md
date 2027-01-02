# Avatar system

## Goals and constraints

- Every player gets a recognisable 3D character. The default presets are self-hosted, realistic
  human avatars from the Microsoft Rocketbox library (MIT), converted by `rocketbox-threejs` and
  stored under `apps/web/public/avatars/rocketbox/`. The original procedural figure remains
  available as the "Custom (procedural)" option. No paid avatar API or third-party runtime
  service is used.
- All choices are ids from `@maju-ng/avatar-system`, validated and normalised on both client and
  server (`normalizeAvatarConfig`), so a profile can never smuggle arbitrary geometry, shaders,
  URLs or strings into the room.
- The 2D fallback and non-WebGL surfaces show the Rocketbox thumbnail for realistic presets, or
  the same palette and accessories as a flat SVG card for the procedural figure, so a player
  without WebGL still sees who is who.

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
  hat: "none" | "songkok" | "hijab" | "cap" | "kain";
}
```

The styling fields (`body`, skin, hair, colours, accessory, hat) are read by the procedural
model. A realistic preset is a complete ready-made look; the editor hides the procedural-only
styling controls while a realistic model is active. Profiles saved before `model` existed are
migrated to `Female_Adult_08` by `normalizeAvatarConfig`; `"procedural"` selects the custom
figure.

`packages/avatar-system` exports:

- `AVATAR_MODELS`: the realistic presets (`Female_Adult_01`, `03`, `06`, `08`, `15`, `17`,
  `Male_Adult_04`, `08`) plus `procedural`, each with a label, thumbnail path and, for realistic
  presets, the NatuPy one-breast volume used by the optional adult physics layer.
- `BODY_PRESETS` (height, build, widths, head scale and NatuPy volume for the procedural model),
  colour option tables, `DEFAULT_AVATAR`, `avatarModel(id)`, `isRealisticModel(id)`,
  `avatarPalette(config)` and `AVATAR_CLIPS` metadata (`idle`, `thinking`, `draw`, `discard`,
  `win`, `lose`, `react`).

## Rendering in the web client

- `Avatar3D` is a small switch: realistic presets render through `RocketboxAvatar3D`, and
  `procedural` renders through `ProceduralAvatar3D`.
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
- `ProceduralAvatar3D` builds a smooth lathe-sculpted figure with layered hair, hats, glasses and
  clothing from the palette. Its animation is procedural and driven by `AVATAR_CLIPS`: idle
  breathing bob and sway, thinking lean, draw/discard arm reaches, win jump and lose slump.
- `AvatarPreview` uses the Rocketbox WebP thumbnail cropped to a portrait frame for realistic
  presets, and the SVG figure for procedural avatars. `LiveAvatarPreview` mounts the live R3F
  studio preview with an accessible thumbnail/SVG fallback, so it works before hydration and
  without WebGL.
- The avatar editor (`/avatar`) and the in-lobby avatar sheet share `AvatarOptions`: a character
  picker with the realistic thumbnails and the Custom (procedural) option, the live 3D studio
  preview, and Idle / React / Win preview controls. The studio preview uses `OrbitControls`:
  drag to rotate around the avatar, drag with two fingers (or right mouse button) to pan,
  pinch (touch) or scroll (mouse) to zoom, with the pan target radius and vertical angles
  clamped so the avatar cannot be lost off-screen. When a realistic model is selected the live preview
  updates immediately and the physics layer can be checked before entering a game.
- Seats face the centre table: the local player sits at the bottom, the next seat is on the right
  and the previous seat is on the left, matching the 2D HUD positions. Turn order runs right
  (next) then left (previous) then back to the viewer.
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
- For realistic avatars the outfit layer keeps the selected avatar's head, face and hair, and
  swaps in the skinned sports-body base derived from Rocketbox `Sports_Female_01` /
  `Sports_Male_01` (same 80-bone rig and bone positions, so both animate in lockstep). That body
  has real exposed-skin geometry instead of recoloured shirt/jeans geometry. Its cleaned
  2048px photographic skin colour, normal and roughness maps are loaded from
  `/avatars/rocketbox/outfit/` and retinted with per-channel detail preservation to match the
  selected preset's skin tone.
- Disconnected leftover swimwear shells (the original halter neck loop and side/back tie strips)
  are filtered out of the base body geometry at load, and the base head's low neck/collar
  triangles are kept as a skinned skin filler under the selected head so no gaps or background
  show through at the collar, shoulders or chest. Those were the sources of clipping and
  "missing polygon" artifacts when switching heads or animating arms.
- Outfit albedo is painted on-device at 2048px over the base body's UV surface: tank top, bra,
  sports bra, briefs and bikini shapes are evaluated from bind-pose coordinates, with woven cloth
  variation and matching trim. Bra/sports straps are narrow continuous bands over the shoulder
  and down the back. The same base body receives the NatuPy chest deformation, so the clothes and
  skin move together. Normal/roughness maps stay shared, generated textures are disposed when the
  avatar unloads or changes style, and the procedural avatar uses the same palette on its
  primitive geometry.
- The studio preview adds a procedural RoomEnvironment PMREM light probe plus warm key, cool fill
  and rim lights, with stronger skin normal response and tuned roughness, so skin and fabric show
  soft specular highlights and less flat shading without any external HDR files.
- Displacements are visually amplified for the small on-screen character and clamped to the
  model's documented limits; softness and damping are exposed only as the model's documented
  ranges.
- For procedural avatars the N3 offset moves and tilts the separate clothed chest forms. For
  realistic Rocketbox avatars, `RocketboxAvatar3D` builds a Gaussian chest weight map on the body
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
