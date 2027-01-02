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


export interface CharacterGarmentLook {
  category: string;
  top: string;
  bottom: string;
  topColor: Rgb;
  bottomColor: Rgb;
  accentColor: Rgb;
  secondaryColor: Rgb;
}

function insideRange(value: number, min: number, max: number): boolean {
  return value >= min && value <= max;
}

/** Neckline curve kept below the separate Rocketbox head/neck skin mesh. */
function characterNecklineY(metrics: OutfitMetrics, x: number): number {
  const ax = Math.abs(x);
  // Keep the neckline safely below the separate head/neck skin mesh across
  // the whole neck width, then rise over the shoulders.
  return metrics.shoulderY - 0.035 + 0.04 * smoothRange(0.11, 0.18, ax);
}

function armSleeveAt(
  ax: number,
  y: number,
  metrics: OutfitMetrics,
  reach: number,
): boolean {
  const start = metrics.armSpan * 0.96;
  const end = metrics.armSpan + reach;
  if (ax < start || ax > end) return false;
  const t = Math.max(0, Math.min(1, (ax - start) / Math.max(0.001, end - start)));
  const armY = metrics.shoulderY - 0.32 * t;
  const halfWidth = 0.075 - 0.015 * t;
  return Math.abs(y - armY) < halfWidth;
}

function legRegionAt(
  x: number,
  y: number,
  metrics: OutfitMetrics,
): { side: -1 | 1; ax: number; inside: boolean } {
  const ax = Math.abs(x);
  const side: -1 | 1 = x < 0 ? -1 : 1;
  const inside = y < metrics.hipY + 0.12 && ax < metrics.hipHalf * 1.55;
  return { side, ax, inside };
}

function topHemBot(metrics: OutfitMetrics): number {
  return metrics.hipY + 0.08;
}

function drawTrim(base: Rgb, trim: Rgb, mix: number): Rgb {
  const t = Math.max(0, Math.min(1, mix));
  return [
    base[0] + (trim[0] - base[0]) * t,
    base[1] + (trim[1] - base[1]) * t,
    base[2] + (trim[2] - base[2]) * t,
  ];
}

/**
 * Modular garment painter used by Character Studio. Garments are painted into
 * the body's UV space using bind-pose coordinates, so they stay attached to the
 * continuous skinned surface and follow body-proportion deformation exactly
 * with no mesh clipping or seams.
 */
