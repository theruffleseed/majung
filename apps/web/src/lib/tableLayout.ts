/**
 * Square three-player table layout.
 *
 * Seat-relative frames: 0 = viewer (bottom, +Z), 1 = next (right, +X),
 * 2 = previous (left, -X). The top (-Z) side stays empty so each character
 * occupies one side of the square table and the fourth side is open.
 */
export const TABLE_HALF = 1.05;
export const TABLE_SIDE = TABLE_HALF * 2;
/** Uniform scale from the previous tabletop layout to the human-scale table. */
export const TABLE_LAYOUT_SCALE = TABLE_HALF / 2.45;
export const TABLE_OUTER_HALF = TABLE_HALF + 0.24 * TABLE_LAYOUT_SCALE;

/** Height of the playing surface from the floor (metres-ish world units). */
export const TABLE_SURFACE_Y = 0.94;
export const TABLE_TOP_SLAB_HEIGHT = 0.16;
export const TABLE_APRON_HEIGHT = 0.16;
export const TABLE_LEG_HEIGHT = TABLE_SURFACE_Y - TABLE_TOP_SLAB_HEIGHT;

export interface SquareSeatFrame {
  u: [number, number];
  t: [number, number];
  angle: number;
}

const SEAT_FRAMES: readonly SquareSeatFrame[] = [
  { u: [0, 1], t: [1, 0], angle: 0 },
  { u: [1, 0], t: [0, -1], angle: Math.PI / 2 },
  { u: [-1, 0], t: [0, 1], angle: -Math.PI / 2 },
];

export function seatFrame(rel: number): SquareSeatFrame {
  const index = ((Math.round(rel) % 3) + 3) % 3;
  return SEAT_FRAMES[index]!;
}

export function localToWorld(
  frame: { u: [number, number]; t: [number, number] },
  radial: number,
  tangent: number,
): [number, number] {
  return [
    frame.u[0] * radial + frame.t[0] * tangent,
    frame.u[1] * radial + frame.t[1] * tangent,
  ];
}

/** Seated avatar presentation constants (unscaled sit_table_idle rig measurements). */
export const AVATAR_SCALE = 1.3;
/** Seated avatar root distance from table centre: outside the table edge, knees under the top. */
export const AVATAR_SIDE_OFFSET = 0.06;
export const AVATAR_DISTANCE = TABLE_HALF + AVATAR_SIDE_OFFSET;
export const SEATED_PELVIS_Y = 0.611;
export const SEATED_HANDS_Y = 0.762;
export const SEATED_HEAD_Y = 1.192;
export const SEATED_HANDS_FORWARD = 0.153;
/** Approximate unscaled chest height on the seated Rocketbox rigs. */
export const AVATAR_CHEST_HEIGHT = 0.95;

/** Chair dimensions aligned with the seated avatar. */
export const CHAIR_SEAT_HEIGHT = 0.61;
export const CHAIR_CUSHION_TOP = 0.70;
export const CHAIR_BACK_HEIGHT = 1.34;
export const CHAIR_HALF_WIDTH = 0.32;
export const CHAIR_DEPTH = 0.58;

/** Flat row of tiles along one side of the square table, facing inward. */
export function rowPlacements(
  count: number,
  frame: SquareSeatFrame,
  radial: number,
  tileWidth: number,
  spacing = 1.08,
): Array<{ x: number; z: number; rotationY: number }> {
  if (count <= 0) return [];
  const step = Math.max(0.04, tileWidth * spacing);
  return Array.from({ length: count }, (_, index) => {
    const tangent = (index - (count - 1) / 2) * step;
    const [x, z] = localToWorld(frame, radial, tangent);
    return { x, z, rotationY: frame.angle };
  });
}

/** Tile-zone constants shared by Table3D, TableHand3D, TableSequence3D and tableSequence. */
const S = TABLE_LAYOUT_SCALE;
export const HAND_TILE_WIDTH = 0.3 * S;
export const HAND_TILE_DEPTH = 0.44 * S;
export const HAND_TILE_HEIGHT = 0.056 * S;
export const HAND_ROW_RADIAL = TABLE_HALF - 0.34 * S;
export const OPPONENT_HAND_TILE_WIDTH = 0.27 * S;
export const OPPONENT_HAND_TILE_DEPTH = 0.38 * S;
export const OPPONENT_HAND_TILE_HEIGHT = 0.056 * S;
export const OPPONENT_HAND_RADIAL = TABLE_HALF - 0.32 * S;
export const MELD_TILE_WIDTH = 0.31 * S;
export const MELD_TILE_DEPTH = 0.43 * S;
export const MELD_ROW_RADIAL = TABLE_HALF - 0.76 * S;
export const BONUS_RADIAL = TABLE_HALF - 0.55 * S;
export const BONUS_TANGENT = 1.35 * S;
export const DISCARD_START_RADIAL = TABLE_HALF - 1.13 * S;
export const DISCARD_ROW_STEP = 0.44 * S;
export const DISCARD_COLUMN_STEP = 0.36 * S;
export const DISCARD_COLUMNS = 8;
export const DISCARD_TILE_WIDTH = 0.32 * S;
export const DISCARD_TILE_DEPTH = 0.44 * S;
export const WALL_TILE_WIDTH = 0.3 * S;
export const WALL_TILE_DEPTH = 0.4 * S;
export const WALL_TILE_HEIGHT = 0.056 * S;
export const WALL_CELL_STEP = 0.36 * S;
export const WALL_LAYER_OFFSET = 0.07 * S;
export const WALL_MARKER_RADIUS = 0.31 * S;
export const WALL_ANIMATION_ARC = 0.7 * S;
export const WALL_ANIMATION_ARC_SMALL = 0.55 * S;
export const WALL_ANIMATION_ARC_MELD = 0.5 * S;
