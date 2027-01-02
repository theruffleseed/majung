# 3D Seated Table Scene Redesign — Inspection & Plan

## Why the current scene looks wrong

- `sit_table_idle` / `sit_down_table` / `sit_chair_idle` clips **already exist** in both `rocketbox-anims-female.glb`
  and `rocketbox-anims-male.glb`. The scene never used them, so opponents were rendered standing.
- In side-by-side scale terms the last square layout had a 4.9-unit table (half `2.45`) with avatars scaled `1.7`
  standing outside at `3.07` units. The tabletop sat at `y = 0.16` with a slab under it — visually a floor platform.
- Camera `[0, 4.7, 6.1]` looking at `[0, 0.7, -0.2]` looks down at roughly 30–40°, reinforcing the tabletop-model look.

## Rig findings

- Seated clip `sit_table_idle` (26.2 s loop, root motion none) poses the female rig at (unscaled model units):
  - pelvis `y ≈ 0.61`, feet/toes at `y ≈ 0.0`, head `y ≈ 1.19`
  - hands `y ≈ 0.76`, forward `z ≈ 0.13–0.15` toward the table; knees/feet forward under the table
- `sit_down_table`, `stand_up_table`, `sit_chair_idle`, `sit_down_chair` are also available; we use `sit_table_idle`
  directly as the looping seated base pose and layer existing facial/upper-body reaction controls on top (lower-body
  gesture bones are filtered in seated mode so legs stay under the table).

## Proposed world dimensions (consistent meters-ish scale)

- Seated avatar scale: `AVATAR_SCALE = 1.3` → seated head ~1.55, pelvis ~0.79, hands ~0.99.
- Table: square `TABLE_HALF = 1.05` (side 2.10), outer frame `1.15`, tabletop surface `TABLE_SURFACE_Y = 0.94`.
  - Wood top slab thickness ~0.12, felt inset ~0.04, apron below (`~0.72–0.88`), four corner legs down to floor.
  - All table tile zones (hand rows, opponent backs, melds, discards, wall ring) scale by `TABLE_LAYOUT_SCALE = 1.05 / 2.45`
    so existing layout relationships/touch logic remain intact while tiles fit the human-scale table.
- Seating: opponents seated at `AVATAR_DISTANCE = TABLE_HALF + 0.06 = 1.11` from centre (hands land ~0.91 radial, inside
  the table edge; chest/torso outside; knees/feet under the tabletop). Chairs share the seat frame transform:
  wood seat base top ~0.68, jade cushion top ~0.70 under pelvis, backrest behind avatar, four slender legs.
  Only the two visible opponents get chairs; the viewer is represented by the camera at the near edge.
- Camera (seated player eye level): base desktop around `[0, 1.65, 2.75]` looking at `[0, 0.90, -0.10]`,
  FOV ~44–48. Narrow/portrait canvases pull back along the same view ray (and slightly widen FOV) to keep both seated
  opponents and the full table in frame without excess empty space. OrbitControls clamp/target updated for the smaller
  scene; zoom/pan preserved.

## Scene composition

- Viewer at near +Z edge, opponents at right (+X) and left (-X) cardinal sides, top (-Z) side empty.
- Table gets rounded timber top, jade felt, wooden apron/legs, subtle inner border; chairs rounded timber with jade cushions.
- Low warm key light, cool rim/fill, subtle floor/rug and soft contact shadows under table/chairs instead of a room.

## Implementation steps

1. Redesign `tableLayout.ts` constants/helpers and scale `tableSequence` wall/tile zones, `TableHand3D`, `TableSequence3D`, `TableTile3D`.
2. Add `seated` base clip support in `RocketboxAvatar3D` (use `sit_table_idle`, filter lower-body gesture offsets, keep expressions/reactions).
3. Rebuild table/chairs/floor/lighting and camera/OrbitControls in `Table3D`.
4. Verify desktop + mobile portrait/landscape screenshots, all three viewer seats, touch tap/drag and tests/build.

## Delivered

- Rebuilt the scene in `TableFurniture3D.tsx` (rounded timber table, jade felt, apron/legs, chairs, rug and soft contact shadows) and `Table3D.tsx` (seated camera, lighting, chairs, seated opponent avatars).
- Added `seated` support to `RocketboxAvatar3D` using the existing `sit_table_idle` clip and lower-body filtering for gestures; no second avatar renderer was created.
- Rescaled the whole table/tile layout around a consistent human-scale table (`tableLayout.ts`, `tableHand3D`/`TableSequence3D`/`tableSequence` constants) while preserving all tile interactions, wall/meld/discard animations and privacy.
- Updated `tests/tableLayout.test.ts`; web tests **63/63** pass, typecheck passes, production build passes, desktop/mobile screenshots and mobile touch tap/drag tests pass.
