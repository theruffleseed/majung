import * as THREE from "three";
import type { Avatar as RocketboxAvatar } from "rocketbox-threejs";
import type { AvatarBodyParams } from "@maju-ng/shared-types";

export type CharacterDeformMode = "body" | "head";

export interface CharacterMeshDeform {
  mesh: THREE.SkinnedMesh;
  geometry: THREE.BufferGeometry;
  originalAttribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  outputAttribute: THREE.BufferAttribute;
  outputArray: Float32Array;
  baseRaw: Float32Array;
  rest: Float32Array;
  inv: Float32Array;
  mode: CharacterDeformMode;
  /** Computes the deformed raw vertex positions into target (defaults to outputArray). */
  compute: (params: AvatarBodyParams, target?: Float32Array) => void;
  /** Restores the original geometry attribute. */
  restore: () => void;
}

interface BonePos {
  x: number;
  y: number;
  z: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function gauss(value: number, center: number, sigma: number): number {
  const d = (value - center) / sigma;
  return Math.exp(-d * d);
}

function invert3(m: number[]): [number, number, number, number, number, number, number, number, number] {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-9) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const inv = 1 / det;
  return [
    A * inv,
    -(b * i - c * h) * inv,
    (b * f - c * e) * inv,
    B * inv,
    (a * i - c * g) * inv,
    -(a * f - c * d) * inv,
    C * inv,
    -(a * h - b * g) * inv,
    (a * e - b * d) * inv,
  ];
}

function modelBone(avatar: RocketboxAvatar, name: string): BonePos | null {
  const found = avatar.getBone(name);
  if (!found) return null;
  const p = new THREE.Vector3();
  found.getWorldPosition(p);
  avatar.scene.worldToLocal(p);
  return { x: p.x, y: p.y, z: p.z };
}

function findMesh(avatar: RocketboxAvatar, materialPattern: RegExp): THREE.SkinnedMesh | null {
  return (
    avatar.skinnedMeshes.find((candidate) => {
      const materials = Array.isArray(candidate.material) ? candidate.material : [candidate.material];
      return materials.some((material) => materialPattern.test(material?.name ?? ""));
    }) ?? null
  );
}

/**
 * Captures bind-pose skinning transforms and anatomical region weights once,
 * then supports fast smooth vertex deformation for body-proportion sliders.
 */
