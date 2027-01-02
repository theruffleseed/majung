/**
 * Square three-player table layout.
 *
 * Seat-relative frames: 0 = viewer (bottom, +Z), 1 = next (right, +X),
 * 2 = previous (left, -X). The top (-Z) side stays empty so each character
 * occupies one side of the square table and the fourth side is open.
 */
export const TABLE_HALF = 2.45;
export const TABLE_SIDE = TABLE_HALF * 2;
export const TABLE_OUTER_HALF = TABLE_HALF + 0.24;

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

/** Avatar presentation constants: larger characters on the three occupied sides. */
export const AVATAR_SCALE = 1.7;
/** Distance of the avatar centre beyond the table edge; keeps torso/chest clear of the tabletop. */
export const AVATAR_SIDE_OFFSET = 0.62;
export const AVATAR_DISTANCE = TABLE_HALF + AVATAR_SIDE_OFFSET;
/** Approximate unscaled chest height on the 1.7m-class Rocketbox rigs. */
export const AVATAR_CHEST_HEIGHT = 1.25;

/** Flat row of tiles along one side of the square table, facing inward. */
export function rowPlacements(
  count: number,
  frame: SquareSeatFrame,
  radial: number,
  tileWidth: number,
  spacing = 1.08,
): Array<{ x: number; z: number; rotationY: number }> {
  if (count <= 0) return [];
  const step = Math.max(0.09, tileWidth * spacing);
  return Array.from({ length: count }, (_, index) => {
    const tangent = (index - (count - 1) / 2) * step;
    const [x, z] = localToWorld(frame, radial, tangent);
    return { x, z, rotationY: frame.angle };
  });
}

/** Tile-zone constants shared by Table3D, TableHand3D and tableSequence. */
export const HAND_TILE_WIDTH = 0.3;
export const HAND_TILE_DEPTH = 0.44;
export const HAND_ROW_RADIAL = TABLE_HALF - 0.34;
export const OPPONENT_HAND_TILE_WIDTH = 0.27;
export const OPPONENT_HAND_TILE_DEPTH = 0.38;
export const OPPONENT_HAND_RADIAL = TABLE_HALF - 0.32;
export const MELD_ROW_RADIAL = TABLE_HALF - 0.76;
export const BONUS_RADIAL = TABLE_HALF - 0.55;
export const BONUS_TANGENT = 1.35;
export const DISCARD_START_RADIAL = TABLE_HALF - 1.13;
export const DISCARD_ROW_STEP = 0.44;
export const DISCARD_COLUMN_STEP = 0.36;
export const DISCARD_COLUMNS = 8;
export const DISCARD_TILE_WIDTH = 0.32;
export const DISCARD_TILE_DEPTH = 0.44;
