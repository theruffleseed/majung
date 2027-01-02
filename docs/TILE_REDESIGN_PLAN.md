# Realistic Mahjong Tile Redesign — Inspection, Plan & Implementation

## Implementation status (complete)

Implemented on `feat/physical-table-ux-phase-0`:

- `TableTile3D.tsx` now builds every tile from two rounded, beveled physical slabs:
  an ivory/porcelain face layer (`TILE_FACE_THICKNESS = 0.018`) and a jade-green resin
  back layer (`TILE_BACK_THICKNESS = 0.034`), with flush face/back artwork overlays and
  shared cached geometries/materials (`tileGeometry.ts`, `tileTexture.ts`).
- Face and back materials use `meshPhysicalMaterial` with clearcoat (`0.55`), low
  roughness, tuned env response and procedural porcelain micro-bump. Textures are
  generated locally at `256 × 352` and cached per tile kind/back.
- Canonical tile size is `0.125 × 0.170 × 0.052` across hands, opponent backs, discards,
  melds, wall and animation ghosts.
- Local concealed hand stands upright with an 8° backward lean and readable faces;
  opponent concealed hands stand upright showing the green back layer only from the
  public `handCount`. Dragged hand tiles flatten as they follow the pointer; selected
  tiles lift `0.85 × thickness`.
- Discards and melds lie flat face-up; wall tiles sit in two flush face-down layers
  (`WALL_LAYER_OFFSET = TILE_THICKNESS + 0.001`) with side runs rotated radially.
- 2D fallback, privacy, animation endpoints, tap-twice/drag discard and camera/orbit
  behavior are unchanged.

### Verification

- `pnpm --filter @maju-ng/web typecheck` passed.
- `pnpm --filter @maju-ng/web test` passed (66 tests), including new canonical-size,
  wall-stack flushness and cached rounded-geometry assertions.
- Production Next build (`next build --webpack`) succeeded.
- Headless Chromium + Xvfb screenshots verified desktop and mobile rendering (two-tone
  layers, upright hand, green opponent backs, two-layer wall, gloss highlights) with no
  console/page errors.
- Mobile touch verification passed: tap-twice discard (14→13 tiles) and drag-to-discard
  (14→13 tiles); selected tile lift and drag ghost were visually checked.

## Current implementation (findings)

- `components/TableTile3D.tsx` draws every 3D tile as:
  - one sharp `boxGeometry` with a flat cream body (`#e6dcc7`, roughness `0.9`), and
  - one flat `planeGeometry` with a `CanvasTexture` face floating `0.002` above the top.
- There is **no physical green back layer**: face-down tiles only show a green printed rectangle on a cream texture (`tileTexture.ts`), and side edges stay uniformly cream. Tile faces are flat matte planes (roughness `0.82`) with no bevel, clearcoat or normal/roughness variation.
- Face textures are generated at `144 × 200` px and cached per tile kind; back texture is shared.
- Tile dimensions are inconsistent per zone (`tableLayout.ts`):
  - hands `0.1286 × 0.1886 × 0.024`
  - opponent backs `0.1157 × 0.1629 × 0.024`
  - discards `0.1371 × 0.1886 × 0.024`
  - melds `0.1329 × 0.1843 × 0.024`
  - wall `0.1286 × 0.1714 × 0.024`
- Wall stacks offset layer 2 by `WALL_LAYER_OFFSET = 0.030`, which is **larger than tile thickness `0.024`**, leaving visible gaps/floating layers.
- Placement is already square-table/cardinal-seat based; hands and opponent hands lie flat, while discards/melds lie flat and walls stack in two layers.
- Scene uses real lights and PBR materials elsewhere; tiles do not yet exploit specular/clearcoat, environment or bevel highlights.

## Design direction

Replicate a premium **two-tone resin/acrylic mahjong tile**:

