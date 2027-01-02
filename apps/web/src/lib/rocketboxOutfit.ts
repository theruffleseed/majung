import * as THREE from "three";
import type { Avatar as RocketboxAvatar } from "rocketbox-threejs";
import {
  characterGarmentAt,
  hexToRgb,
  outfitGarmentAt,
  type CharacterGarmentLook,
  type OutfitMetrics,
  type OutfitStyle,
  type Rgb,
} from "./outfits";

export type SkinKind = "female" | "male";

const OUTFIT_BASE_URL = "/avatars/rocketbox/outfit";

// Mean skin colour of the clean Rocketbox sports-body source maps, used to
// retint the photographic skin texture to each avatar preset's face tone.
const SOURCE_SKIN_AVERAGE: Readonly<Record<SkinKind, Rgb>> = {
  female: [199, 146, 117],
  male: [200, 143, 116],
};

// Base wardrobe model skin tones; the outfit body keeps its matching sports
// model head, so both use that model's own skin tone rather than the preset's.
export const OUTFIT_BASE_TONES: Readonly<Record<SkinKind, string>> = {
  female: "#c7916f",
  male: "#c88f74",
};

type LoadedImage = ImageBitmap | HTMLImageElement;

export interface HeadMaskData {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface SkinTextureSet {
  kind: SkinKind;
  colorData: Uint8ClampedArray;
  width: number;
  height: number;
  sourceAverage: Rgb;
  headColorTexture: THREE.Texture;
  headNormalTexture: THREE.Texture;
  headRoughnessTexture: THREE.Texture;
  headMask: HeadMaskData | null;
  dispose: () => void;
}

const headMaskCache = new Map<SkinKind, Promise<HeadMaskData | null>>();

/**
 * Loads the soft semantic mask (R=hair, G=skin, B=iris in eye island / lips elsewhere) generated from
 * the clean Rocketbox head maps. Cached across avatars of the same gender.
 */
function loadHeadMask(kind: SkinKind): Promise<HeadMaskData | null> {
  const cached = headMaskCache.get(kind);
  if (cached) return cached;
  const promise = (async () => {
    try {
      const image = await loadImage(`${OUTFIT_BASE_URL}/${kind}_head_masks.webp`);
      const width = 1024;
      const height = 1024;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) {
        closeImage(image);
        return null;
      }
      context.drawImage(image as CanvasImageSource, 0, 0, width, height);
      closeImage(image);
      return { data: context.getImageData(0, 0, width, height).data, width, height };
    } catch {
      headMaskCache.delete(kind);
      return null;
    }
  })();
  headMaskCache.set(kind, promise);
  return promise;
}

async function loadImage(url: string, signal?: AbortSignal): Promise<LoadedImage> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Could not load ${url}: HTTP ${response.status}`);
  const blob = await response.blob();
  if (typeof createImageBitmap === "function") {
    return await createImageBitmap(blob);
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Could not decode ${url}`));
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function closeImage(image: LoadedImage): void {
  if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) image.close();
}

