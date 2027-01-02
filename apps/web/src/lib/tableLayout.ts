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

/** Tight-but-readable spacing for upright hand rows and opponent backs. */
export const HAND_ROW_SPACING = 1.04;

/** Flat row of tiles along one side of the square table, facing inward. */
export function rowPlacements(
  count: number,
  frame: SquareSeatFrame,
  radial: number,
  tileWidth: number,
  spacing = HAND_ROW_SPACING,
): Array<{ x: number; z: number; rotationY: number }> {
  if (count <= 0) return [];
  const step = Math.max(0.04, tileWidth * spacing);
  return Array.from({ length: count }, (_, index) => {
    const tangent = (index - (count - 1) / 2) * step;
    const [x, z] = localToWorld(frame, radial, tangent);
    return { x, z, rotationY: frame.angle };
  });
}

export interface MeldLike {
  type: string;
  tiles: readonly string[];
}

export interface MeldTilePlacement<T extends MeldLike> {
  meld: T;
  meldIndex: number;
  tileIndex: number;
  tile: T["tiles"][number];
  /** Seat-frame radial (towards that player's side). */
  radial: number;
  /** Seat-frame tangent (+ is the player's right). */
  tangent: number;
  x: number;
  z: number;
  rotationY: number;
}

/**
 * Places each player's exposed melds on the outer shelf of their own side.
 * Chow and kong groups are anchored at that player's lower-right corner and
 * grow leftwards; pongs stay centred on the player's own side (or in the
 * remaining left space when chow/kong groups share the shelf).
 */
export function meldPlacements<T extends MeldLike>(
  melds: readonly T[],
  frame: SquareSeatFrame,
): Array<MeldTilePlacement<T>> {
  if (melds.length === 0) return [];
  const width = TILE_WIDTH;
  const step = MELD_TILE_STEP;
  const gap = MELD_GROUP_GAP;
  const edgeLimit = TABLE_HALF - MELD_EDGE_MARGIN;
  const centerLimit = edgeLimit - width / 2;
  const groupWidth = (n: number): number => Math.max(0, n - 1) * step + width;
  const totalWidth = (groups: readonly T[]): number =>
    groups.reduce((sum, group) => sum + groupWidth(group.tiles.length), 0) +
    Math.max(0, groups.length - 1) * gap;

  const cornerGroups = melds
    .map((meld, meldIndex) => ({ meld, meldIndex }))
    .filter((entry) => entry.meld.type !== "PONG");
  const pongGroups = melds
    .map((meld, meldIndex) => ({ meld, meldIndex }))
    .filter((entry) => entry.meld.type === "PONG");

  const out: Array<MeldTilePlacement<T>> = [];
  const placeGroups = (groups: Array<{ meld: T; meldIndex: number }>, leftEdge: number): number => {
    let cursor = leftEdge + width / 2;
    for (const { meld, meldIndex } of groups) {
      for (let tileIndex = 0; tileIndex < meld.tiles.length; tileIndex++) {
        const tangent = cursor + tileIndex * step;
        const [x, z] = localToWorld(frame, MELD_ROW_RADIAL, tangent);
        out.push({
          meld,
          meldIndex,
          tileIndex,
          tile: meld.tiles[tileIndex]!,
          radial: MELD_ROW_RADIAL,
          tangent,
          x,
          z,
          rotationY: frame.angle,
        });
      }
      cursor += Math.max(0, meld.tiles.length - 1) * step + width + gap;
    }
    return cursor - gap + width / 2 - width / 2;
  };

  const cornerWidth = totalWidth(cornerGroups.map((entry) => entry.meld));
  const cornerLeft = cornerGroups.length > 0 ? edgeLimit - cornerWidth : edgeLimit;
  if (cornerGroups.length > 0) {
    placeGroups(cornerGroups, cornerLeft);
  }

  if (pongGroups.length > 0) {
    const pongWidth = totalWidth(pongGroups.map((entry) => entry.meld));
    let pongLeft: number;
    if (cornerGroups.length > 0) {
      const availableLeft = -edgeLimit;
      const availableRight = cornerLeft - gap;
      const availableWidth = Math.max(0, availableRight - availableLeft);
      pongLeft = availableWidth >= pongWidth
        ? availableLeft + (availableWidth - pongWidth) / 2
        : availableLeft;
    } else {
      pongLeft = -pongWidth / 2;
    }
    placeGroups(pongGroups, pongLeft);
  }

  // Guard against any pathological overflow from malformed large meld arrays.
  return out.map((entry) => ({
    ...entry,
    tangent: Math.max(-centerLimit, Math.min(centerLimit, entry.tangent)),
  }));
}

/** Canonical physical tile dimensions (one size for all table zones). */
export const TILE_WIDTH = 0.125;
export const TILE_DEPTH = 0.17;
export const TILE_THICKNESS = 0.052;
export const TILE_BACK_THICKNESS = 0.034;
export const TILE_FACE_THICKNESS = TILE_THICKNESS - TILE_BACK_THICKNESS;
export const TILE_BEVEL_RADIUS = 0.011;
export const TILE_UPRIGHT_TILT = (8 * Math.PI) / 180;

/** Tile-zone constants shared by Table3D, TableHand3D, TableSequence3D and tableSequence. */
export const HAND_TILE_WIDTH = TILE_WIDTH;
export const HAND_TILE_DEPTH = TILE_DEPTH;
export const HAND_TILE_HEIGHT = TILE_THICKNESS;
export const HAND_ROW_RADIAL = 0.805;
export const OPPONENT_HAND_TILE_WIDTH = TILE_WIDTH;
export const OPPONENT_HAND_TILE_DEPTH = TILE_DEPTH;
export const OPPONENT_HAND_TILE_HEIGHT = TILE_THICKNESS;
export const OPPONENT_HAND_RADIAL = 0.805;
export const MELD_TILE_WIDTH = TILE_WIDTH;
export const MELD_TILE_DEPTH = TILE_DEPTH;
export const MELD_TILE_HEIGHT = TILE_THICKNESS;
/** Outer-edge meld shelf between the hand row and the table rim. */
export const MELD_ROW_RADIAL = 0.955;
/** Grouped meld tiles sit flush with slight overlap so even 4 kongs fit one edge. */
export const MELD_TILE_STEP = 0.115;
export const MELD_GROUP_GAP = 0.018;
export const MELD_EDGE_MARGIN = 0.02;
export const BONUS_TILE_WIDTH = TILE_WIDTH;
export const BONUS_TILE_DEPTH = TILE_DEPTH;
export const BONUS_RADIAL = 0.62;
export const BONUS_TANGENT = 0.84;
export const DISCARD_START_RADIAL = 0.685;
export const DISCARD_ROW_STEP = 0.175;
export const DISCARD_COLUMN_STEP = 0.137;
export const DISCARD_COLUMNS = 8;
export const DISCARD_TILE_WIDTH = TILE_WIDTH;
export const DISCARD_TILE_DEPTH = TILE_DEPTH;
export const WALL_TILE_WIDTH = TILE_WIDTH;
export const WALL_TILE_DEPTH = TILE_DEPTH;
export const WALL_TILE_HEIGHT = TILE_THICKNESS;
export const WALL_CELL_STEP = 0.132;
export const WALL_LAYER_OFFSET = TILE_THICKNESS + 0.001;
export const WALL_MARKER_RADIUS = 0.14;
const S = TABLE_LAYOUT_SCALE;
export const WALL_ANIMATION_ARC = 0.7 * S;
export const WALL_ANIMATION_ARC_SMALL = 0.55 * S;
export const WALL_ANIMATION_ARC_MELD = 0.5 * S;
