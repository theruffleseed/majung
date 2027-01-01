import * as THREE from "three";
import type { Avatar as RocketboxAvatar } from "rocketbox-threejs";
import {
  hexToRgb,
  outfitColorAt,
  type OutfitMetrics,
  type OutfitStyle,
  type Rgb,
} from "./outfits";

export interface OutfitSurface {
  mesh: THREE.SkinnedMesh;
  originalMaterial: THREE.Material | THREE.Material[];
  rest: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  metrics: OutfitMetrics;
  skin: Rgb;
  textures: Map<OutfitStyle, THREE.CanvasTexture>;
  materials: Map<OutfitStyle, THREE.MeshStandardMaterial>;
  active: OutfitStyle | null;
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
 * Captures the body's bind-pose surface and proportions once while the model is
 * still in its rest pose. Outfit textures are painted in UV space against this
 * surface, then swapped onto the same skinned mesh so the clothes follow every
 * animation and the soft-body deformation without extra geometry.
 */
export function prepareOutfitSurface(avatar: RocketboxAvatar, skinHex: string): OutfitSurface | null {
  const mesh = bodyMesh(avatar);
  if (!mesh) return null;
  const geometry = mesh.geometry as THREE.BufferGeometry;
  const attr = geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
  const uvAttr = geometry.getAttribute("uv") as THREE.BufferAttribute | undefined;
  if (!attr || !uvAttr || attr.count < 50) return null;

  avatar.scene.updateMatrixWorld(true);
  mesh.skeleton?.update();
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
    skin: hexToRgb(skinHex),
    textures: new Map(),
    materials: new Map(),
    active: null,
  };
}

export interface OutfitPaintSurface {
  rest: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
  metrics: OutfitMetrics;
  skin: Rgb;
}

/** Paints skin and garment albedo into an RGBA buffer in UV space. */
export function paintOutfitPixels(surface: OutfitPaintSurface, style: OutfitStyle, size = 1024): Uint8ClampedArray {
  const { rest, uvs, indices, metrics, skin } = surface;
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
        const [r, g, bl] = outfitColorAt(x, y, z, metrics, style, skin);
        const offset = (py * size + px) * 4;
        data[offset] = clamp(r, 0, 255);
        data[offset + 1] = clamp(g, 0, 255);
        data[offset + 2] = clamp(bl, 0, 255);
        data[offset + 3] = 255;
      }
    }
  }
  return data;
}

function paintOutfitTexture(surface: OutfitSurface, style: OutfitStyle, size = 1024): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const image = context.createImageData(size, size);
  image.data.set(paintOutfitPixels(surface, style, size));
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function applyOutfit(surface: OutfitSurface, style: OutfitStyle): void {
  if (surface.active === style) return;
  let material = surface.materials.get(style);
  if (!material) {
    const texture = paintOutfitTexture(surface, style);
    if (!texture) return;
    material = new THREE.MeshStandardMaterial({
      name: `outfit_${style}`,
      map: texture,
      roughness: 0.72,
      metalness: 0,
    });
    surface.textures.set(style, texture);
    surface.materials.set(style, material);
  }
  surface.mesh.material = material;
  surface.active = style;
}

export function restoreOutfit(surface: OutfitSurface): void {
  if (surface.active === null) return;
  surface.mesh.material = surface.originalMaterial;
  surface.active = null;
}

export function disposeOutfitSurface(surface: OutfitSurface): void {
  restoreOutfit(surface);
  for (const material of surface.materials.values()) material.dispose();
  for (const texture of surface.textures.values()) texture.dispose();
  surface.materials.clear();
  surface.textures.clear();
}