export function createCharacterMeshDeform(
  avatar: RocketboxAvatar,
  mesh: THREE.SkinnedMesh,
  mode: CharacterDeformMode,
): CharacterMeshDeform | null {
  const geometry = mesh.geometry as THREE.BufferGeometry;
  const attr = geometry.getAttribute("position") as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
  if (!attr || attr.count < 20) return null;

  avatar.scene.updateMatrixWorld(true);
  mesh.skeleton?.update();
  const count = attr.count;
  const baseRaw = new Float32Array(count * 3);
  const rest = new Float32Array(count * 3);
  const inv = new Float32Array(count * 9);
  const v = new THREE.Vector3();
  const raw = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const x = attr.getX(i);
    const y = attr.getY(i);
    const z = attr.getZ(i);
    baseRaw[i * 3] = x;
    baseRaw[i * 3 + 1] = y;
    baseRaw[i * 3 + 2] = z;
    raw.set(x, y, z);
    mesh.getVertexPosition(i, v);
    rest[i * 3] = v.x;
    rest[i * 3 + 1] = v.y;
    rest[i * 3 + 2] = v.z;
    const restPoint = v.clone();
    const columns: number[][] = [];
    for (let axis = 0; axis < 3; axis++) {
      const probe = raw.clone();
      probe.setComponent(axis, probe.getComponent(axis) + 1);
      mesh.applyBoneTransform(i, probe);
      columns.push([probe.x - restPoint.x, probe.y - restPoint.y, probe.z - restPoint.z]);
    }
    const forward = [
      columns[0]![0]!, columns[1]![0]!, columns[2]![0]!,
      columns[0]![1]!, columns[1]![1]!, columns[2]![1]!,
      columns[0]![2]!, columns[1]![2]!, columns[2]![2]!,
    ];
    inv.set(invert3(forward), i * 9);
  }

  const pelvis = modelBone(avatar, "Bip01 Pelvis");
  const spine1 = modelBone(avatar, "Bip01 Spine1");
  const spine2 = modelBone(avatar, "Bip01 Spine2");
  const neck = modelBone(avatar, "Bip01 Neck");
  const upperL = modelBone(avatar, "Bip01 L UpperArm");
  const upperR = modelBone(avatar, "Bip01 R UpperArm");
  const calfL = modelBone(avatar, "Bip01 L Calf");
  const footL = modelBone(avatar, "Bip01 L Foot");
  const armSpan = upperL ? Math.abs(upperL.x) : 0.18;
  const pelvisY = pelvis?.y ?? 0.91;
  const hipY = pelvisY;
  const waistY = spine1?.y ?? 1.16;
  const chestY = spine1 && spine2 ? (spine1.y + spine2.y) / 2 + 0.02 : 1.26;
  const shoulderY = upperL?.y ?? 1.38;
  const neckY = neck?.y ?? 1.45;
  const kneeY = calfL?.y ?? 0.5;
  const ankleY = footL?.y ?? 0.1;

  // Chest Gaussians matching the existing soft-body anchor geometry.
  let frontZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = rest[i * 3]!;
    const y = rest[i * 3 + 1]!;
    const z = rest[i * 3 + 2]!;
    if (Math.abs(x) < armSpan * 0.9 && y > chestY - 0.16 && y < chestY + 0.15 && z > frontZ) frontZ = z;
  }
  if (!Number.isFinite(frontZ)) frontZ = 0.1;
  const chestX = Math.max(0.052, armSpan * 0.43);
  const chestZ = frontZ - 0.05;
  const chestSigX = Math.max(0.072, chestX * 1.05);
  const chestSigY = 0.095;
  const chestSigZ = 0.085;

  // Region weights from the skin weights (up to four bones per vertex).
  const skinIndex = geometry.getAttribute("skinIndex") as THREE.BufferAttribute | undefined;
  const skinWeight = geometry.getAttribute("skinWeight") as THREE.BufferAttribute | undefined;
  const regionTorso = new Float32Array(count);
  const regionArmL = new Float32Array(count);
  const regionArmR = new Float32Array(count);
  const regionLegL = new Float32Array(count);
  const regionLegR = new Float32Array(count);
  const armCenterL = new Float32Array(count * 3);
  const armCenterR = new Float32Array(count * 3);
  const legCenter = new Float32Array(count * 3);
  const thighW = new Float32Array(count);
  const calfW = new Float32Array(count);
  const bones = mesh.skeleton?.bones ?? [];
  const boneCache = bones.map((bone) => {
    const p = new THREE.Vector3();
    bone.getWorldPosition(p);
    avatar.scene.worldToLocal(p);
    return { p, name: bone.name };
  });

  if (skinIndex && skinWeight) {
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 4; k++) {
        const boneIndex = skinIndex.getComponent(i, k);
        const weight = skinWeight.getComponent(i, k);
        if (!Number.isFinite(weight) || weight <= 0) continue;
        const entry = boneCache[boneIndex];
        if (!entry) continue;
        const name = entry.name;
        const isArmL = /L (UpperArm|Forearm|Hand|Finger)/.test(name);
        const isArmR = /R (UpperArm|Forearm|Hand|Finger)/.test(name);
        const isLegL = /L (Thigh|Calf|Foot|Toe)/.test(name);
        const isLegR = /R (Thigh|Calf|Foot|Toe)/.test(name);
        if (/Pelvis|Spine|Neck|Clavicle/.test(name)) regionTorso[i] += weight;
        if (isArmL) {
          regionArmL[i] += weight;
          armCenterL[i * 3] += entry.p.x * weight;
          armCenterL[i * 3 + 1] += entry.p.y * weight;
          armCenterL[i * 3 + 2] += entry.p.z * weight;
        }
        if (isArmR) {
          regionArmR[i] += weight;
          armCenterR[i * 3] += entry.p.x * weight;
          armCenterR[i * 3 + 1] += entry.p.y * weight;
          armCenterR[i * 3 + 2] += entry.p.z * weight;
        }
        if (isLegL) {
          regionLegL[i] += weight;
          legCenter[i * 3] += entry.p.x * weight;
          legCenter[i * 3 + 1] += entry.p.y * weight;
          legCenter[i * 3 + 2] += entry.p.z * weight;
        }
        if (isLegR) {
          regionLegR[i] += weight;
          legCenter[i * 3] += entry.p.x * weight;
          legCenter[i * 3 + 1] += entry.p.y * weight;
          legCenter[i * 3 + 2] += entry.p.z * weight;
        }
        if (isLegL || isLegR) {
          if (/Thigh/.test(name)) thighW[i] += weight;
          if (/Calf/.test(name)) calfW[i] += weight;
        }
      }
    }
  }

  // Per-vertex chest Gaussian weights and precomputed anatomical height weights.
  const chestWL = new Float32Array(count);
  const chestWR = new Float32Array(count);
  const shoulderYW = new Float32Array(count);
  const waistYW = new Float32Array(count);
  const hipYW = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = rest[i * 3]!;
    const y = rest[i * 3 + 1]!;
    const z = rest[i * 3 + 2]!;
    const ix = (x - chestX) / chestSigX;
    const iy = (y - chestY) / chestSigY;
    const iz = (z - chestZ) / chestSigZ;
    const wl = Math.exp(-(ix * ix + iy * iy + iz * iz));
    const jx = (x + chestX) / chestSigX;
    const wr = Math.exp(-(jx * jx + iy * iy + iz * iz));
    chestWL[i] = wl < 0.035 ? 0 : wl;
    chestWR[i] = wr < 0.035 ? 0 : wr;
    shoulderYW[i] = gauss(y, shoulderY, 0.105);
    waistYW[i] = gauss(y, waistY, 0.11);
    hipYW[i] = gauss(y, hipY, 0.12);
  }

  const outputArray = new Float32Array(count * 3);
  const outputAttribute = new THREE.BufferAttribute(outputArray, 3);
  outputAttribute.setUsage(THREE.DynamicDrawUsage);

  const compute = (params: AvatarBodyParams, target: Float32Array = outputArray): void => {
    const heightFactor = 1 + (params.height - 0.5) * 0.14;
    const buildDelta = (params.build - 0.5) * 0.3;
    const shoulderDelta = (params.shoulders - 0.5) * 0.34;
    const waistDelta = (params.waist - 0.5) * 0.46;
    const hipsDelta = (params.hips - 0.5) * 0.46;
    const armsDelta = (params.arms - 0.5) * 0.42;
    const legsFactor = 1 + (params.legs - 0.5) * 0.22;
    const thighDelta = (params.thigh - 0.5) * 0.42;
    const calfDelta = (params.calf - 0.5) * 0.42;
    const chestWidthDelta = (params.chestWidth - 0.5) * 0.42;
    const chestVolumeDelta = (params.chestVolume - 0.5) * 0.34;
    const chestProjDelta = (params.chestProjection - 0.5) * 0.13;

    for (let i = 0; i < count; i++) {
      const rx = rest[i * 3]!;
      const ry = rest[i * 3 + 1]!;
      const rz = rest[i * 3 + 2]!;
      let dx = 0;
      let dy = 0;
      let dz = 0;

      // Global height scale (all meshes, keeping head/neck seams aligned).
      dy += ry * (heightFactor - 1);

      if (mode === "body") {
        const torso = regionTorso[i]!;
        const armL = regionArmL[i]!;
        const armR = regionArmR[i]!;
        const legL = regionLegL[i]!;
        const legR = regionLegR[i]!;
        const legAll = legL + legR;

        // Leg length below the pelvis, fading smoothly through the hip band.
        if (ry < hipY + 0.06) {
          const legFade = 1 - smoothstep(hipY - 0.1, hipY + 0.06, ry);
          dy += (ry - hipY) * (legsFactor - 1) * legFade;
        }

        // Torso overall build, shoulders, waist, hips.
        const torsoScale = buildDelta + shoulderDelta * shoulderYW[i]! + waistDelta * waistYW[i]! + hipsDelta * hipYW[i]!;
        if (torso > 0.001) {
          const t = torso * torsoScale;
          dx += rx * t;
          dz += rz * t;
          // Shoulders also carry the upper arms outward for a continuous silhouette.
          dx += rx * torso * shoulderDelta * shoulderYW[i]! * 0.55;
        }
        // Hips broaden the top of the legs with a smooth fade.
        if (legAll > 0.001) {
          const hipBand = hipYW[i]! * hipsDelta * 0.72;
          dx += rx * legAll * hipBand;
          dz += rz * legAll * hipBand;
        }

        // Chest volume / width / projection via smooth bilateral Gaussians.
        const wl = chestWL[i]!;
        const wr = chestWR[i]!;
        if (wl > 0 || wr > 0) {
          const side = wl > 0 ? 1 : -1;
          const wTotal = wl + wr;
          const centerX = side * chestX;
          const sideWeight = side > 0 ? wl : wr;
          const radial = chestWidthDelta + chestVolumeDelta;
          dx += (rx - centerX) * sideWeight * radial + (rx - side * chestX) * (side > 0 ? wr : wl) * radial * 0.3;
          dz += (rz - chestZ) * wTotal * chestVolumeDelta * 0.72;
          const front = smoothstep(chestZ - 0.02, chestZ + 0.07, rz);
          dz += wTotal * chestProjDelta * front;
          // Slight vertical fullness keeps the chest ellipse continuous.
          dy += (ry - chestY) * wTotal * chestVolumeDelta * 0.28;
        }

        // Arms: radial thickness around their skin-weighted rest bone centre.
        if (armL > 0.001) {
          const weight = armL / Math.max(0.0001, armL + regionTorso[i]! + legAll);
          const factor = (buildDelta * 0.55 + armsDelta) * weight;
          const cx = armCenterL[i * 3]! / armL;
          const cz = armCenterL[i * 3 + 2]! / armL;
          dx += (rx - cx) * factor;
          dz += (rz - cz) * factor;
        }
        if (armR > 0.001) {
          const weight = armR / Math.max(0.0001, armR + regionTorso[i]! + legAll);
          const factor = (buildDelta * 0.55 + armsDelta) * weight;
          const cx = armCenterR[i * 3]! / armR;
          const cz = armCenterR[i * 3 + 2]! / armR;
          dx += (rx - cx) * factor;
          dz += (rz - cz) * factor;
        }

        // Legs: thigh and calf girth around the skin-weighted leg centre.
        if (legAll > 0.001) {
          const centeredX = legCenter[i * 3]! / legAll;
          const centeredZ = legCenter[i * 3 + 2]! / legAll;
          const thighShare = thighW[i]! / legAll;
          const calfShare = calfW[i]! / legAll;
          const factor = (buildDelta * 0.55 + thighDelta) * thighShare + (buildDelta * 0.55 + calfDelta) * calfShare;
          dx += (rx - centeredX) * factor;
          dz += (rz - centeredZ) * factor;
        }

        if (ry > neckY + 0.02) {
          // Nothing above the neck is altered by torso sliders; global height
          // already applies to the head mesh identically.
          dx = 0;
          dz = 0;
          dy = ry * (heightFactor - 1);
        }
      }

      // Convert model-space displacement through this vertex's inverse skinning transform.
      const m = i * 9;
      const rdx = inv[m]! * dx + inv[m + 1]! * dy + inv[m + 2]! * dz;
      const rdy = inv[m + 3]! * dx + inv[m + 4]! * dy + inv[m + 5]! * dz;
      const rdz = inv[m + 6]! * dx + inv[m + 7]! * dy + inv[m + 8]! * dz;
      target[i * 3] = baseRaw[i * 3]! + rdx;
      target[i * 3 + 1] = baseRaw[i * 3 + 1]! + rdy;
      target[i * 3 + 2] = baseRaw[i * 3 + 2]! + rdz;
    }
    if (target === outputArray) outputAttribute.needsUpdate = true;
  };

  const restore = () => {
    geometry.setAttribute("position", attr as THREE.BufferAttribute);
    attr.needsUpdate = true;
  };

  return {
    mesh,
    geometry,
    originalAttribute: attr,
    outputAttribute,
    outputArray,
    baseRaw,
    rest,
    inv,
    mode,
    compute,
    restore,
  };
}

export function bodyMeshForAvatar(avatar: RocketboxAvatar): THREE.SkinnedMesh | null {
  return findMesh(avatar, /body/i);
}

export function headMeshForAvatar(avatar: RocketboxAvatar): THREE.SkinnedMesh | null {
  return findMesh(avatar, /head/i);
}