export function characterGarmentAt(
  x: number,
  y: number,
  z: number,
  metrics: OutfitMetrics,
  look: CharacterGarmentLook,
  masculine = false,
): Rgb | null {
  const ax = Math.abs(x);
  const half = torsoHalfAt(metrics, y);
  const top = look.topColor;
  const bottom = look.bottomColor;
  const accent = look.accentColor;
  const secondary = look.secondaryColor;
  const torsoLimit = half * 0.99;
  const category = look.category;
  const isDress = look.top === "dress" || look.top === "one_piece";

  // Shoes for street/sport outfits; swimwear and underwear stay barefoot.
  if ((category === "everyday" || category === "sportswear") && y < metrics.ankleY + 0.04) {
    const shoe: Rgb = category === "sportswear" ? [225, 229, 225] : [48, 49, 54];
    return y < metrics.ankleY - 0.07 ? drawTrim(shoe, accent, 0.25) : shoe;
  }

  // Arms: sleeves are only painted for garment shapes that have sleeves.
  let sleeveReach = 0;
  if (category === "everyday") {
    if (look.top === "tee" || look.top === "dress") sleeveReach = 0.1;
    else if (look.top === "shirt" || look.top === "blouse" || look.top === "jacket") sleeveReach = 0.4;
  } else if (category === "sportswear") {
    if (look.top === "tee" || look.top === "tank") sleeveReach = 0;
    else if (look.top === "sports_top") sleeveReach = 0;
  } else if (category === "swimwear") {
    sleeveReach = look.top === "swim_top" ? 0.18 : 0;
  }

  if (sleeveReach > 0 && armSleeveAt(ax, y, metrics, sleeveReach)) {
    const end = metrics.armSpan + sleeveReach;
    const cuff = ax > end - 0.035;
    const base = top;
    if (look.top === "shirt" || look.top === "blouse") return cuff ? accent : base;
    if (look.top === "jacket") return cuff ? secondary : base;
    if (look.top === "dress") return cuff ? accent : base;
    return base;
  }

  // Torso tops.
  const hem = topHemBot(metrics);
  const topNeckY = metrics.shoulderY + 0.04;
  let torsoColor: Rgb | null = null;
  const inTorso = ax < torsoLimit;

  if (category === "everyday" && inTorso) {
    if (look.top === "tee") {
      const topY = characterNecklineY(metrics, x);
      if (y > hem && y < topY) {
        if (y > topY - 0.012 && ax < 0.07) torsoColor = accent;
        else if (y < hem + 0.012) torsoColor = drawTrim(top, accent, 0.18);
        else torsoColor = top;
      }
    } else if (look.top === "shirt") {
      const topY = Math.min(topNeckY + 0.02, characterNecklineY(metrics, x));
      if (y > hem - 0.03 && y < topY) {
        torsoColor = top;
        if (y > topY - 0.025 && ax < 0.075) torsoColor = accent;
        if (ax > torsoLimit - 0.014) torsoColor = drawTrim(top, secondary, 0.18);
        if (Math.abs(x) < 0.004) torsoColor = drawTrim(top, accent, 0.45);
        if (z < -0.02 && y > metrics.chestY) torsoColor = drawTrim(top, secondary, 0.1);
      }
    } else if (look.top === "blouse") {
      const topY = Math.min(topNeckY, characterNecklineY(metrics, x));
      if (y > hem && y < topY) {
        torsoColor = y > topY - 0.016 && ax < 0.065 ? accent : top;
        if (Math.abs(x) < 0.004 && y < topY - 0.02 && y > metrics.chestY - 0.08) {
          torsoColor = drawTrim(top, accent, 0.38);
        }
        if (y < hem + 0.012) torsoColor = drawTrim(top, accent, 0.16);
      }
    } else if (look.top === "jacket") {
      const topY = Math.min(topNeckY, characterNecklineY(metrics, x));
      if (y > hem - 0.03 && y < topY) {
        torsoColor = top;
        const openFront = z > 0 && ax < 0.05 && y > metrics.hipY + 0.08;
        if (openFront) torsoColor = secondary;
        if (y > topY - 0.03 && ax < 0.08) torsoColor = secondary;
        if (z > 0.05 && ax > 0.05 && ax < 0.078 && y < metrics.chestY + 0.08) torsoColor = secondary;
        if (y < hem + 0.012) torsoColor = drawTrim(top, secondary, 0.25);
      }
    } else if (look.top === "dress") {
      const topY = Math.min(topNeckY, characterNecklineY(metrics, x));
      const skirtBottom = metrics.kneeY + 0.04;
      if (y > skirtBottom && y < topY) {
        torsoColor = y > topY - 0.014 && ax < 0.065 ? accent : top;
        if (Math.abs(y - metrics.waistY) < 0.012) torsoColor = accent;
        if (y < skirtBottom + 0.02) torsoColor = drawTrim(top, accent, 0.35);
      }
    }
  } else if (category === "sportswear" && inTorso) {
    if (look.top === "tank" || look.top === "sports_top") {
      const scoop = 0.065 * Math.exp(-((x / 0.052) ** 2));
      let topY = metrics.chestY + 0.13 - scoop;
      topY -= 0.045 * smoothRange(metrics.armSpan * 0.82, metrics.armSpan * 1.06, ax);
      topY = Math.min(topY, characterNecklineY(metrics, x));
      if (y > hem && y < topY) {
        torsoColor = y < hem + 0.012 ? drawTrim(top, accent, 0.28) : top;
      }
      if (Math.abs(ax - metrics.chestX * 0.98) < 0.014 && y > metrics.chestY + 0.01 && y < metrics.shoulderY + 0.03) {
        torsoColor = top;
      }
    } else if (look.top === "sports_bra") {
      const scoop = 0.045 * Math.exp(-((x / 0.052) ** 2));
      let topY = metrics.chestY + 0.1 - scoop;
      topY -= 0.06 * smoothRange(metrics.armSpan * 0.82, metrics.armSpan * 1.08, ax);
      topY = Math.min(topY, characterNecklineY(metrics, x));
      const bandTop = metrics.chestY - 0.105;
      if (y > bandTop && y < topY) torsoColor = y < bandTop + 0.018 ? accent : top;
      if (z < -0.02 && y > metrics.chestY - 0.08 && y < metrics.shoulderY + 0.005 && ax < metrics.armSpan * 0.48) torsoColor = top;
      if (Math.abs(ax - metrics.chestX * 0.95) < 0.011 && y > metrics.chestY + 0.02 && y < metrics.shoulderY + 0.035) torsoColor = top;
    }
  } else if (category === "swimwear" && inTorso) {
    if (look.top === "bikini_top") {
      if (y > metrics.chestY - 0.08 && y < metrics.chestY - 0.055) torsoColor = top;
      if (z > 0) {
        for (const side of [-1, 1] as const) {
          const dx = x - side * metrics.chestX;
          const dy = y - (metrics.chestY + 0.005);
          if (dy > -0.075 && dy < 0.08) {
            const frac = (dy + 0.075) / 0.155;
            const hw = metrics.chestX * 1.15 * Math.max(0.2, Math.min(1, 0.2 + 0.8 * Math.sqrt(clamp01(frac))));
            if (Math.abs(dx) < hw) torsoColor = Math.abs(dx) > hw - 0.014 || dy < -0.062 ? accent : top;
          }
        }
        const t = clamp01((y - (metrics.chestY + 0.05)) / Math.max(1e-4, metrics.neckY - 0.025 - (metrics.chestY + 0.05)));
        for (const side of [-1, 1] as const) {
          const lineX = side * (metrics.chestX * 0.92 + (0.022 - metrics.chestX * 0.92) * t);
          if (Math.abs(x - lineX) < 0.011 && y > metrics.chestY + 0.05 && y <= metrics.neckY - 0.02) torsoColor = top;
        }
      }
    } else if (look.top === "one_piece") {
      const topY = Math.min(metrics.chestY + 0.13, characterNecklineY(metrics, x));
      const bottomY = metrics.hipY - 0.1 + 0.12 * (ax / Math.max(0.001, metrics.hipHalf)) ** 1.3;
      if (y > bottomY && y < topY) {
        torsoColor = (y > topY - 0.014 && ax < 0.06) || y < bottomY + 0.012 ? accent : top;
        if (Math.abs(y - metrics.waistY) < 0.014) torsoColor = drawTrim(top, accent, 0.28);
      }
    } else if (look.top === "swim_top") {
      const topY = Math.min(topNeckY, characterNecklineY(metrics, x));
      if (y > hem && y < topY) torsoColor = y > topY - 0.014 && ax < 0.065 ? accent : top;
    }
  } else if (category === "underwear" && inTorso) {
    if (look.top === "bra" || look.top === "bralette") {
      const bandTop = metrics.chestY - 0.055;
      if (y > metrics.chestY - 0.095 && y < bandTop) torsoColor = top;
      if (z > 0) {
        for (const side of [-1, 1] as const) {
          const dx = (x - side * metrics.chestX) / (metrics.chestX * 1.1);
          const dy = (y - metrics.chestY) / (look.top === "bralette" ? 0.115 : 0.1);
          if (dx * dx + dy * dy <= 0.96) torsoColor = dy > 0.78 ? accent : top;
        }
      }
      const strapX = metrics.chestX * 0.92;
      if (Math.abs(ax - strapX) <= 0.01 && y > metrics.chestY - 0.06 && y < metrics.shoulderY + 0.035) torsoColor = top;
    } else if (look.top === "camisole") {
      const neck = 0.06 * Math.exp(-((x / 0.045) ** 2));
      const topY = Math.min(metrics.chestY + 0.15 - neck, characterNecklineY(metrics, x));
      if (y > metrics.hipY + 0.07 && y < topY) torsoColor = y > topY - 0.02 ? accent : top;
      if (Math.abs(ax - metrics.chestX * 0.9) < 0.018 && y >= metrics.chestY + 0.12 && y < metrics.shoulderY + 0.035) torsoColor = top;
    } else if (look.top === "vest") {
      const scoop = 0.06 * Math.exp(-((x / 0.05) ** 2));
      const topY = Math.min(metrics.chestY + 0.13 - scoop, characterNecklineY(metrics, x));
      if (y > metrics.hipY + 0.07 && y < topY) torsoColor = top;
    }
  }

  // Complete garments cover the lower torso/skirt area even where the top
  // torso condition above is outside torso due to arms.
  if (look.top === "dress" && ax < torsoLimit) {
    const skirtBottom = metrics.kneeY + 0.04;
    if (y > skirtBottom && y <= hem) {
      torsoColor = Math.abs(y - metrics.waistY) < 0.022 ? accent : top;
      if (y < skirtBottom + 0.03) torsoColor = drawTrim(top, accent, 0.55);
    }
  }

  if (torsoColor) {
    // A light two-tone side shade reads as fabric folds without noisy patterns.
    if (category === "everyday" && look.top === "shirt") {
      const stripe = y > metrics.chestY - 0.04 && y < metrics.chestY - 0.025 && ax > torsoLimit * 0.55 && ax < torsoLimit * 0.78;
      if (stripe) torsoColor = drawTrim(torsoColor, secondary, 0.18);
    }
    return torsoColor;
  }

  // Lower-body garments, unless a complete garment already covers the area.
  if (!isDress) {
    const leg = legRegionAt(x, y, metrics);
    const hipTop = metrics.hipY + 0.09;
    if (category === "everyday") {
      const waistband = drawTrim(bottom, accent, 0.22);
      if (look.bottom === "jeans" || look.bottom === "trousers") {
        const ankle = look.bottom === "jeans" ? metrics.ankleY + 0.012 : metrics.ankleY + 0.02;
        if (leg.inside && y > ankle && y < hipTop) {
          let color = bottom;
          if (y > hipTop - 0.028) color = waistband;
          if (look.bottom === "jeans" && Math.abs(x) < 0.004) color = drawTrim(bottom, secondary, 0.22);
          if (look.bottom === "trousers" && Math.abs(y - (hipTop - 0.028)) < 0.005) color = drawTrim(bottom, accent, 0.35);
          return color;
        }
      } else if (look.bottom === "shorts") {
        const hemY = metrics.hipY - 0.24;
        if (leg.inside && y > hemY && y < hipTop) {
          if (y > hipTop - 0.028) return waistband;
          if (y < hemY + 0.012) return drawTrim(bottom, accent, 0.25);
          return bottom;
        }
      } else if (look.bottom === "skirt") {
        const hemY = metrics.kneeY + 0.05;
        if (leg.inside && y > hemY && y < hipTop) {
          if (y > hipTop - 0.028) return waistband;
          if (y < hemY + 0.02) return drawTrim(bottom, accent, 0.28);
          return bottom;
        }
      }
    } else if (category === "sportswear") {
      if (look.bottom === "leggings") {
        const ankle = metrics.ankleY + 0.025;
        if (leg.inside && y > ankle && y < hipTop) {
          if (y > hipTop - 0.028) return drawTrim(bottom, accent, 0.3);
          if (Math.abs(y - metrics.kneeY) < 0.01) return drawTrim(bottom, accent, 0.14);
          return bottom;
        }
      } else if (look.bottom === "sports_shorts") {
        const hemY = metrics.hipY - 0.2;
        if (leg.inside && y > hemY && y < hipTop) {
          if (y > hipTop - 0.026 || Math.abs(ax - metrics.hipHalf * 0.8) < 0.012) return drawTrim(bottom, accent, 0.35);
          if (y < hemY + 0.014) return drawTrim(bottom, accent, 0.3);
          return bottom;
        }
      }
    } else if (category === "swimwear") {
      if (look.bottom === "swim_shorts" || look.bottom === "bikini_bottom") {
        const hemY = look.bottom === "swim_shorts" ? metrics.hipY - 0.2 : metrics.hipY - 0.105 + 0.13 * (ax / Math.max(0.001, metrics.hipHalf)) ** 1.35;
        const topY = look.bottom === "swim_shorts" ? hipTop : metrics.hipY + 0.07;
        if (leg.inside && y > hemY && y < topY) {
          if (look.bottom === "swim_shorts") {
            if (y > topY - 0.025) return accent;
            if (y < hemY + 0.02) return accent;
            return bottom;
          }
          if (y > topY - 0.022) return accent;
          if (ax > metrics.hipHalf * 0.88 && Math.abs(y - metrics.hipY - 0.025) < 0.028) return accent;
          return bottom;
        }
      }
    } else if (category === "underwear") {
      const topY = metrics.hipY + 0.075;
      if (look.bottom === "boxers") {
        const hemY = metrics.hipY - 0.2;
        if (leg.inside && y > hemY && y < topY + 0.01) {
          if (y > topY - 0.025) return accent;
          return bottom;
        }
      } else if (look.bottom === "briefs" || look.bottom === "panties" || look.bottom === "boyshorts" || look.bottom === "bikini_bottom") {
        const highCut = look.bottom === "boyshorts" ? 0.06 : 0.135;
        const bottomY = metrics.hipY - (look.bottom === "boyshorts" ? 0.15 : 0.115) + highCut * (ax / Math.max(0.001, metrics.hipHalf)) ** 1.35;
        const lowerTop = look.bottom === "boyshorts" ? topY + 0.01 : topY;
        if (leg.inside && y > bottomY && y < lowerTop) {
          if (y > lowerTop - 0.024) return accent;
          return bottom;
        }
      }
    }
  }

  return null;
}

export function characterColorAt(
  x: number,
  y: number,
  z: number,
  metrics: OutfitMetrics,
  look: CharacterGarmentLook,
  skin: Rgb,
  masculine = false,
): Rgb {
  return characterGarmentAt(x, y, z, metrics, look, masculine) ?? skin;
}