function textureFromImage(image: LoadedImage): THREE.Texture {
  const texture = new THREE.Texture(image as TexImageSource);
  texture.flipY = false;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function imagePixels(image: LoadedImage): Uint8ClampedArray {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not create a 2D canvas for skin maps");
  context.drawImage(image as CanvasImageSource, 0, 0, image.width, image.height);
  return context.getImageData(0, 0, image.width, image.height).data;
}

/** Loads the cleaned 2048px body skin colour + matching base head skin maps. */
export async function loadSkinTextureSet(kind: SkinKind, signal?: AbortSignal): Promise<SkinTextureSet> {
  if (typeof document === "undefined") throw new Error("Skin maps need a browser document");
  const base = `${OUTFIT_BASE_URL}/${kind}_`;
  const [colorImage, headColorImage, headNormalImage, headRoughnessImage, headMask] = await Promise.all([
    loadImage(`${base}skin_color.webp`, signal),
    loadImage(`${base}head_color.webp`, signal),
    loadImage(`${base}head_normal.webp`, signal),
    loadImage(`${base}head_roughness.webp`, signal),
    loadHeadMask(kind),
  ]);
  let headColorTexture: THREE.Texture | null = null;
  let headNormalTexture: THREE.Texture | null = null;
  let headRoughnessTexture: THREE.Texture | null = null;
  try {
    if (signal?.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
    const colorData = imagePixels(colorImage);
    const width = colorImage.width;
    const height = colorImage.height;
    closeImage(colorImage);
    headColorTexture = textureFromImage(headColorImage);
    headColorTexture.colorSpace = THREE.SRGBColorSpace;
    headNormalTexture = textureFromImage(headNormalImage);
    headRoughnessTexture = textureFromImage(headRoughnessImage);
    return {
      kind,
      colorData,
      width,
      height,
      sourceAverage: SOURCE_SKIN_AVERAGE[kind],
      headColorTexture,
      headNormalTexture,
      headRoughnessTexture,
      headMask,
      dispose() {
        headColorTexture!.dispose();
        headNormalTexture!.dispose();
        headRoughnessTexture!.dispose();
        closeImage(headColorImage);
        closeImage(headNormalImage);
        closeImage(headRoughnessImage);
      },
    };
  } catch (error) {
    headColorTexture?.dispose();
    headNormalTexture?.dispose();
    headRoughnessTexture?.dispose();
    closeImage(colorImage);
    closeImage(headColorImage);
    closeImage(headNormalImage);
    closeImage(headRoughnessImage);
    throw error;
  }
}

/** Removes disconnected leftover swimwear shells from the base body. */
function stripSwimwearShells(mesh: THREE.SkinnedMesh, kind: SkinKind): void {
  if (kind === "male") return;
  const geometry = mesh.geometry as THREE.BufferGeometry;
  const posAttr = geometry.getAttribute("position");
  const uvAttr = geometry.getAttribute("uv");
  const indexAttr = geometry.getIndex();
  if (!posAttr || !indexAttr || !uvAttr) return;
  const count = posAttr.count;
  const parent = new Int32Array(count);
  for (let i = 0; i < count; i++) parent[i] = i;
  const find = (x: number): number => {
    let root = x;
    while (parent[root] !== root) root = parent[root]!;
    while (parent[x] !== root) {
      const next = parent[x]!;
      parent[x] = root;
      x = next;
    }
    return root;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };
  for (let i = 0; i < indexAttr.count; i += 3) {
    const a = indexAttr.getX(i);
    const b = indexAttr.getX(i + 1);
    const c = indexAttr.getX(i + 2);
    union(a, b);
    union(b, c);
  }
  const stats = new Map<number, { verts: number; minY: number; maxY: number; minV: number; maxV: number }>();
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const root = find(i);
    let entry = stats.get(root);
    if (!entry) {
      entry = { verts: 0, minY: Infinity, maxY: -Infinity, minV: Infinity, maxV: -Infinity };
      stats.set(root, entry);
    }
    mesh.getVertexPosition(i, v);
    entry.verts++;
    entry.minY = Math.min(entry.minY, v.y);
    entry.maxY = Math.max(entry.maxY, v.y);
    const uvV = uvAttr.getY(i);
    entry.minV = Math.min(entry.minV, uvV);
    entry.maxV = Math.max(entry.maxV, uvV);
  }
  const removed = new Set<number>();
  for (const [root, entry] of stats) {
    const neckLoop =
      entry.verts >= 80 && entry.verts <= 200 && entry.minY > 1.33 && entry.maxY < 1.52 && entry.minV > 0.75 && entry.maxV < 0.86;
    const tiePiece =
      entry.verts <= 50 && entry.minV > 0.75 && entry.minY > 1.15 && entry.maxY < 1.3;
    if (neckLoop || tiePiece) removed.add(root);
  }
  if (removed.size === 0) return;
  const kept: number[] = [];
  for (let i = 0; i < indexAttr.count; i += 3) {
    const a = indexAttr.getX(i);
    const b = indexAttr.getX(i + 1);
    const c = indexAttr.getX(i + 2);
    if (!removed.has(find(a)) && !removed.has(find(b)) && !removed.has(find(c))) kept.push(a, b, c);
  }
  geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(kept), 1));
}