- **Ivory/porcelain white face layer** on the top/front (~35–40% of thickness) with a fine warm off-white gradient, subtle speckle/porcelain variation, crisp engraved border and traditional painted inks (red/green/blue/black).
- **Deep jade green back layer** (~60–65% of thickness) — rich emerald/jade resin, not felt green — forming the visible back of face-down tiles, the lower edge stripe on face-up tiles and the back of standing hands. Subtle embossed geometric/cloud motif instead of the current flat icon.
- **Visible layer seam / rounded bevel** on all edges so the green and white layers read clearly from the seated camera, not as a sticker on a box.
- **Glossy shine**: `meshPhysicalMaterial` with clearcoat (`clearcoat ~0.45–0.6`, `clearcoatRoughness ~0.18–0.28`), tuned roughness/highlights, subtle normal/bump from generated maps, and specular-friendly key/rim lighting. Keep mobile-friendly (no per-tile realtime shadows or expensive shaders).
- Faces remain generated locally/cached (`tileTexture.ts`) with higher-resolution colour + normal/roughness maps; no external image/API dependencies. Add matching treatment to the 2D SVG palette if needed for visual consistency.

## Proposed canonical size and proportions

Use one canonical physical tile size across all zones (instead of five mismatched footprints), scaled to the existing 2.1-unit square table:

- Width `TILE_W = 0.125`
- Depth/height `TILE_D = 0.170` (14 hand tiles with 1.06–1.08 spacing fit inside the 2.1 side)
- Thickness `TILE_T = 0.052` (≈42% of width, chunkier and visibly glossy; replaces `0.024`)
- Layer split: green back `~0.66 × T`, ivory face `~0.34 × T`; tiny seam line.
- Wall two-layer offset = `TILE_T + 0.001` (fixes floating stacks); wall markers sit above the top tile.
- Hand row radial/discard/meld/wall positions recalculated from canonical `TILE_W/TILE_D/TILE_T` and checked for no overlaps inside `TABLE_HALF = 1.05`.
- Selection/drag lifts recalibrated to thickness (implemented selected lift `0.85 × TILE_T`, dragged lift `1.45 × TILE_T`); drag plane/drop ring unchanged.

## Placement on the table

- **Local hand:** stand tiles upright at the near edge (slight backward tilt toward the camera, readable faces, thickness/shine visible); keep sorted order, stable visual IDs, tap-twice and drag-to-discard. Selected tile rises/tilts slightly; dragged tile follows pointer and returns on reject.
- **Opponent concealed hands:** stand upright facing the opponent, so the viewer sees the **green back layer** row; still rendered from public `handCount` only (no tile kinds).
- **Discards:** flat face-up in neat per-seat rows, all facing the table centre; consistent spacing; last discard highlight lifts/glows above the felt.
- **Melds:** flat face-up near each player's edge, grouped with clear gaps; claimed tile can be rotated 90° or marked consistently without covering neighbours.
- **Wall:** two layers of face-down green-backed tiles in the existing 6×6 border ring, second layer directly on top (no float/gap), head/tail markers and ghost draw/replacement animations sized to the canonical tile.
- **Bonus / offered Fei:** flat face-up near the seat corner, same canonical size, no overlap with hand/meld zones.
- Preserve viewer-relative cardinal seat mapping, animation triggers, privacy and 2D fallback.

## Geometry / performance plan

- Create cached rounded/beveled tile geometry per canonical size (and upright orientation if needed) instead of instancing a new extruded geometry per tile; share green-back, ivory-side and face materials across tiles, with cached face textures per tile kind.
- Use a two-mesh or grouped-material tile (green back slab + ivory face slab with top map only) to keep draw calls low on mobile; no per-frame allocations.
- Generate face/back `CanvasTexture`s at `256 × 352` (or nearest crisp power-friendly size) with anisotropy tuned to device caps; dispose/reuse cached textures consistently.
- Add subtle normal/bump/roughness variation via generated maps; tune existing key/fill/rim lights for a clean specular highlight on glossy tiles without blowing out faces. Optional lightweight environment probe only if needed and perf-tested.

## Verification plan

- Unit tests for canonical size/fit/overlap/wall-layer offset/tile zones and texture generation (shape/dimensions/cache) in browserless Node where possible.
- Desktop + mobile portrait/landscape screenshots of Solo and a 3-player room, before/after comparison from all three viewer seats.
- Touch tap-twice, drag discard, selection/lift, wall draw/replacement ghost, discard/meld placement, hidden opponent tiles, 2D fallback, orbit zoom/pan.
- Performance check on mobile emulation and existing suite (`pnpm typecheck`, web tests, production build). No engine/rules/protocol changes.
