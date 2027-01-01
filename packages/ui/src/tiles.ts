import type { TileKind } from "@maju-ng/mahjong-engine";
import { TILE_LABELS, dotRank, isDot } from "@maju-ng/mahjong-engine";

export type TileGroup = "dot" | "wind" | "dragon" | "flower" | "season" | "animal" | "face" | "fei";

export interface TileGlyph {
  group: TileGroup;
  /** Chinese character, digit, or short text shown on the tile face. */
  text: string;
  /** Secondary small text under the main glyph (romanised name or number). */
  hint?: string;
  /** Ink colour for the glyph. */
  ink: string;
}

const WIND_GLYPHS: Record<string, { text: string; hint: string }> = {
  E: { text: "東", hint: "East" },
  S: { text: "南", hint: "South" },
  W: { text: "西", hint: "West" },
  N: { text: "北", hint: "North" },
};

const DRAGON_GLYPHS: Record<string, { text: string; hint: string; ink: string }> = {
  Rd: { text: "中", hint: "Red", ink: "#b3261e" },
  Gn: { text: "發", hint: "Green", ink: "#1f6b3a" },
  Wh: { text: "白", hint: "White", ink: "#3b5a86" },
};

const FLOWER_GLYPHS: Record<string, { text: string; hint: string; ink: string }> = {
  F1: { text: "梅", hint: "Plum", ink: "#b3261e" },
  F2: { text: "蘭", hint: "Orchid", ink: "#1f6b3a" },
  F3: { text: "菊", hint: "Chrysanthemum", ink: "#b3872f" },
  F4: { text: "竹", hint: "Bamboo", ink: "#2f5d8a" },
};

const SEASON_GLYPHS: Record<string, { text: string; hint: string; ink: string }> = {
  S1: { text: "春", hint: "Spring", ink: "#1f6b3a" },
  S2: { text: "夏", hint: "Summer", ink: "#b3261e" },
  S3: { text: "秋", hint: "Autumn", ink: "#b3872f" },
  S4: { text: "冬", hint: "Winter", ink: "#2f5d8a" },
};

const ANIMAL_GLYPHS: Record<string, { text: string; hint: string; ink: string }> = {
  A1: { text: "貓", hint: "Cat", ink: "#3b3b3b" },
  A2: { text: "鼠", hint: "Mouse", ink: "#5a5a5a" },
  A3: { text: "雞", hint: "Rooster", ink: "#b3261e" },
  A4: { text: "蜈", hint: "Centipede", ink: "#1f6b3a" },
};

const FACE_GLYPHS: Record<string, { hint: string; ink: string }> = {
  P1: { hint: "Face 1", ink: "#2f4a7a" },
  P2: { hint: "Face 2", ink: "#8a3b2a" },
  P3: { hint: "Face 3", ink: "#1f6b3a" },
  P4: { hint: "Face 4", ink: "#6a3f6b" },
};

/** Display glyph and ink colour for a tile, shared by the 3D and 2D tables. */
export function tileGlyph(tile: TileKind): TileGlyph {
  if (tile === "FEI") return { group: "fei", text: "飛", hint: "Fei", ink: "#8a2f3c" };
  if (isDot(tile)) {
    return { group: "dot", text: String(dotRank(tile)), ink: "#1b1b1b" };
  }
  const wind = WIND_GLYPHS[tile];
  if (wind) return { group: "wind", text: wind.text, hint: wind.hint, ink: "#1b1b1b" };
  const dragon = DRAGON_GLYPHS[tile];
  if (dragon) return { group: "dragon", ...dragon };
  const flower = FLOWER_GLYPHS[tile];
  if (flower) return { group: "flower", ...flower };
  const season = SEASON_GLYPHS[tile];
  if (season) return { group: "season", ...season };
  const animal = ANIMAL_GLYPHS[tile];
  if (animal) return { group: "animal", ...animal };
  const face = FACE_GLYPHS[tile];
  if (face) return { group: "face", text: tile.slice(1), hint: face.hint, ink: face.ink };
  return { group: "wind", text: tile, ink: "#1b1b1b" };
}

export function tileName(tile: TileKind): string {
  return TILE_LABELS[tile] ?? tile;
}

export function tileGroupLabel(group: TileGroup): string {
  switch (group) {
    case "dot":
      return "Dot";
    case "wind":
      return "Wind";
    case "dragon":
      return "Dragon";
    case "flower":
      return "Flower";
    case "season":
      return "Season";
    case "animal":
      return "Animal";
    case "face":
      return "Face";
    case "fei":
      return "Fei";
  }
}

export function isBonusTile(tile: TileKind): boolean {
  const group = tileGlyph(tile).group;
  return group === "flower" || group === "season" || group === "animal" || group === "face";
}

/** Dot layouts on a 3×4 grid; each entry is [column, row] with 0-based coordinates. */
export const DOT_LAYOUTS: Record<number, Array<[number, number]>> = {
  1: [[1, 1.5]],
  2: [[1, 0.6], [1, 2.4]],
  3: [[0.35, 0.55], [1, 1.5], [1.65, 2.45]],
  4: [[0.5, 0.6], [1.5, 0.6], [0.5, 2.4], [1.5, 2.4]],
  5: [[0.5, 0.6], [1.5, 0.6], [1, 1.5], [0.5, 2.4], [1.5, 2.4]],
  6: [[0.5, 0.5], [1.5, 0.5], [0.5, 1.5], [1.5, 1.5], [0.5, 2.5], [1.5, 2.5]],
  7: [[0.15, 0.3], [0.95, 0.3], [1.75, 0.3], [0.5, 1.35], [1.5, 1.35], [0.5, 2.45], [1.5, 2.45]],
  8: [[0.5, 0.4], [1.5, 0.4], [0.5, 1.3], [1.5, 1.3], [0.5, 2.2], [1.5, 2.2], [0.5, 3.1], [1.5, 3.1]],
  9: [[0.4, 0.4], [1.0, 0.4], [1.6, 0.4], [0.4, 1.4], [1.0, 1.4], [1.6, 1.4], [0.4, 2.4], [1.0, 2.4], [1.6, 2.4]],
};