export interface OutfitSurface {
  kind: SkinKind;
  mesh: THREE.SkinnedMesh;
  originalMaterial: THREE.Material | THREE.Material[];
  rest: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  metrics: OutfitMetrics;
  skinHex: string;
  skin: Rgb;
  masculine: boolean;
  skinMaps: SkinTextureSet;
  material: THREE.MeshStandardMaterial | null;
  mapTexture: THREE.CanvasTexture | null;
  styleMaps: OutfitStyleMaps | null;
  loadToken: number;
  active: OutfitStyle | null;
  activeSkinHex: string | null;
  activeCharacterKey: string | null;
}

interface OutfitStyleMaps {
  normalTexture: THREE.Texture;
  roughnessTexture: THREE.Texture;
  dispose: () => void;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function bodyMesh(avatar: RocketboxAvatar): THREE.SkinnedMesh | null {
  return (
    avatar.skinnedMeshes.find((candidate) => {
      const materials = Array.isArray(candidate.material) ? candidate.material : [candidate.material];
      return materials.some((material) => /body/i.test(material?.name ?? ""));
    }) ?? null
  );
}

/** Captures the base body's bind-pose surface once while it is still at rest. */
export function prepareOutfitSurface(
  avatar: RocketboxAvatar,
  skinMaps: SkinTextureSet,
  skinHex: string,
  masculine: boolean,
): OutfitSurface | null {
  const mesh = bodyMesh(avatar);
  if (!mesh) return null;
  const kind: SkinKind = masculine ? "male" : "female";
  avatar.scene.updateMatrixWorld(true);
  mesh.skeleton?.update();
  stripSwimwearShells(mesh, kind);
  const geometry = mesh.geometry as THREE.BufferGeometry;
  const attr = geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
  const uvAttr = geometry.getAttribute("uv") as THREE.BufferAttribute | undefined;
  if (!attr || !uvAttr || attr.count < 50) return null;

  const count = attr.count;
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
  if (indexAttr) {
    for (let i = 0; i < indexAttr.count; i++) indices[i] = indexAttr.getX(i);
  } else {
    for (let i = 0; i < count; i++) indices[i] = i;
  }

  const bone = (name: string): Vec3 | null => {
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
      const y = rest[i * 3 + 1];
      const x = Math.abs(rest[i * 3]);
      const z = rest[i * 3 + 2];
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

  return {
    kind,
    mesh,
    originalMaterial: mesh.material,
    rest,
    uvs,
    indices,
    metrics,
    skinHex,
    skin: hexToRgb(skinHex),
    masculine,
    skinMaps,
    material: null,
    mapTexture: null,
    styleMaps: null,
    loadToken: 0,
    active: null,
    activeSkinHex: null,
    activeCharacterKey: null,
  };
}

export interface OutfitPaintSurface {
  rest: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  metrics: OutfitMetrics;
  skin: Rgb;
  masculine?: boolean;
  garmentShade?: (px: number, py: number) => number;
  skinSource?: {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    average: Rgb;
  };
}

function fabricShade(px: number, py: number): number {
  const weave = Math.sin(px * 1.9) * Math.sin(py * 1.9) * 0.018;
  const grain = Math.sin(px * 12.9898 + py * 78.233) * 43758.5453;
  const noise = (grain - Math.floor(grain) - 0.5) * 0.03;
  return 1 + weave + noise;
}

/** Paints skin + garment albedo into an RGBA buffer in UV space. */
function paintPixels(
  surface: OutfitPaintSurface,
  size: number,
  garmentAt: (x: number, y: number, z: number) => Rgb | null,
): Uint8ClampedArray {
  const { rest, uvs, indices, skin, skinSource } = surface;
  const data = new Uint8ClampedArray(size * size * 4);
  const covered = new Uint8Array(size * size);
  const [sr, sg, sb] = skin;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = sr;
    data[i + 1] = sg;
    data[i + 2] = sb;
    data[i + 3] = 255;
  }

  const padded = new Uint8Array(size * size);
  const PAD_PX = 8;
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
    const absDenom = Math.abs(denom);
    const lenA = Math.hypot(px2 - px3, py2 - py3);
    const lenB = Math.hypot(px3 - px1, py3 - py1);
    const lenC = Math.hypot(px1 - px2, py1 - py2);
    const tolA = lenA > 1e-4 ? Math.min(0.45, PAD_PX * lenA / absDenom) : 0;
    const tolB = lenB > 1e-4 ? Math.min(0.45, PAD_PX * lenB / absDenom) : 0;
    const tolC = lenC > 1e-4 ? Math.min(0.45, PAD_PX * lenC / absDenom) : 0;
    const minX = Math.max(0, Math.floor(Math.min(px1, px2, px3) - PAD_PX - 1));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(px1, px2, px3) + PAD_PX + 1));
    const minY = Math.max(0, Math.floor(Math.min(py1, py2, py3) - PAD_PX - 1));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(py1, py2, py3) + PAD_PX + 1));
    for (let py = minY; py <= maxY; py++) {
      const fy = py + 0.5;
      for (let px = minX; px <= maxX; px++) {
        const fx = px + 0.5;
        const a = ((py2 - py3) * (fx - px3) + (px3 - px2) * (fy - py3)) * inv;
        const b = ((py3 - py1) * (fx - px3) + (px1 - px3) * (fy - py3)) * inv;
        const c = 1 - a - b;
        const idx = py * size + px;
        const exact = a >= -0.001 && b >= -0.001 && c >= -0.001;
        if (!exact) {
          if (covered[idx] || padded[idx]) continue;
          if (a < -tolA || b < -tolB || c < -tolC) continue;
        }
        const x = a * x1 + b * x2 + c * x3;
        const y = a * y1 + b * y2 + c * y3;
        const z = a * z1 + b * z2 + c * z3;
        const garment = garmentAt(x, y, z);
        const offset = idx * 4;
        if (exact) {
          covered[idx] = 1;
        } else {
          padded[idx] = 1;
        }
        if (garment) {
          const shade = surface.garmentShade ? surface.garmentShade(px, py) : 1;
          data[offset] = clamp(garment[0] * shade, 0, 255);
          data[offset + 1] = clamp(garment[1] * shade, 0, 255);
          data[offset + 2] = clamp(garment[2] * shade, 0, 255);
        } else if (skinSource) {
          const source = skinSource;
          const sx = Math.min(source.width - 1, Math.floor((px / size) * source.width));
          const sy = Math.min(source.height - 1, Math.floor((py / size) * source.height));
          const so = (sy * source.width + sx) * 4;
          const r = source.data[so]!;
          const g = source.data[so + 1]!;
          const b = source.data[so + 2]!;
          if (r + g + b < 24) {
            data[offset] = sr;
            data[offset + 1] = sg;
            data[offset + 2] = sb;
          } else {
            const rr = clamp(r / source.average[0], 0.25, 1.75);
            const gr = clamp(g / source.average[1], 0.25, 1.75);
            const br = clamp(b / source.average[2], 0.25, 1.75);
            data[offset] = clamp(skin[0] * rr, 0, 255);
            data[offset + 1] = clamp(skin[1] * gr, 0, 255);
            data[offset + 2] = clamp(skin[2] * br, 0, 255);
          }
        } else {
          data[offset] = sr;
          data[offset + 1] = sg;
          data[offset + 2] = sb;
        }
        data[offset + 3] = 255;
      }
    }
  }
  return data;
}

