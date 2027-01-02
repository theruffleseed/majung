import type { PhysicsCondition } from "./storage";

/** Local-only clothing presets tied to the NatuPy physics support conditions. */
export type OutfitStyle = "light" | "bra" | "sports" | "bikini";

export type Rgb = readonly [number, number, number];

export interface OutfitPalette {
  top: Rgb;
  bottom: Rgb;
  trim: Rgb;
  shoe: Rgb;
  sole: Rgb;
}

export const OUTFIT_STYLES: ReadonlyArray<{
  id: OutfitStyle;
  condition: PhysicsCondition;
  label: string;
}> = [
  { id: "light", condition: "none", label: "Light clothing" },
  { id: "bra", condition: "bra", label: "Bra" },
  { id: "sports", condition: "sports", label: "Sports bra" },
  { id: "bikini", condition: "bikini", label: "Bikini" },
];

export const OUTFIT_PALETTES: Readonly<Record<OutfitStyle, OutfitPalette>> = {
  light: {
    top: [232, 225, 209],
    bottom: [73, 92, 104],
    trim: [207, 198, 178],
    shoe: [45, 47, 52],
    sole: [210, 204, 192],
  },
  bra: {
    top: [39, 42, 48],
    bottom: [39, 42, 48],
    trim: [78, 82, 90],
    shoe: [45, 47, 52],
    sole: [210, 204, 192],
  },
  sports: {
    top: [31, 90, 82],
    bottom: [38, 45, 50],
    trim: [176, 206, 194],
    shoe: [45, 47, 52],
    sole: [210, 204, 192],
  },
  bikini: {
    top: [31, 90, 82],
    bottom: [31, 90, 82],
    trim: [201, 162, 39],
    shoe: [73, 56, 44],
    sole: [214, 201, 177],
  },
};

/** The NatuPy condition "none" is shown as light clothing in the UI. */
export function outfitStyleForCondition(condition: PhysicsCondition | undefined): OutfitStyle {
  return condition === "bra" || condition === "sports" || condition === "bikini" ? condition : "light";
}

export function conditionForOutfit(style: OutfitStyle): PhysicsCondition {
  return style === "light" ? "none" : style;
}

export function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
}

export function hexToRgb(hex: string): Rgb {
  const clean = hex.replace("#", "");
  const value = Number.parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16);
  if (!Number.isFinite(value)) return [199, 145, 111];
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** Shared metrics used by the body painters. All values are in model metres. */
export interface OutfitMetrics {
  armSpan: number;
  hipY: number;
  waistY: number;
  chestY: number;
  shoulderY: number;
  neckY: number;
  kneeY: number;
  ankleY: number;
  chestX: number;
  hipHalf: number;
  waistHalf: number;
  chestHalf: number;
}

