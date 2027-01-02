import * as THREE from "three";
import type { AvatarConfig } from "@maju-ng/shared-types";
import type { Avatar as RocketboxAvatar } from "rocketbox-threejs";
import {
  ACCENT_COLORS,
  BOTTOM_COLORS,
  EYE_COLORS,
  SECONDARY_COLORS,
  HAIR_COLORS,
  HAIR_HIGHLIGHTS,
  LIP_COLORS,
  TOP_COLORS,
  colorHex,
  effectiveSkinRgb,
  normalizeAvatarConfig,
} from "@maju-ng/avatar-system";
import { characterGarmentAt, hexToRgb, type CharacterGarmentLook, type OutfitMetrics, type Rgb } from "./outfits";

export type OriginalModelKind = "f008" | "m014";

export interface OriginalMaskSet {
  body: Uint8ClampedArray;
  head: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface OriginalGarmentSurface {
  rest: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  metrics: OutfitMetrics;
}

export function captureOriginalGarmentSurface(
  avatar: RocketboxAvatar,
  mesh: THREE.SkinnedMesh,
): OriginalGarmentSurface | null {
  const geometry = mesh.geometry as THREE.BufferGeometry;
  const pos = geometry.getAttribute("position");
  const uvAttr = geometry.getAttribute("uv");
  if (!pos || !uvAttr || pos.count < 100) return null;
  avatar.scene.updateMatrixWorld(true);
  mesh.skeleton?.update();
  const count = pos.count;
  const rest = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    mesh.getVertexPosition(i, v);
    rest[i * 3] = v.x;
    rest[i * 3 + 1] = v.y;
    rest[i * 3 + 2] = v.z;
    uvs[i * 2] = uvAttr.getX(i);
    uvs[i * 2 + 1] = uvAttr.getY(i);
  }
  const indexAttr = geometry.getIndex();
  const indices = new Uint32Array(indexAttr ? indexAttr.count : count);
  if (indexAttr) for (let i = 0; i < indexAttr.count; i++) indices[i] = indexAttr.getX(i);
  else for (let i = 0; i < count; i++) indices[i] = i;

  const bone = (name: string): { x: number; y: number; z: number } | null => {
    const found = avatar.getBone(name);
    if (!found) return null;
    const p = new THREE.Vector3();
    found.getWorldPosition(p);
    avatar.scene.worldToLocal(p);
    return { x: p.x, y: p.y, z: p.z };
  };
  const pelvis = bone("Bip01 Pelvis");
  const spine1 = bone("Bip01 Spine1");
  const spine2 = bone("Bip01 Spine2");
  const neck = bone("Bip01 Neck");
  const upperL = bone("Bip01 L UpperArm");
  const calf = bone("Bip01 L Calf");
  const foot = bone("Bip01 L Foot");
  const armSpan = upperL ? Math.abs(upperL.x) : 0.18;
  const hipY = pelvis?.y ?? 0.92;
  const waistY = spine1?.y ?? 1.16;
  const chestY = spine1 && spine2 ? (spine1.y + spine2.y) / 2 + 0.02 : 1.25;
  const shoulderY = upperL?.y ?? 1.38;
  const neckY = neck?.y ?? 1.45;
  const kneeY = calf?.y ?? 0.5;
  const ankleY = foot?.y ?? 0.1;
  const bandHalf = (y0: number, y1: number, maxX: number): number => {
    let best = 0;
    for (let i = 0; i < count; i++) {
      const y = rest[i * 3 + 1]!;
      const x = Math.abs(rest[i * 3]!);
      const z = rest[i * 3 + 2]!;
      if (y >= y0 && y <= y1 && x < maxX && Math.abs(z) < 0.35 && x > best) best = x;
    }
    return best || armSpan;
  };
  const metrics: OutfitMetrics = {
    armSpan,
    hipY,
    waistY,
    chestY,
    shoulderY,
    neckY,
    kneeY,
    ankleY,
    chestX: Math.max(0.055, armSpan * 0.43),
    hipHalf: bandHalf(hipY - 0.1, hipY + 0.04, armSpan * 1.4),
    waistHalf: bandHalf(waistY - 0.04, waistY + 0.04, armSpan * 1.4),
    chestHalf: bandHalf(chestY - 0.06, chestY + 0.06, armSpan * 1.3),
  };
  return { rest, uvs, indices, metrics };
}

const MASK_BASE = "/avatars/rocketbox/outfit";
const MASK_SIZE = 1024;
const maskCache = new Map<OriginalModelKind, Promise<OriginalMaskSet | null>>();