export function paintOutfitPixels(surface: OutfitPaintSurface, style: OutfitStyle, size = 2048): Uint8ClampedArray {
  const { metrics, masculine = false } = surface;
  return paintPixels(surface, size, (x, y, z) => outfitGarmentAt(x, y, z, metrics, style, masculine));
}

export function paintCharacterPixels(
  surface: OutfitPaintSurface,
  look: CharacterGarmentLook,
  size = 1024,
): Uint8ClampedArray {
  const { metrics, masculine = false } = surface;
  return paintPixels(surface, size, (x, y, z) => characterGarmentAt(x, y, z, metrics, look, masculine));
}

async function loadStyleMaps(kind: SkinKind, style: OutfitStyle): Promise<OutfitStyleMaps> {
  const base = `${OUTFIT_BASE_URL}/${kind}_${style}_`;
  const [normalImage, roughnessImage] = await Promise.all([
    loadImage(`${base}normal.webp`),
    loadImage(`${base}roughness.webp`),
  ]);
  try {
    const normalTexture = textureFromImage(normalImage);
    const roughnessTexture = textureFromImage(roughnessImage);
    return {
      normalTexture,
      roughnessTexture,
      dispose() {
        normalTexture.dispose();
        roughnessTexture.dispose();
        closeImage(normalImage);
        closeImage(roughnessImage);
      },
    };
  } catch (error) {
    closeImage(normalImage);
    closeImage(roughnessImage);
    throw error;
  }
}

