import type { Ruleset } from "@maju-ng/rulesets";

export type TileKind =
  | `${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}d`
  | "E"
  | "S"
  | "W"
  | "N"
  | "Rd"
  | "Gn"
  | "Wh"
  | "F1"
  | "F2"
  | "F3"
  | "F4"
  | "S1"
  | "S2"
  | "S3"
  | "S4"
  | "A1"
  | "A2"
  | "A3"
  | "A4"
  | "P1"
  | "P2"
  | "P3"
  | "P4"
  | "FEI";

export type Tile = TileKind;

/** 16 natural tile types that can appear in a hand/set, in stable index order. */
export const NATURAL_KINDS: TileKind[] = [
  "1d", "2d", "3d", "4d", "5d", "6d", "7d", "8d", "9d",
  "E", "S", "W", "N",
  "Rd", "Gn", "Wh",
];

export const DOT_KINDS: TileKind[] = ["1d", "2d", "3d", "4d", "5d", "6d", "7d", "8d", "9d"];
export const WIND_KINDS: TileKind[] = ["E", "S", "W", "N"];
export const DRAGON_KINDS: TileKind[] = ["Rd", "Gn", "Wh"];
export const FLOWER_KINDS: TileKind[] = ["F1", "F2", "F3", "F4"];
export const SEASON_KINDS: TileKind[] = ["S1", "S2", "S3", "S4"];
export const ANIMAL_KINDS: TileKind[] = ["A1", "A2", "A3", "A4"];
export const FACE_KINDS: TileKind[] = ["P1", "P2", "P3", "P4"];
export const NUMBERED_BONUS_KINDS: TileKind[] = [...FLOWER_KINDS, ...SEASON_KINDS];
export const BONUS_KINDS: TileKind[] = [
  ...FLOWER_KINDS,
  ...SEASON_KINDS,
  ...ANIMAL_KINDS,
  ...FACE_KINDS,
];
export const FEI: TileKind = "FEI";

const NATURAL_INDEX = new Map<TileKind, number>(NATURAL_KINDS.map((k, i) => [k, i]));

export function naturalIndex(kind: TileKind): number {
  const i = NATURAL_INDEX.get(kind);
  if (i === undefined) throw new Error(`${kind} is not a natural tile`);
  return i;
}

export function kindFromIndex(index: number): TileKind {
  const kind = NATURAL_KINDS[index];
  if (!kind) throw new Error(`No natural tile at index ${index}`);
  return kind;
}

export function isDot(kind: TileKind): boolean {
  // "Rd" (Red dragon) also ends in "d", so check the rank digit explicitly.
  return kind.length === 2 && kind[1] === "d" && kind[0] >= "1" && kind[0] <= "9";
}

export function dotRank(kind: TileKind): number | null {
  return isDot(kind) ? Number(kind[0]) : null;
}

export function isWind(kind: TileKind): boolean {
  return kind === "E" || kind === "S" || kind === "W" || kind === "N";
}

export function isDragon(kind: TileKind): boolean {
  return kind === "Rd" || kind === "Gn" || kind === "Wh";
}

export function isHonor(kind: TileKind): boolean {
  return isWind(kind) || isDragon(kind);
}

export function isFlower(kind: TileKind): boolean {
  return kind === "F1" || kind === "F2" || kind === "F3" || kind === "F4";
}

export function isSeason(kind: TileKind): boolean {
  return kind === "S1" || kind === "S2" || kind === "S3" || kind === "S4";
}

export function isNumberedBonus(kind: TileKind): boolean {
  return isFlower(kind) || isSeason(kind);
}

export function isAnimal(kind: TileKind): boolean {
  return kind === "A1" || kind === "A2" || kind === "A3" || kind === "A4";
}

export function isFace(kind: TileKind): boolean {
  return kind === "P1" || kind === "P2" || kind === "P3" || kind === "P4";
}

export function isBonus(kind: TileKind): boolean {
  return isNumberedBonus(kind) || isAnimal(kind) || isFace(kind);
}

export function isFei(kind: TileKind): boolean {
  return kind === FEI;
}

export function isNatural(kind: TileKind): boolean {
  return NATURAL_INDEX.has(kind);
}

export function bonusNumber(kind: TileKind): number {
  if (!isNumberedBonus(kind)) return 0;
  return Number(kind[1]);
}