async function imagePixels(url: string): Promise<Uint8ClampedArray | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    const image = typeof createImageBitmap === "function" ? await createImageBitmap(blob) : await loadHtmlImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = MASK_SIZE;
    canvas.height = MASK_SIZE;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) {
      if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) image.close();
      return null;
    }
    context.drawImage(image as CanvasImageSource, 0, 0, MASK_SIZE, MASK_SIZE);
    if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) image.close();
    return context.getImageData(0, 0, MASK_SIZE, MASK_SIZE).data;
  } catch {
    return null;
  }
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("mask load failed"));
    img.src = url;
  });
}

/** Cached semantic body/head masks for the original high-quality Rocketbox presets. */
export function loadOriginalMaskSet(kind: OriginalModelKind): Promise<OriginalMaskSet | null> {
  const cached = maskCache.get(kind);
  if (cached) return cached;
  const promise = (async () => {
    const [body, head] = await Promise.all([
      imagePixels(`${MASK_BASE}/${kind}_body_masks.webp`),
      imagePixels(`${MASK_BASE}/${kind}_head_masks.webp`),
    ]);
    if (!body || !head) return null;
    return { body, head, width: MASK_SIZE, height: MASK_SIZE };
  })();
  maskCache.set(kind, promise);
  promise.then((value) => {
    if (!value) maskCache.delete(kind);
  });
  return promise;
}

interface BaseAverages {
  bodySkin: Rgb;
  bodyTop: Rgb;
  bodyBottom: Rgb;
  headSkin: Rgb;
  headHair: Rgb;
  opacityLum: number;
}

const BASE_AVERAGES: Record<OriginalModelKind, BaseAverages> = {
  f008: {
    bodySkin: [199, 152, 124],
    bodyTop: [119, 119, 112],
    bodyBottom: [46, 61, 73],
    headSkin: [183, 133, 99],
    headHair: [46, 32, 22],
    opacityLum: 36,
  },
  m014: {
    bodySkin: [185, 131, 108],
    bodyTop: [131, 154, 175],
    bodyBottom: [34, 36, 42],
    headSkin: [177, 123, 91],
    headHair: [66, 45, 31],
    opacityLum: 33,
  },
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function luminance(r: number, g: number, b: number): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function createCanvas(size: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  return context ? { canvas, context } : null;
}

function sourcePixels(image: CanvasImageSource, size: number): Uint8ClampedArray | null {
  const target = createCanvas(size);
  if (!target) return null;
  target.context.drawImage(image, 0, 0, size, size);
  return target.context.getImageData(0, 0, size, size).data;
}

function finishTexture(source: HTMLCanvasElement, sourceTexture: THREE.Texture | null): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(source);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (sourceTexture) {
    texture.wrapS = sourceTexture.wrapS;
    texture.wrapT = sourceTexture.wrapT;
  }
  texture.needsUpdate = true;
  return texture;
}

export interface OriginalLookSources {
  bodyImage: CanvasImageSource;
  headImage: CanvasImageSource;
  opacityImage: CanvasImageSource;
}

