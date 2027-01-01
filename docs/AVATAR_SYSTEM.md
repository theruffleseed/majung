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

- `Avatar3D` builds a low-poly figure from rounded primitives: head, hair mesh per style, torso,
  arms (shoulder pivots), legs, feet, hands, plus accessory meshes. Materials are flat shaded
  with the palette colours; no textures are loaded.
- Animation is procedural and driven by `AVATAR_CLIPS`: idle breathing bob, a thinking lean,
  draw/discard arm reaches towards the table, a win raise, a lose slump and a short reaction
  bounce. A reaction from another seat triggers the react clip and a speech bubble near that
  avatar.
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
- The physics model only affects the local rendering of the player's own avatar's torso/clothing
  mesh via a small displacement applied to vertices; it does not change hit boxes, gameplay,
  networking, avatar config, or what other players see.
- The port is checked against NatuPy's Python golden fixtures (`tests/fixtures/golden.json`,
  36 volume/condition tables × 8 sampled frames) within `1e-6` mm, plus tests for reset, side
  mirroring, tuning limits, bounded response and drive-from-poses derivatives.
- Coefficient JSON files live in `packages/avatar-physics/data` and are copied to
  `apps/web/public/physics` by `scripts/sync-physics-data.mjs` before web dev/build. They are
  fetched on demand from `/physics/<volume>_<condition>.json`.
- In the client, the drive vector comes from the procedural idle motion: thorax position and
  orientation are sampled into `driveFromPoses` (nine values per frame: specific force, angular
  velocity, angular acceleration); the resulting displacements for the 19 readout points are
  blended onto the torso mesh. Strength (softness/damping) is exposed only as the model's
  documented ranges.

## Privacy and moderation

- Guest-only identity: no accounts, no photos, no avatar uploads, no voice or video.
- Names and chat text are sanitised for control characters, trimmed and length-capped on the
  server. Chat is capped at 4 messages per 5 s, reactions at one per 500 ms.
- Quick chat and reactions are fixed lists; free text is limited to 100 characters and rendered
  as plain text.