export function torsoHalfAt(metrics: OutfitMetrics, y: number): number {
  const { hipY, waistY, chestY, shoulderY, hipHalf, waistHalf, chestHalf, armSpan } = metrics;
  if (y < hipY) {
    const t = Math.max(0, Math.min(1, (hipY - y) / 0.3));
    return hipHalf * (1 - 0.12 * t);
  }
  if (y < waistY) {
    const t = (y - hipY) / Math.max(1e-4, waistY - hipY);
    const smooth = t * t * (3 - 2 * t);
    return hipHalf + (waistHalf - hipHalf) * smooth;
  }
  if (y < chestY) {
    const t = (y - waistY) / Math.max(1e-4, chestY - waistY);
    const smooth = t * t * (3 - 2 * t);
    return waistHalf + (chestHalf - waistHalf) * smooth;
  }
  const t = (y - chestY) / Math.max(1e-4, shoulderY + 0.04 - chestY);
  const clamped = Math.max(0, Math.min(1, t));
  const smooth = clamped * clamped * (3 - 2 * clamped);
  return chestHalf + (armSpan * 1.02 - chestHalf) * smooth;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function smoothRange(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/**
 * Returns the garment colour for a body-surface texel from its bind-pose
 * position, or null when the texel is bare skin. Called once per texel while
 * generating an outfit texture.
 */
export function outfitGarmentAt(
  x: number,
  y: number,
  z: number,
  metrics: OutfitMetrics,
  style: OutfitStyle,
  masculine = false,
): Rgb | null {
  const palette = OUTFIT_PALETTES[style];
  const half = torsoHalfAt(metrics, y);
  const ax = Math.abs(x);
  let color: Rgb | null = null;

  // Footwear stays simple so the body reads as dressed, not as a bare mannequin.
  if (y < metrics.ankleY + 0.045) {
    return y < metrics.ankleY - 0.075 ? palette.sole : palette.shoe;
  }

  // Masculine avatars get a tank top for sports and trunk/brief bottoms for
  // the bra/bikini settings instead of painted bra cups.
  const topStyle: OutfitStyle = masculine && style === "sports" ? "light" : style;
  const topPalette = OUTFIT_PALETTES[topStyle];
  const skipTop = masculine && (style === "bra" || style === "bikini");

  if (!skipTop) {
    if (topStyle === "light") {
      // Fitted tank top with a scooped neckline and shoulder straps.
      const neckCut = 0.06 * Math.exp(-((x / 0.048) ** 2));
      const strap = 0.11 * Math.exp(-(((ax - 0.082) / 0.024) ** 2));
      let topY = metrics.chestY + 0.07 + strap - neckCut;
      topY -= 0.04 * smoothRange(metrics.armSpan * 0.78, metrics.armSpan * 1.05, ax);
      const hem = metrics.hipY + 0.1;
      if (y > hem && y < topY && ax < half * 0.98) {
        color = y < hem + 0.025 ? topPalette.trim : topPalette.top;
      }
    } else if (topStyle === "bra") {
      // Underbust band all around, shaped cups at the front and shoulder straps.
      if (y > metrics.chestY - 0.095 && y < metrics.chestY - 0.05 && ax < half * 0.98) {
        color = topPalette.top;
      }
      if (z > 0) {
        for (const side of [-1, 1] as const) {
          const dx = (x - side * metrics.chestX) / (metrics.chestX * 1.12);
          const dy = (y - metrics.chestY) / 0.1;
          if (dx * dx + dy * dy < 1) color = topPalette.top;
        }
      }
      const strapX = metrics.chestX * 0.92;
      if (
        Math.abs(ax - strapX) <= 0.009 &&
        y > metrics.chestY - 0.06 &&
        y < metrics.shoulderY + 0.035 &&
        ax < half * 1.15
      ) {
        color = topPalette.top;
      }
    } else if (topStyle === "sports") {
      // Wider sports bra with a scoop neck, trim underband and racer back.
      const scoop = 0.045 * Math.exp(-((x / 0.052) ** 2));
      let topY = metrics.chestY + 0.1 - scoop;
      topY -= 0.06 * smoothRange(metrics.armSpan * 0.82, metrics.armSpan * 1.08, ax);
      const bandTop = metrics.chestY - 0.105;
      if (y > bandTop && y < topY && ax < half * 0.99) {
        color = y < bandTop + 0.032 ? topPalette.trim : topPalette.top;
      }
      if (
        z < -0.02 &&
        y > metrics.chestY - 0.08 &&
        y < metrics.shoulderY + 0.005 &&
        ax < metrics.armSpan * 0.48
      ) {
        color = topPalette.top;
      }
      if (
        Math.abs(ax - metrics.chestX * 0.95) <= 0.011 &&
        y > metrics.chestY + 0.02 &&
        y < metrics.shoulderY + 0.035 &&
        ax < half * 1.15
      ) {
        color = topPalette.top;
      }
    } else {
      // Triangle bikini cups with halter straps and a thin underbust band.
      if (y > metrics.chestY - 0.08 && y < metrics.chestY - 0.055 && ax < half * 0.97) {
        color = topPalette.top;
      }
      if (z > 0) {
        for (const side of [-1, 1] as const) {
          const dx = x - side * metrics.chestX;
          const dy = y - (metrics.chestY + 0.005);
          if (dy > -0.075 && dy < 0.08) {
            const frac = (dy + 0.075) / 0.155;
            const hw =
              metrics.chestX * 1.15 * Math.max(0.15, Math.min(1, 0.15 + 0.85 * Math.sqrt(clamp01(frac))));
            if (Math.abs(dx) < hw) {
              color = Math.abs(dx) > hw - 0.014 || dy < -0.062 ? topPalette.trim : topPalette.top;
            }
          }
        }
        const t = clamp01(
          (y - (metrics.chestY + 0.05)) / Math.max(1e-4, metrics.neckY - 0.025 - (metrics.chestY + 0.05)),
        );
        for (const side of [-1, 1] as const) {
          const lineX = side * (metrics.chestX * 0.92 + (0.022 - metrics.chestX * 0.92) * t);
          if (Math.abs(x - lineX) < 0.011 && y > metrics.chestY + 0.05 && y < metrics.neckY - 0.02) {
            color = topPalette.top;
          }
        }
      }
    }
  }

  if (style === "light" || style === "sports") {
    // Shorts over the hips and upper thighs.
    const top = metrics.hipY + (style === "sports" ? 0.115 : 0.115);
    if (y < top && ax < metrics.hipHalf * 0.96) {
      const hemY = metrics.hipY - 0.3 + 0.05 * (ax / Math.max(0.001, metrics.hipHalf)) ** 2;
      if (y > hemY) {
        if (style === "sports" && ax > metrics.hipHalf * 0.8) color = palette.trim;
        else if (y > top - (style === "sports" ? 0.03 : 0.028)) color = palette.trim;
        else color = palette.bottom;
      }
    }
  } else if (style === "bra") {
    // High-cut briefs matched to the bra.
    const top = metrics.hipY + 0.075;
    if (y < top && y > metrics.hipY - 0.13 && ax < metrics.hipHalf * 0.98) {
      const bottomY = metrics.hipY - 0.105 + 0.135 * (ax / Math.max(0.001, metrics.hipHalf)) ** 1.35;
      if (y > bottomY) color = y > top - 0.026 ? palette.trim : palette.bottom;
    }
  } else {
    // High-cut bikini bottoms with waist trim and hip ties.
    const top = metrics.hipY + 0.07;
    if (y < top && y > metrics.hipY - 0.1 && ax < metrics.hipHalf * 0.97) {
      const bottomY = metrics.hipY - 0.095 + 0.14 * (ax / Math.max(0.001, metrics.hipHalf)) ** 1.35;
      if (y > bottomY) {
        if (y > top - 0.022) color = palette.trim;
        else if (ax > metrics.hipHalf * 0.88 && Math.abs(y - metrics.hipY - 0.025) < 0.028) color = palette.trim;
        else color = palette.bottom;
      }
    }
  }

  return color;
}

export function outfitColorAt(
  x: number,
  y: number,
  z: number,
  metrics: OutfitMetrics,
  style: OutfitStyle,
  skin: Rgb,
  masculine = false,
): Rgb {
  return outfitGarmentAt(x, y, z, metrics, style, masculine) ?? skin;
}