export interface GeneratedOriginalLook {
  body: THREE.CanvasTexture;
  head: THREE.CanvasTexture;
  opacity: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Recolours the original Rocketbox high-quality photographic maps in place:
 * skin shading, hair strand detail, facial iris/lip masks, top/bottom garment
 * masks and the separate alpha hair-card texture all keep their source detail.
 */
export function buildOriginalLookTextures(
  kind: OriginalModelKind,
  sources: OriginalLookSources,
  rawConfig: AvatarConfig,
  masks: OriginalMaskSet | null,
  garmentSurface: OriginalGarmentSurface | null = null,
  size = 1024,
): GeneratedOriginalLook | null {
  if (!masks) return null;
  const bodyCanvas = createCanvas(size);
  const headCanvas = createCanvas(size);
  const opacityCanvas = createCanvas(size);
  if (!bodyCanvas || !headCanvas || !opacityCanvas) return null;
  const config = normalizeAvatarConfig(rawConfig);
  const appearance = config.appearance!;
  const hair = config.hair!;
  const outfit = config.outfit!;
  const base = BASE_AVERAGES[kind];

  const skinRgb = effectiveSkinRgb(appearance.skinTone, appearance.undertone);
  const topRgb = hexToRgb(colorHex(TOP_COLORS, outfit.topColor));
  const bottomRgb = hexToRgb(colorHex(BOTTOM_COLORS, outfit.bottomColor));
  const hairRgb = hexToRgb(colorHex(HAIR_COLORS, hair.color));
  const highlightRgb = hair.highlights === "none" ? null : hexToRgb(colorHex(HAIR_HIGHLIGHTS, hair.highlights));
  const eyeRgb = hexToRgb(colorHex(EYE_COLORS, appearance.eyeColor));
  const lipRgb = appearance.lipColor === "natural" ? null : hexToRgb(colorHex(LIP_COLORS, appearance.lipColor));
  const accentRgb = hexToRgb(colorHex(ACCENT_COLORS, outfit.accentColor));
  const secondaryRgb = hexToRgb(colorHex(SECONDARY_COLORS, outfit.secondaryColor));
  const underwearMode = outfit.category === "underwear";

  // Body: skin, top garment, bottom garment.
  bodyCanvas.context.drawImage(sources.bodyImage, 0, 0, size, size);
  const bodyImage = bodyCanvas.context.getImageData(0, 0, size, size);
  const bodyData = bodyImage.data;
  const bodyMask = masks.body;
  const maskW = masks.width;
  const maskH = masks.height;
  const topLum = luminance(...base.bodyTop);
  const bottomLum = luminance(...base.bodyBottom);
  for (let y = 0; y < size; y++) {
    const my = Math.min(maskH - 1, Math.floor((y / size) * maskH));
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const r = bodyData[i]!;
      const g = bodyData[i + 1]!;
      const b = bodyData[i + 2]!;
      if (r + g + b < 24) continue;
      const mx = Math.min(maskW - 1, Math.floor((x / size) * maskW));
      const mi = (my * maskW + mx) * 4;
      const skinW = bodyMask[mi]! / 255;
      const topW = bodyMask[mi + 1]! / 255;
      const bottomW = bodyMask[mi + 2]! / 255;
      const nx = x / size;
      const ny = y / size;
      const isFootwear =
        kind === "f008"
          ? (nx > 0.15 && nx < 0.33 && ny > 0.04 && ny < 0.32) || (nx > 0.67 && nx < 0.85 && ny > 0.04 && ny < 0.32)
          : ny > 0.66 && ((nx > 0.19 && nx < 0.37) || (nx > 0.63 && nx < 0.82));
      const isWatch = kind === "f008" && nx > 0.88 && nx < 0.98 && ny > 0.27 && ny < 0.52;
      const underwearCoverage = underwearMode && !isFootwear && !isWatch;
      if (!underwearCoverage && skinW <= 0 && topW <= 0 && bottomW <= 0) continue;

      let nr = r;
      let ng = g;
      let nb = b;
      if (underwearCoverage) {
        // Flat neutral base skin; 3D lighting/normals provide body shading and
        // avoids transferring baked jeans seams/washes onto bare skin.
        nr = skinRgb[0];
        ng = skinRgb[1];
        nb = skinRgb[2];
      } else {
        if (skinW > 0) {
          const rr = clamp(r / base.bodySkin[0], 0.35, 1.75);
          const gr = clamp(g / base.bodySkin[1], 0.35, 1.75);
          const br = clamp(b / base.bodySkin[2], 0.35, 1.75);
          const tr = clamp(skinRgb[0] * rr, 0, 255);
          const tg = clamp(skinRgb[1] * gr, 0, 255);
          const tb = clamp(skinRgb[2] * br, 0, 255);
          nr = nr * (1 - skinW) + tr * skinW;
          ng = ng * (1 - skinW) + tg * skinW;
          nb = nb * (1 - skinW) + tb * skinW;
        }
        if (topW > 0) {
          const ratio = clamp(luminance(r, g, b) / Math.max(0.001, topLum), 0.28, 1.65);
          const tr = clamp(topRgb[0] * ratio * 1.12, 0, 255);
          const tg = clamp(topRgb[1] * ratio * 1.12, 0, 255);
          const tb = clamp(topRgb[2] * ratio * 1.12, 0, 255);
          nr = nr * (1 - topW) + tr * topW;
          ng = ng * (1 - topW) + tg * topW;
          nb = nb * (1 - topW) + tb * topW;
        }
        if (bottomW > 0) {
          const ratio = clamp(luminance(r, g, b) / Math.max(0.001, bottomLum), 0.4, 1.9);
          const tr = clamp(bottomRgb[0] * ratio, 0, 255);
          const tg = clamp(bottomRgb[1] * ratio, 0, 255);
          const tb = clamp(bottomRgb[2] * ratio, 0, 255);
          nr = nr * (1 - bottomW) + tr * bottomW;
          ng = ng * (1 - bottomW) + tg * bottomW;
          nb = nb * (1 - bottomW) + tb * bottomW;
        }
      }
      bodyData[i] = nr;
      bodyData[i + 1] = ng;
      bodyData[i + 2] = nb;
    }
  }
  if (underwearMode && garmentSurface) {
    const look: CharacterGarmentLook = {
      category: "underwear",
      top: outfit.top,
      bottom: outfit.bottom,
      topColor: topRgb,
      bottomColor: bottomRgb,
      accentColor: accentRgb,
      secondaryColor: secondaryRgb,
    };
    const { rest, uvs, indices, metrics } = garmentSurface;
    const garmentData = new Uint8ClampedArray(size * size * 4);
    const garmentCovered = new Uint8Array(size * size);
    for (let t = 0; t < indices.length; t += 3) {
      const i1 = indices[t]!;
      const i2 = indices[t + 1]!;
      const i3 = indices[t + 2]!;
      const x1 = rest[i1 * 3]!;
      const y1 = rest[i1 * 3 + 1]!;
      const z1 = rest[i1 * 3 + 2]!;
      const x2 = rest[i2 * 3]!;
      const y2 = rest[i2 * 3 + 1]!;
      const z2 = rest[i2 * 3 + 2]!;
      const x3 = rest[i3 * 3]!;
      const y3 = rest[i3 * 3 + 1]!;
      const z3 = rest[i3 * 3 + 2]!;
      const px1 = uvs[i1 * 2]! * size;
      const py1 = uvs[i1 * 2 + 1]! * size;
      const px2 = uvs[i2 * 2]! * size;
      const py2 = uvs[i2 * 2 + 1]! * size;
      const px3 = uvs[i3 * 2]! * size;
      const py3 = uvs[i3 * 2 + 1]! * size;
      const denom = (py2 - py3) * (px1 - px3) + (px3 - px2) * (py1 - py3);
      if (Math.abs(denom) < 1e-8) continue;
      const inv = 1 / denom;
      const minX = Math.max(0, Math.floor(Math.min(px1, px2, px3) - 2));
      const maxX = Math.min(size - 1, Math.ceil(Math.max(px1, px2, px3) + 2));
      const minY = Math.max(0, Math.floor(Math.min(py1, py2, py3) - 2));
      const maxY = Math.min(size - 1, Math.ceil(Math.max(py1, py2, py3) + 2));
      for (let py = minY; py <= maxY; py++) {
        const fy = py + 0.5;
        for (let px = minX; px <= maxX; px++) {
          const fx = px + 0.5;
          const a = ((py2 - py3) * (fx - px3) + (px3 - px2) * (fy - py3)) * inv;
          const b = ((py3 - py1) * (fx - px3) + (px1 - px3) * (fy - py3)) * inv;
          const c = 1 - a - b;
          if (a < -0.003 || b < -0.003 || c < -0.003) continue;
          const x = a * x1 + b * x2 + c * x3;
          const y = a * y1 + b * y2 + c * y3;
          const z = a * z1 + b * z2 + c * z3;
          const color = characterGarmentAt(x, y, z, metrics, look, kind === "m014");
          if (!color) continue;
          const idx = py * size + px;
          const o = idx * 4;
          garmentCovered[idx] = 1;
          garmentData[o] = color[0];
          garmentData[o + 1] = color[1];
          garmentData[o + 2] = color[2];
          garmentData[o + 3] = 255;
        }
      }
    }
    for (let i = 0; i < garmentCovered.length; i++) {
      if (!garmentCovered[i]) continue;
      const o = i * 4;
      bodyImage.data[o] = garmentData[o]!;
      bodyImage.data[o + 1] = garmentData[o + 1]!;
      bodyImage.data[o + 2] = garmentData[o + 2]!;
    }
  }
  bodyCanvas.context.putImageData(bodyImage, 0, 0);