function disposeActiveMaterial(surface: OutfitSurface): void {
  surface.material?.dispose();
  surface.mapTexture?.dispose();
  surface.styleMaps?.dispose();
  surface.material = null;
  surface.mapTexture = null;
  surface.styleMaps = null;
  surface.active = null;
  surface.activeSkinHex = null;
  surface.activeCharacterKey = null;
}

function paintOutfitTexture(
  surface: OutfitSurface,
  style: OutfitStyle,
  size: number,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const image = context.createImageData(size, size);
  image.data.set(
    paintOutfitPixels(
      {
        rest: surface.rest,
        uvs: surface.uvs,
        indices: surface.indices,
        metrics: surface.metrics,
        skin: surface.skin,
        masculine: surface.masculine,
        skinSource: {
          data: surface.skinMaps.colorData,
          width: surface.skinMaps.width,
          height: surface.skinMaps.height,
          average: surface.skinMaps.sourceAverage,
        },
      },
      style,
      size,
    ),
  );
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function applyOutfit(surface: OutfitSurface, style: OutfitStyle, skinHex: string): void {
  if (surface.active === style && surface.activeSkinHex === skinHex) return;
  surface.skinHex = skinHex;
  surface.skin = hexToRgb(skinHex);
  disposeActiveMaterial(surface);
  const token = ++surface.loadToken;
  const size = surface.skinMaps.width;
  const texture = paintOutfitTexture(surface, style, size);
  if (!texture) return;
  const material = new THREE.MeshStandardMaterial({
    name: `outfit_${style}`,
    map: texture,
    roughness: 0.9,
    metalness: 0,
    envMapIntensity: 0.85,
  });
  surface.mesh.material = material;
  surface.material = material;
  surface.mapTexture = texture;
  surface.active = style;
  surface.activeSkinHex = skinHex;
  void loadStyleMaps(surface.kind, style)
    .then((maps) => {
      if (surface.loadToken !== token || surface.material !== material) {
        maps.dispose();
        return;
      }
      surface.styleMaps = maps;
      material.normalMap = maps.normalTexture;
      material.normalScale.set(1.15, 1.15);
      material.roughnessMap = maps.roughnessTexture;
      material.roughness = 1;
      material.needsUpdate = true;
    })
    .catch(() => {
      // Keep the colour-only material if the auxiliary maps cannot load.
    });
}

function paintCharacterTexture(
  surface: OutfitSurface,
  look: CharacterGarmentLook,
  size: number,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const image = context.createImageData(size, size);
  image.data.set(
    paintCharacterPixels(
      {
        rest: surface.rest,
        uvs: surface.uvs,
        indices: surface.indices,
        metrics: surface.metrics,
        skin: surface.skin,
        masculine: surface.masculine,
        garmentShade: fabricShade,
        skinSource: {
          data: surface.skinMaps.colorData,
          width: surface.skinMaps.width,
          height: surface.skinMaps.height,
          average: surface.skinMaps.sourceAverage,
        },
      },
      look,
      size,
    ),
  );
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  // The modular garment painter writes into the tightly packed Rocketbox body
  // atlas. Nearest sampling keeps UV island borders from bleeding neighbouring
  // skin/garment colours across seams (mipmaps are disabled for the same reason).
  texture.generateMipmaps = false;
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

function styleForCategory(category: string): OutfitStyle {
  if (category === "sportswear") return "sports";
  if (category === "swimwear") return "bikini";
  if (category === "underwear") return "bra";
  return "light";
}

export function applyCharacterLook(
  surface: OutfitSurface,
  look: CharacterGarmentLook,
  skinHex: string,
  size = 1024,
): void {
  const key = [
    look.category,
    look.top,
    look.bottom,
    look.topColor.join(","),
    look.bottomColor.join(","),
    look.accentColor.join(","),
    look.secondaryColor.join(","),
    skinHex,
    size,
  ].join("|");
  if (surface.activeCharacterKey === key && surface.material) return;
  surface.skinHex = skinHex;
  surface.skin = hexToRgb(skinHex);
  disposeActiveMaterial(surface);
  const token = ++surface.loadToken;
  const texture = paintCharacterTexture(surface, look, size);
  if (!texture) return;
  const material = new THREE.MeshStandardMaterial({
    name: `character_${look.category}_${look.top}`,
    map: texture,
    roughness: 0.88,
    metalness: 0,
    envMapIntensity: 0.85,
  });
  surface.mesh.material = material;
  surface.material = material;
  surface.mapTexture = texture;
  surface.activeCharacterKey = key;
  surface.activeSkinHex = skinHex;
  const style = styleForCategory(look.category);
  void loadStyleMaps(surface.kind, style)
    .then((maps) => {
      if (surface.loadToken !== token || surface.material !== material) {
        maps.dispose();
        return;
      }
      surface.styleMaps = maps;
      material.normalMap = maps.normalTexture;
      material.normalScale.set(1.15, 1.15);
      material.roughnessMap = maps.roughnessTexture;
      material.roughness = 1;
      material.needsUpdate = true;
    })
    .catch(() => {
      // Colour-only material remains if auxiliary maps fail to load.
    });
}

export interface CharacterHeadLook {
  skin: Rgb;
  hair: Rgb;
  highlight: Rgb | null;
  eye: Rgb | null;
  lip: Rgb | null;
}

const SOURCE_HEAD_AVERAGE: Readonly<Record<SkinKind, Rgb>> = {
  female: [191, 142, 106],
  male: [203, 149, 117],
};

const SOURCE_HAIR_LUMINANCE: Readonly<Record<SkinKind, number>> = {
  female: 97,
  male: 85,
};

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Generates a recoloured head/face texture from the clean Rocketbox head map:
 * skin shading is preserved channel-wise, hair keeps strand detail with optional
 * highlights, and eye/lip pixels can be tinted independently. Semantic masks are
 * derived from the fixed clean base maps so hairline/neck seams stay clean.
 */
export function paintCharacterHeadTexture(
  skinMaps: SkinTextureSet,
  kind: SkinKind,
  look: CharacterHeadLook,
  size = 1024,
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const image = skinMaps.headColorTexture.image as CanvasImageSource | undefined;
  if (!image) return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, size, size);
  const imageData = context.getImageData(0, 0, size, size);
  const data = imageData.data;
  const baseSkin = SOURCE_HEAD_AVERAGE[kind];
  const baseHairLum = SOURCE_HAIR_LUMINANCE[kind];
  const [skinR, skinG, skinB] = look.skin;
  const [hairR, hairG, hairB] = look.hair;
  const mask = skinMaps.headMask;

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const index = (y * size + x) * 4;
      const r = data[index]!;
      const g = data[index + 1]!;
      const b = data[index + 2]!;
      if (r + g + b < 32) continue;
      if (!mask) continue;

      const mx = Math.min(mask.width - 1, Math.floor(nx * mask.width));
      const my = Math.min(mask.height - 1, Math.floor(ny * mask.height));
      const mi = (my * mask.width + mx) * 4;
      const third = mask.data[mi + 2]! / 255;
      const inEyeIsland = nx > 0.15 && nx < 0.37 && ny > 0.8;
      const hairW = mask.data[mi]! / 255;
      const skinW = mask.data[mi + 1]! / 255;
      const eyeW = inEyeIsland ? third : 0;
      const lipW = inEyeIsland ? 0 : third;

      const rr = Math.max(0.22, Math.min(1.75, r / baseSkin[0]));
      const gr = Math.max(0.22, Math.min(1.75, g / baseSkin[1]));
      const br = Math.max(0.22, Math.min(1.75, b / baseSkin[2]));
      let tr = r;
      let tg = g;
      let tb = b;

      if (skinW > 0) {
        const mix = Math.min(1, skinW);
        tr += (skinR * rr - tr) * mix;
        tg += (skinG * gr - tg) * mix;
        tb += (skinB * br - tb) * mix;
      }
      if (hairW > 0) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const ratio = lum / baseHairLum;
        const factor = Math.max(0.16, Math.min(1.7, 0.34 + 0.78 * ratio));
        let hr = hairR * factor;
        let hg = hairG * factor;
        let hb = hairB * factor;
        if (look.highlight) {
          const highlightMix = smoothstep(1.05, 1.5, ratio) * 0.72;
          hr += (look.highlight[0] - hr) * highlightMix;
          hg += (look.highlight[1] - hg) * highlightMix;
          hb += (look.highlight[2] - hb) * highlightMix;
        }
        const mix = Math.min(1, hairW);
        tr += (hr - tr) * mix;
        tg += (hg - tg) * mix;
        tb += (hb - tb) * mix;
      }
      if (lipW > 0 && look.lip) {
        const lipLum = Math.max(0.45, Math.min(1.25, 0.95 + (r + g + b) / 765));
        const mix = Math.min(1, lipW * 0.62);
        tr += (look.lip[0] * lipLum - tr) * mix;
        tg += (look.lip[1] * lipLum - tg) * mix;
        tb += (look.lip[2] * lipLum - tb) * mix;
      }
      if (eyeW > 0 && look.eye) {
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 160;
        const factor = Math.max(0.35, Math.min(1.5, 0.55 + lum * 0.85));
        const mix = Math.min(1, eyeW);
        tr += (look.eye[0] * factor - tr) * mix;
        tg += (look.eye[1] * factor - tg) * mix;
        tb += (look.eye[2] * factor - tb) * mix;
      }

      if (hairW + skinW + eyeW + lipW <= 0) continue;
      data[index] = clamp(tr, 0, 255);
      data[index + 1] = clamp(tg, 0, 255);
      data[index + 2] = clamp(tb, 0, 255);
    }
  }
  context.putImageData(imageData, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function restoreOutfit(surface: OutfitSurface): void {
  if (surface.active === null) return;
  surface.mesh.material = surface.originalMaterial;
  surface.loadToken++;
  disposeActiveMaterial(surface);
}

export function disposeOutfitSurface(surface: OutfitSurface): void {
  restoreOutfit(surface);
  surface.skinMaps.dispose();
}