export const STANDARD_TILE_COUNTS: Record<TileKind, number> = {
  "1d": 4, "2d": 4, "3d": 4, "4d": 4, "5d": 4, "6d": 4, "7d": 4, "8d": 4, "9d": 4,
  E: 4, S: 4, W: 4, N: 4,
  Rd: 4, Gn: 4, Wh: 4,
  F1: 1, F2: 1, F3: 1, F4: 1,
  S1: 1, S2: 1, S3: 1, S4: 1,
  A1: 1, A2: 1, A3: 1, A4: 1,
  P1: 1, P2: 1, P3: 1, P4: 1,
  FEI: 4,
};

/** Build the physical tile inventory for a ruleset. Total for KL: 84. */
export function buildTileInventory(ruleset: Ruleset): TileKind[] {
  const tiles: TileKind[] = [];
  const push = (kind: TileKind, count: number) => {
    for (let i = 0; i < count; i++) tiles.push(kind);
  };
  if (!ruleset.tiles.suits.includes("dot")) {
    throw new Error("Only the Dots suit is supported by the Malaysian 3P ruleset");
  }
  for (const kind of DOT_KINDS) push(kind, 4);
  if (ruleset.tiles.includeWinds) for (const kind of WIND_KINDS) push(kind, 4);
  if (ruleset.tiles.includeDragons) for (const kind of DRAGON_KINDS) push(kind, 4);
  if (ruleset.tiles.includeFlowers) for (const kind of FLOWER_KINDS) push(kind, 1);
  if (ruleset.tiles.includeSeasons) for (const kind of SEASON_KINDS) push(kind, 1);
  if (ruleset.tiles.includeAnimals) for (const kind of ANIMAL_KINDS) push(kind, 1);
  if (ruleset.tiles.includeFaces) for (const kind of FACE_KINDS) push(kind, 1);
  push(FEI, ruleset.tiles.feiCount);
  return tiles;
}

export const SEAT_WINDS = ["E", "S", "W"] as const;
export type SeatWind = (typeof SEAT_WINDS)[number];

/** Seat wind for a fixed seat index (0,1,2) relative to the current dealer. */
export function seatWindFor(seat: number, dealerSeat: number): SeatWind {
  const order = (seat - dealerSeat + 3) % 3;
  return SEAT_WINDS[order];
}

/** Seat number used for flower/season matching: East=1, South=2, West=3. */
export function seatNumberFor(seat: number, dealerSeat: number): 1 | 2 | 3 {
  return (((seat - dealerSeat + 3) % 3) + 1) as 1 | 2 | 3;
}

/** Human-readable tile labels used in shared types and UI. */
export const TILE_LABELS: Record<TileKind, string> = {
  "1d": "1 Dot", "2d": "2 Dot", "3d": "3 Dot", "4d": "4 Dot", "5d": "5 Dot",
  "6d": "6 Dot", "7d": "7 Dot", "8d": "8 Dot", "9d": "9 Dot",
  E: "East", S: "South", W: "West", N: "North",
  Rd: "Red", Gn: "Green", Wh: "White",
  F1: "Flower 1", F2: "Flower 2", F3: "Flower 3", F4: "Flower 4",
  S1: "Season 1", S2: "Season 2", S3: "Season 3", S4: "Season 4",
  A1: "Cat", A2: "Mouse", A3: "Rooster", A4: "Centipede",
  P1: "Face 1", P2: "Face 2", P3: "Face 3", P4: "Face 4",
  FEI: "Fei",
};

export function sortTiles(tiles: TileKind[]): TileKind[] {
  const order = new Map<TileKind, number>();
  [...NATURAL_KINDS, ...BONUS_KINDS, FEI].forEach((k, i) => order.set(k, i));
  return [...tiles].sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99));
}

export function countTiles(tiles: TileKind[], kind: TileKind): number {
  let n = 0;
  for (const t of tiles) if (t === kind) n++;
  return n;
}

export function removeTiles(hand: TileKind[], toRemove: TileKind[]): TileKind[] | null {
  const out = [...hand];
  for (const kind of toRemove) {
    const idx = out.indexOf(kind);
    if (idx === -1) return null;
    out.splice(idx, 1);
  }
  return out;
}
