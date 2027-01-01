# Avatar system

## Goals and constraints

- Every player gets a recognisable 3D character built from primitives in code. No paid avatar
  APIs, no downloaded character packs, no external textures.
- Avatars are stylised adults. Each has a body preset, skin tone, hair, clothes, accent colour,
  accessory and optional headwear. All choices are ids from `@maju-ng/avatar-system`, validated
  and normalised on both client and server (`normalizeAvatarConfig`), so a profile can never
  smuggle arbitrary geometry, shaders or strings into the room.
- The 2D fallback renders the same palette and accessories as a flat card, so a player without
  WebGL sees who is who.

## Data model

```ts
interface AvatarConfig {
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

`packages/avatar-system` also exports `BODY_PRESETS` (height, build, widths, head scale and the
NatuPy volume used by the optional adult physics layer), colour option tables, `DEFAULT_AVATAR`,
`avatarPalette(config)` and `AVATAR_CLIPS` metadata (`idle`, `thinking`, `draw`, `discard`, `win`,
`lose`, `react`) with duration, loop flag and procedural motion amplitudes.

## Rendering in the web client

- `Avatar3D` builds a smooth, higher-detail procedural figure: a lathe-sculpted torso, rounded
  hips, sculpted arms with sleeves, elbows, hands and fingers, legs and shoes, a shaped head with
  jaw, ears, nose, eyes, brows and lips, layered hair per style, hats, hijab drape, glasses,
  headband and earrings. Segment counts scale with the quality setting (low / medium / high) so
  phones stay responsive while desktop gets a noticeably smoother surface. Materials use the
  palette colours with varied roughness and no external textures.
- Animation is procedural and driven by `AVATAR_CLIPS`: idle breathing bob and sway, a thinking
  lean, draw/discard arm reaches, a win jump with raised arms, a lose slump and a reaction bounce.
  A reaction from another seat triggers the react clip and a speech bubble near that avatar.
- The avatar editor (`/avatar`) and the in-lobby avatar sheet show a live 3D studio preview that
  updates immediately as options change and plays Idle / React / Win clips. The preview also runs
  the local 18+ soft-body simulation when it is enabled in Settings, so the effect can be checked
  before entering a game; without WebGL it falls back to the SVG avatar card.
- Seats face the centre table: the local player sits at the bottom, the next seat is on the right
  and the previous seat is on the left, matching the 2D HUD positions. Turn order runs
  right (next) then left (previous) then back to the viewer.
- Quality settings scale device pixel ratio and antialiasing for phones. A WebGL probe falls back
  to the 2D table automatically; the player can also force 2D in settings.

## GLB / VRM boundary

No GLB or VRM files ship with the project. The client keeps one boundary, `AvatarRigAdapter`
(`packages/avatar-system`), with `kind: "procedural" | "glb" | "vrm"`, `setClip(clip)` and
`dispose()`. A self-hosted GLB/VRM can later be loaded in `Avatar3D` behind the same clip ids and
palette without touching game or lobby code. The adapter contract is deliberately renderer
agnostic.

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
- The physics model only affects local rendering of the player's own avatar's clothed chest forms
  in the table and studio preview; it does not change hit boxes, gameplay, networking, avatar
  config, or what other players see. Displacements are visually amplified for the small on-screen
  character and clamped to the model's documented limits; softness and damping are exposed only
  as the model's documented ranges.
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