  // Head: skin, hair with highlights, iris and lips.
  headCanvas.context.drawImage(sources.headImage, 0, 0, size, size);
  const headImage = headCanvas.context.getImageData(0, 0, size, size);
  const headData = headImage.data;
  const headMask = masks.head;
  const headHairLum = luminance(...base.headHair);
  for (let y = 0; y < size; y++) {
    const ny = y / size;
    const my = Math.min(maskH - 1, Math.floor(ny * maskH));
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const i = (y * size + x) * 4;
      const r = headData[i]!;
      const g = headData[i + 1]!;
      const b = headData[i + 2]!;
      if (r + g + b < 24) continue;
      const mx = Math.min(maskW - 1, Math.floor(nx * maskW));
      const mi = (my * maskW + mx) * 4;
      const hairW = headMask[mi]! / 255;
      const skinW = headMask[mi + 1]! / 255;
      const third = headMask[mi + 2]! / 255;
      const inEyeIsland = nx > 0.02 && nx < 0.37 && ny > 0.68;
      const eyeW = inEyeIsland ? third : 0;
      const lipW = inEyeIsland ? 0 : third;
      if (hairW <= 0 && skinW <= 0 && eyeW <= 0 && lipW <= 0) continue;

      let nr = r;
      let ng = g;
      let nb = b;
      if (skinW > 0) {
        const rr = clamp(r / base.headSkin[0], 0.35, 1.75);
        const gr = clamp(g / base.headSkin[1], 0.35, 1.75);
        const br = clamp(b / base.headSkin[2], 0.35, 1.75);
        const tr = clamp(skinRgb[0] * rr, 0, 255);
        const tg = clamp(skinRgb[1] * gr, 0, 255);
        const tb = clamp(skinRgb[2] * br, 0, 255);
        nr = nr * (1 - skinW) + tr * skinW;
        ng = ng * (1 - skinW) + tg * skinW;
        nb = nb * (1 - skinW) + tb * skinW;
      }
      if (hairW > 0) {
        const lum = luminance(r, g, b);
        const ratio = lum / Math.max(0.001, headHairLum);
        const factor = clamp(0.38 + 0.72 * ratio, 0.2, 1.65);
        let hr = hairRgb[0] * factor;
        let hg = hairRgb[1] * factor;
        let hb = hairRgb[2] * factor;
        if (highlightRgb) {
          const mix = smoothstep(1.02, 1.5, ratio) * 0.68;
          hr += (highlightRgb[0] - hr) * mix;
          hg += (highlightRgb[1] - hg) * mix;
          hb += (highlightRgb[2] - hb) * mix;
        }
        nr = nr * (1 - hairW) + hr * hairW;
        ng = ng * (1 - hairW) + hg * hairW;
        nb = nb * (1 - hairW) + hb * hairW;
      }
      if (lipW > 0 && lipRgb) {
        const mix = Math.min(1, lipW * 0.55);
        const shade = clamp(0.75 + luminance(r, g, b) * 0.45, 0.55, 1.15);
        nr = nr * (1 - mix) + lipRgb[0] * shade * mix;
        ng = ng * (1 - mix) + lipRgb[1] * shade * mix;
        nb = nb * (1 - mix) + lipRgb[2] * shade * mix;
      }
      if (eyeW > 0) {
        const shade = clamp(0.5 + luminance(r, g, b) * 0.9, 0.35, 1.45);
        const mix = Math.min(1, eyeW);
        nr = nr * (1 - mix) + eyeRgb[0] * shade * mix;
        ng = ng * (1 - mix) + eyeRgb[1] * shade * mix;
        nb = nb * (1 - mix) + eyeRgb[2] * shade * mix;
      }
      headData[i] = nr;
      headData[i + 1] = ng;
      headData[i + 2] = nb;
    }
  }
  headCanvas.context.putImageData(headImage, 0, 0);

  // Hair cards: recolour RGB while preserving alpha and strand detail.
  opacityCanvas.context.clearRect(0, 0, size, size);
  opacityCanvas.context.drawImage(sources.opacityImage, 0, 0, size, size);
  const opacityImage = opacityCanvas.context.getImageData(0, 0, size, size);
  const opacityData = opacityImage.data;
  const cardLumBase = base.opacityLum / 255;
  for (let i = 0; i < opacityData.length; i += 4) {
    const alpha = opacityData[i + 3]!;
    if (alpha === 0) continue;
    const r = opacityData[i]!;
    const g = opacityData[i + 1]!;
    const b = opacityData[i + 2]!;
    const ratio = luminance(r, g, b) / Math.max(0.001, cardLumBase);
    const factor = clamp(0.42 + 0.65 * ratio, 0.22, 1.7);
    let hr = hairRgb[0] * factor;
    let hg = hairRgb[1] * factor;
    let hb = hairRgb[2] * factor;
    if (highlightRgb) {
      const mix = smoothstep(1.02, 1.55, ratio) * 0.6;
      hr += (highlightRgb[0] - hr) * mix;
      hg += (highlightRgb[1] - hg) * mix;
      hb += (highlightRgb[2] - hb) * mix;
    }
    opacityData[i] = clamp(hr, 0, 255);
    opacityData[i + 1] = clamp(hg, 0, 255);
    opacityData[i + 2] = clamp(hb, 0, 255);
  }
  opacityCanvas.context.putImageData(opacityImage, 0, 0);

  const body = finishTexture(bodyCanvas.canvas, null);
  const head = finishTexture(headCanvas.canvas, null);
  const opacity = finishTexture(opacityCanvas.canvas, null);
  return {
    body,
    head,
    opacity,
    dispose() {
      body.dispose();
      head.dispose();
      opacity.dispose();
    },
  };
}
