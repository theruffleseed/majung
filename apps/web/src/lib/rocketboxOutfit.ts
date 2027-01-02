import * as THREE from "three";
import type { Avatar as RocketboxAvatar } from "rocketbox-threejs";
import {
  hexToRgb,
  outfitGarmentAt,
  type OutfitMetrics,
  type OutfitStyle,
  type Rgb,
} from "./outfits";

export type SkinKind = "female" | "male";

const OUTFIT_BASE_URL = "/avatars/rocketbox/outfit";

// Mean skin colour of the clean Rocketbox sports-body source maps, used to
// retint the photo skin texture to each avatar preset's face tone.
const SOURCE_SKIN_AVERAGE: Readonly<Record<SkinKind, Rgb>> = {
  female: [199, 146, 117],
  male: [200, 143, 116],
};

type LoadedImage = ImageBitmap | HTMLImageElement;

export interface SkinTextureSet {
  kind: SkinKind;
  colorData: Uint8ClampedArray;
  width: number;
  height: number;
  sourceAverage: Rgb;
  normalTexture: THREE.Texture;
  roughnessTexture: THREE.Texture;
  dispose: () => void;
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

/** Loads the cleaned high-resolution skin colour/normal/roughness maps. */
export async function loadSkinTextureSet(kind: SkinKind, signal?: AbortSignal): Promise<SkinTextureSet> {
  if (typeof document === "undefined") throw new Error("Skin maps need a browser document");
  const base = `${OUTFIT_BASE_URL}/${kind}_skin_`;
  const [colorImage, normalImage, roughnessImage] = await Promise.all([
    loadImage(`${base}color.webp`, signal),
    loadImage(`${base}normal.webp`, signal),
    loadImage(`${base}roughness.webp`, signal),
  ]);
  try {
    if (signal?.aborted) throw signal.reason ?? new DOMException("Aborted", "AbortError");
    const width = colorImage.width;
    const height = colorImage.height;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Could not create a 2D canvas for skin maps");
    context.drawImage(colorImage as CanvasImageSource, 0, 0, width, height);
    const colorData = context.getImageData(0, 0, width, height).data;
    // The colour pixels are copied now; only the normal/roughness bitmaps are
    // still needed by their GPU textures.
    closeImage(colorImage);
    const normalTexture = textureFromImage(normalImage);
    const roughnessTexture = textureFromImage(roughnessImage);
    return {
      kind,
      colorData,
      width,
      height,
      sourceAverage: SOURCE_SKIN_AVERAGE[kind],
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
    closeImage(colorImage);
    closeImage(normalImage);
    closeImage(roughnessImage);
    throw error;
  }
}

export interface NeckFiller {
  mesh: THREE.SkinnedMesh;
  material: THREE.MeshStandardMaterial;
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

/**
 * The studio skinship base body has a collar opening that was filled by its
 * original head. Keep just the low neck/collar triangles from that head as a
 * skinned skin filler so swapping in another preset's head never leaves holes.
 */
export function prepareNeckFiller(
  avatar: RocketboxAvatar,
  kind: SkinKind,
  skinHex: string,
): NeckFiller | null {
  const head = avatar.skinnedMeshes.find((candidate) => {
    const materials = Array.isArray(candidate.material) ? candidate.material : [candidate.material];
    return materials.some((material) => /head/i.test(material?.name ?? ""));
  });
  if (!head) return null;
  const geometry = head.geometry as THREE.BufferGeometry;
  const posAttr = geometry.getAttribute("position");
  const indexAttr = geometry.getIndex();
  if (!posAttr || !indexAttr) return null;
  avatar.scene.updateMatrixWorld(true);
  const neck = avatar.getBone("Bip01 Neck");
  let neckY = kind === "male" ? 1.52 : 1.45;
  if (neck) {
    const p = new THREE.Vector3();
    neck.getWorldPosition(p);
    avatar.scene.worldToLocal(p);
    neckY = p.y;
  }
  const cut = neckY + (kind === "male" ? 0.03 : 0.04);
  const count = posAttr.count;
  const restY = new Float32Array(count);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    head.getVertexPosition(i, v);
    restY[i] = v.y;
  }
  const kept: number[] = [];
  for (let i = 0; i < indexAttr.count; i += 3) {
    const a = indexAttr.getX(i);
    const b = indexAttr.getX(i + 1);
    const c = indexAttr.getX(i + 2);
    if (Math.max(restY[a]!, restY[b]!, restY[c]!) <= cut) kept.push(a, b, c);
  }
  if (kept.length === 0) return null;
  geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(kept), 1));
  const material = new THREE.MeshStandardMaterial({
    name: "neck_fill",
    color: skinHex,
    roughness: 0.68,
    metalness: 0,
    envMapIntensity: 0.65,
  });
  head.material = material;
  return { mesh: head, material };
}

export interface OutfitSurface {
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
  active: OutfitStyle | null;
  activeSkinHex: string | null;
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

/**
 * Captures the base body's bind-pose surface once while the model is still in
 * its rest pose. Outfit textures are painted in UV space against this surface
 * and swapped onto the same skinned mesh.
 */
export function prepareOutfitSurface(
  avatar: RocketboxAvatar,
  skinMaps: SkinTextureSet,
  skinHex: string,
  masculine: boolean,
): OutfitSurface | null {
  const mesh = bodyMesh(avatar);
  if (!mesh) return null;
  avatar.scene.updateMatrixWorld(true);
  mesh.skeleton?.update();
  stripSwimwearShells(mesh, masculine ? "male" : "female");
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
    active: null,
    activeSkinHex: null,
  };
}

export interface OutfitPaintSurface {
  rest: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  metrics: OutfitMetrics;
  skin: Rgb;
  masculine?: boolean;
  /** Clean photographic skin colour map; when present, bare skin keeps its real shading. */
  skinSource?: {
    data: Uint8ClampedArray;
    width: number;
    height: number;
    average: Rgb;
  };
}

function fabricShade(px: number, py: number): number {
  // High-frequency woven sheen to keep cloth from looking like flat plastic.
  const weave = Math.sin(px * 1.9) * Math.sin(py * 1.9) * 0.018;
  const grain = Math.sin(px * 12.9898 + py * 78.233) * 43758.5453;
  const noise = (grain - Math.floor(grain) - 0.5) * 0.03;
  return 1 + weave + noise;
}

/** Paints skin + garment albedo into an RGBA buffer in UV space. */
export function paintOutfitPixels(surface: OutfitPaintSurface, style: OutfitStyle, size = 2048): Uint8ClampedArray {
  const { rest, uvs, indices, metrics, skin, masculine = false, skinSource } = surface;
  const data = new Uint8ClampedArray(size * size * 4);
  const [sr, sg, sb] = skin;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = sr;
    data[i + 1] = sg;
    data[i + 2] = sb;
    data[i + 3] = 255;
  }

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
    const minX = Math.max(0, Math.floor(Math.min(px1, px2, px3) - 1));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(px1, px2, px3) + 1));
    const minY = Math.max(0, Math.floor(Math.min(py1, py2, py3) - 1));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(py1, py2, py3) + 1));
    const denom = (py2 - py3) * (px1 - px3) + (px3 - px2) * (py1 - py3);
    if (Math.abs(denom) < 1e-8) continue;
    const inv = 1 / denom;
    for (let py = minY; py <= maxY; py++) {
      const fy = py + 0.5;
      for (let px = minX; px <= maxX; px++) {
        const fx = px + 0.5;
        const a = ((py2 - py3) * (fx - px3) + (px3 - px2) * (fy - py3)) * inv;
        const b = ((py3 - py1) * (fx - px3) + (px1 - px3) * (fy - py3)) * inv;
        const c = 1 - a - b;
        if (a < -0.001 || b < -0.001 || c < -0.001) continue;
        const x = a * x1 + b * x2 + c * x3;
        const y = a * y1 + b * y2 + c * y3;
        const z = a * z1 + b * z2 + c * z3;
        const garment = outfitGarmentAt(x, y, z, metrics, style, masculine);
        const offset = (py * size + px) * 4;
        if (garment) {
          const shade = fabricShade(px, py);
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
            // Retain photographic skin detail and local colour variation while
            // shifting the overall tone to match the selected avatar's head.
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

function disposeActiveMaterial(surface: OutfitSurface): void {
  surface.material?.dispose();
  surface.mapTexture?.dispose();
  surface.material = null;
  surface.mapTexture = null;
  surface.active = null;
  surface.activeSkinHex = null;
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
  const size = surface.skinMaps.width;
  const texture = paintOutfitTexture(surface, style, size);
  if (!texture) return;
  const material = new THREE.MeshStandardMaterial({
    name: `outfit_${style}`,
    map: texture,
    normalMap: surface.skinMaps.normalTexture,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughnessMap: surface.skinMaps.roughnessTexture,
    roughness: 0.72,
    metalness: 0,
    envMapIntensity: 0.8,
  });
  surface.mesh.material = material;
  surface.material = material;
  surface.mapTexture = texture;
  surface.active = style;
  surface.activeSkinHex = skinHex;
}

export function restoreOutfit(surface: OutfitSurface): void {
  if (surface.active === null) return;
  surface.mesh.material = surface.originalMaterial;
  disposeActiveMaterial(surface);
}

export function disposeOutfitSurface(surface: OutfitSurface): void {
  restoreOutfit(surface);
  surface.skinMaps.dispose();
}
