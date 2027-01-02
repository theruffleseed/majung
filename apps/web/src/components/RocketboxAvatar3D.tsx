"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  AvatarAnimator,
  clipSetUrl,
  FaceExpression,
  loadAvatar,
  loadClipSet,
  type Avatar as RocketboxAvatar,
  type ClipSet,
} from "rocketbox-threejs";
import { VOLUMES_ML, type SwayModel } from "@maju-ng/avatar-physics";
import {
  normalizeAvatarConfig,
  presetVolumeForBody,
  resolveBodyParams,
} from "@maju-ng/avatar-system";
import type { AvatarClipId } from "@maju-ng/avatar-system";
import { clipSwayDrive, DRIVE_FPS, pointOffset, type SwayPointPositions } from "@/lib/swayDrive";
import {
  AVATAR_EXPRESSIONS,
  createGestureSampleBuffer,
  GESTURE_BONE_NAMES,
  sampleAvatarGestureInto,
  type AvatarGestureId,
  type AvatarGestureSample,
} from "@/lib/avatarAnimations";
import {
  buildOriginalLookTextures,
  captureOriginalGarmentSurface,
  loadOriginalMaskSet,
  type GeneratedOriginalLook,
  type OriginalGarmentSurface,
  type OriginalLookSources,
  type OriginalMaskSet,
  type OriginalModelKind,
} from "@/lib/characterOriginalLook";
import {
  createCharacterMeshDeform,
  type CharacterMeshDeform,
} from "@/lib/characterBody";
import { CharacterAccessories3D } from "./CharacterAccessories3D";
import type { Avatar3DProps } from "./Avatar3DTypes";

const ASSET_BASE = "/avatars/rocketbox";
const CLIP_BASE = "/avatars/rocketbox/animations";
const SEATED_CLIP = "sit_table_idle";
const SEATED_STATIC_BONES = new Set([
  "Bip01 Pelvis",
  "Bip01 L Thigh",
  "Bip01 R Thigh",
  "Bip01 L Calf",
  "Bip01 R Calf",
]);
const CLIPS: Record<AvatarClipId, string> = {
  idle: "idle_breathe",
  thinking: "listen",
  draw: "idle_look_around",
  discard: "talk",
  win: "wave",
  lose: "listen",
  react: "wave",
};
const ONE_SHOT: ReadonlySet<AvatarClipId> = new Set(["win", "react"]);
const ALL_CLIPS: AvatarClipId[] = ["idle", "thinking", "draw", "discard", "win", "lose", "react"];
const SWAY_GAIN = 2.7;
const SWAY_MAX = 0.085;

interface SwayRig {
  left: SwayModel;
  right: SwayModel;
  clipTime: number;
  lastClip: AvatarClipId;
}

interface ChestDeform {
  mesh: THREE.SkinnedMesh;
  geometry: THREE.BufferGeometry;
  originalAttribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  attribute: THREE.BufferAttribute;
  base: Float32Array;
  indices: Int32Array;
  weightsL: Float32Array;
  weightsR: Float32Array;
  /** Inverse 3x3 per vertex, row-major, mapping model-space displacement to geometry-local delta. */
  invMatrices: Float32Array;
}

function clampVolume(ml: number): number {
  let best = VOLUMES_ML[0] as number;
  for (const v of VOLUMES_ML) {
    if (Math.abs(v - ml) < Math.abs(best - ml)) best = v;
  }
  return best;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function invert3(m: number[]): [number, number, number, number, number, number, number, number, number] {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-9) {
    return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  }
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

function restoreDeform(deform: ChestDeform): void {
  if (!deform) return;
  deform.geometry.setAttribute("position", deform.originalAttribute);
  deform.originalAttribute.needsUpdate = true;
}


function bodyMeshOf(avatar: RocketboxAvatar): THREE.SkinnedMesh | null {
  return (
    avatar.skinnedMeshes.find((candidate) => {
      const materials = Array.isArray(candidate.material) ? candidate.material : [candidate.material];
      return materials.some((material) => /body/i.test(material?.name ?? ""));
    }) ?? null
  );
}

type MaterialMapKey =
  | "map"
  | "normalMap"
  | "roughnessMap"
  | "metalnessMap"
  | "aoMap"
  | "emissiveMap"
  | "alphaMap";

interface BodyTextureSnapshot {
  avatar: RocketboxAvatar;
  entries: Array<{
    material: THREE.MeshStandardMaterial;
    maps: Array<[MaterialMapKey, THREE.Texture | null]>;
  }>;
}

const BODY_MAP_KEYS: MaterialMapKey[] = [
  "map",
  "normalMap",
  "roughnessMap",
  "metalnessMap",
  "aoMap",
  "emissiveMap",
  "alphaMap",
];

/** Frees the hidden main avatar's textures while the complete outfit model is shown. */
function disposeMainAvatarTextures(avatar: RocketboxAvatar): BodyTextureSnapshot | null {
  const materialSet = new Set<THREE.MeshStandardMaterial>();
  for (const mesh of avatar.skinnedMeshes) {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if ((material as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        materialSet.add(material as THREE.MeshStandardMaterial);
      }
    }
  }
  const materials = Array.from(materialSet);
  if (materials.length === 0) return null;
  const entries: BodyTextureSnapshot["entries"] = [];
  for (const material of materials) {
    const maps: Array<[MaterialMapKey, THREE.Texture | null]> = [];
    for (const key of BODY_MAP_KEYS) {
      const texture = (material[key] as THREE.Texture | null | undefined) ?? null;
      if (texture) {
        maps.push([key, texture]);
        texture.dispose();
        material[key] = null;
      }
    }
    material.needsUpdate = true;
    entries.push({ material, maps });
  }
  return { avatar, entries };
}

/** Re-uploads the main body textures when the player turns the local outfit layer off. */
function restoreMainBodyTextures(snapshot: BodyTextureSnapshot): void {
  for (const { material, maps } of snapshot.entries) {
    for (const [key, texture] of maps) {
      if (!texture) continue;
      material[key] = texture;
      texture.needsUpdate = true;
    }
    material.needsUpdate = true;
  }
}

/**
 * Finds the clothed body mesh and builds a smooth chest-region deformation that
 * follows the NatuPy soft-body model. The weights are computed once from the
 * rest-pose surface; each frame the model's offset is
 * mapped through the skinning transform so it moves with the animated skeleton.
 */
function meshWithMaterial(avatar: RocketboxAvatar, pattern: RegExp): THREE.SkinnedMesh | null {
  return (
    avatar.skinnedMeshes.find((candidate) => {
      const materials = Array.isArray(candidate.material) ? candidate.material : [candidate.material];
      return materials.some((material) => pattern.test(material?.name ?? ""));
    }) ?? null
  );
}

function materialMapImage(mesh: THREE.SkinnedMesh | null): { material: THREE.MeshStandardMaterial; map: THREE.Texture | null; image: CanvasImageSource } | null {
  if (!mesh) return null;
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const material = materials.find((entry) => (entry as THREE.MeshStandardMaterial).isMeshStandardMaterial) as THREE.MeshStandardMaterial | undefined;
  if (!material) return null;
  const map = material.map ?? null;
  const image = map?.image as CanvasImageSource | undefined;
  if (!image) return null;
  return { material, map, image };
}

function prepareChestDeform(
  avatar: RocketboxAvatar,
  meshOverride?: THREE.SkinnedMesh | null,
  baseOverride?: Float32Array,
): ChestDeform | null {
  const mesh = meshOverride ?? bodyMeshOf(avatar);
  if (!mesh) return null;

  const geometry = mesh.geometry as THREE.BufferGeometry;
  const attr = geometry.getAttribute("position") as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
  if (!attr || attr.count < 50) return null;

  avatar.scene.updateMatrixWorld(true);
  mesh.skeleton?.update();
  const count = attr.count;

  // Rest-pose positions in model space (metres, facing +Z, y up).
  const rest = new Float32Array(count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    mesh.getVertexPosition(i, v);
    rest[i * 3] = v.x;
    rest[i * 3 + 1] = v.y;
    rest[i * 3 + 2] = v.z;
  }

  const bone = (name: string): THREE.Vector3 | null => {
    const found = avatar.getBone(name);
    if (!found) return null;
    const p = new THREE.Vector3();
    found.getWorldPosition(p);
    avatar.scene.worldToLocal(p);
    return p;
  };
  const spine1 = bone("Bip01 Spine1");
  const spine2 = bone("Bip01 Spine2");
  const upperL = bone("Bip01 L UpperArm");
  const upperR = bone("Bip01 R UpperArm");
  const chestMidY = spine2 && spine1 ? (spine1.y + spine2.y) / 2 : 1.25;
  const armSpan = upperL ? Math.abs(upperL.x) : 0.19;
  const chestX = Math.max(0.052, armSpan * 0.43);

  // Front of the torso around the chest gives a model-specific depth anchor.
  let frontZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = rest[i * 3];
    const y = rest[i * 3 + 1];
    const z = rest[i * 3 + 2];
    if (Math.abs(x) < armSpan * 0.9 && y > chestMidY - 0.16 && y < chestMidY + 0.15 && z > frontZ) {
      frontZ = z;
    }
  }
  if (!Number.isFinite(frontZ)) frontZ = 0.1;
  const chestY = chestMidY + 0.02;
  const chestZ = frontZ - 0.05;
  const sigX = Math.max(0.072, chestX * 1.05);
  const sigY = 0.095;
  const sigZ = 0.085;
  const yMin = Math.max(spine1 ? spine1.y - 0.02 : chestMidY - 0.16, chestY - 0.22);
  const yMax = chestY + 0.2;
  const xLimit = Math.max(0.15, armSpan * 1.05);
  const zMin = chestZ - 0.13;

  const indices: number[] = [];
  const wl: number[] = [];
  const wr: number[] = [];
  const inv: number[] = [];

  for (let i = 0; i < count; i++) {
    const x = rest[i * 3];
    const y = rest[i * 3 + 1];
    const z = rest[i * 3 + 2];
    if (Math.abs(x) > xLimit || y < yMin || y > yMax || z < zMin) continue;
    const dxL = (x - chestX) / sigX;
    const dy = (y - chestY) / sigY;
    const dz = (z - chestZ) / sigZ;
    const weightL = Math.exp(-(dxL * dxL + dy * dy + dz * dz));
    const dxR = (x + chestX) / sigX;
    const weightR = Math.exp(-(dxR * dxR + dy * dy + dz * dz));
    const wlClamped = weightL < 0.035 ? 0 : weightL;
    const wrClamped = weightR < 0.035 ? 0 : weightR;
    if (wlClamped === 0 && wrClamped === 0) continue;

    // Linear part of this vertex's skinning transform: raw geometry -> model space.
    const raw = new THREE.Vector3(attr.getX(i), attr.getY(i), attr.getZ(i));
    const restPoint = new THREE.Vector3(x, y, z);
    const columns: number[][] = [];
    for (let axis = 0; axis < 3; axis++) {
      const probe = raw.clone();
      probe.setComponent(axis, probe.getComponent(axis) + 1);
      mesh.applyBoneTransform(i, probe);
      columns.push([probe.x - restPoint.x, probe.y - restPoint.y, probe.z - restPoint.z]);
    }
    const forward = [
      columns[0][0], columns[1][0], columns[2][0],
      columns[0][1], columns[1][1], columns[2][1],
      columns[0][2], columns[1][2], columns[2][2],
    ];
    indices.push(i);
    wl.push(wlClamped);
    wr.push(wrClamped);
    inv.push(...invert3(forward));
  }

  if (indices.length === 0) return null;

  let base: Float32Array;
  if (baseOverride && baseOverride.length === count * 3) {
    base = baseOverride;
  } else {
    base = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      base[i * 3] = attr.getX(i);
      base[i * 3 + 1] = attr.getY(i);
      base[i * 3 + 2] = attr.getZ(i);
    }
  }
  const working = base.slice();
  const attribute = new THREE.BufferAttribute(working, 3);
  attribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", attribute);
  mesh.frustumCulled = false;

  return {
    mesh,
    geometry,
    originalAttribute: attr as THREE.BufferAttribute,
    attribute,
    base,
    indices: Int32Array.from(indices),
    weightsL: Float32Array.from(wl),
    weightsR: Float32Array.from(wr),
    invMatrices: Float32Array.from(inv),
  };
}

export interface RocketboxAvatar3DProps extends Avatar3DProps {
  modelId: string;
}

interface GestureRig {
  bases: Map<THREE.Bone, THREE.Quaternion>;
  modified: THREE.Bone[];
  bones: Array<THREE.Bone | null>;
  avatar: RocketboxAvatar | null;
  sample: AvatarGestureSample;
}

function createGestureRig(): GestureRig {
  return {
    bases: new Map(),
    modified: [],
    bones: [],
    avatar: null,
    sample: createGestureSampleBuffer(),
  };
}

function restoreGestureRig(rig: GestureRig): void {
  for (const bone of rig.modified) {
    const base = rig.bases.get(bone);
    if (base) bone.quaternion.copy(base);
  }
  rig.modified.length = 0;
}

function applyGestureRig(
  rig: GestureRig,
  avatar: RocketboxAvatar,
  gesture: AvatarGestureId,
  progress: number,
  timeSec: number,
  seed: number,
  energy: number,
  euler: THREE.Euler,
  delta: THREE.Quaternion,
  seated = false,
): void {
  if (rig.avatar !== avatar || rig.bones.length !== GESTURE_BONE_NAMES.length) {
    rig.avatar = avatar;
    rig.bones = GESTURE_BONE_NAMES.map((name) => avatar.getBone(name) ?? null);
  }
  const sample = sampleAvatarGestureInto(rig.sample, gesture, progress, timeSec, seed);
  for (let index = 0; index < rig.bones.length; index++) {
    const bone = rig.bones[index];
    if (!bone) continue;
    const boneName = GESTURE_BONE_NAMES[index]!;
    if (seated && SEATED_STATIC_BONES.has(boneName)) continue;
    const rotation = sample.bones[boneName]!;
    if (rotation[0] === 0 && rotation[1] === 0 && rotation[2] === 0) continue;
    let base = rig.bases.get(bone);
    if (!base) {
      base = new THREE.Quaternion();
      rig.bases.set(bone, base);
    }
    if (!rig.modified.includes(bone)) rig.modified.push(bone);
    base.copy(bone.quaternion);
    euler.set(rotation[0] * energy, rotation[1] * energy, rotation[2] * energy, "XYZ");
    delta.setFromEuler(euler);
    bone.quaternion.copy(base).multiply(delta);
  }
}

/** Self-hosted realistic Rocketbox human character with Phase 9 customisation. */
interface OriginalLookResources {
  kind: OriginalModelKind;
  bodyMesh: THREE.SkinnedMesh;
  headMesh: THREE.SkinnedMesh | null;
  opacityMesh: THREE.SkinnedMesh | null;
  body: { material: THREE.MeshStandardMaterial; map: THREE.Texture | null; image: CanvasImageSource };
  bodyNormalMap: THREE.Texture | null;
  bodyRoughnessMap: THREE.Texture | null;
  bodyRoughness: number;
  head: { material: THREE.MeshStandardMaterial; map: THREE.Texture | null; image: CanvasImageSource } | null;
  opacity: { material: THREE.MeshStandardMaterial; map: THREE.Texture | null; image: CanvasImageSource } | null;
  masks: OriginalMaskSet | null;
  garmentSurface: OriginalGarmentSurface | null;
  bodyDeform: CharacterMeshDeform | null;
  extraDeforms: CharacterMeshDeform[];
}

/** Self-hosted realistic Rocketbox human character (original high-quality presets). */
export function RocketboxAvatar3D({
  avatar: rawAvatar,
  modelId,
  clip = "idle",
  performance,
  seated = false,
  animationsEnabled = true,
  physics,
  reducedMotion = false,
  detail = "medium",
  seed = 0,
  onReady,
  onError,
}: RocketboxAvatar3DProps) {
  const config = useMemo(() => normalizeAvatarConfig(rawAvatar), [rawAvatar]);
  const [loaded, setLoaded] = useState<RocketboxAvatar | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const avatarRef = useRef<RocketboxAvatar | null>(null);
  const animatorRef = useRef<AvatarAnimator | null>(null);
  const clipsRef = useRef<ClipSet | null>(null);
  const lookResourcesRef = useRef<OriginalLookResources | null>(null);
  const generatedLookRef = useRef<GeneratedOriginalLook | null>(null);
  const chestDeformRef = useRef<ChestDeform | null>(null);
  const faceRef = useRef<FaceExpression | null>(null);
  const mainGestureRef = useRef<GestureRig>(createGestureRig());
  const gestureCueRef = useRef<string | null>(null);
  const gestureElapsedRef = useRef(0);
  const gestureEulerRef = useRef(new THREE.Euler());
  const gestureDeltaRef = useRef(new THREE.Quaternion());
  const appliedClipRef = useRef<string | null>(null);
  const baseClipRef = useRef<string | null>(null);
  const clipRef = useRef<AvatarClipId>(clip);
  const reducedRef = useRef(reducedMotion);
  const rigRef = useRef<SwayRig | null>(null);
  const motionDisabled = reducedMotion || !animationsEnabled;
  const effectiveClip = performance?.clip ?? clip;

  const volumeMl = clampVolume(presetVolumeForBody(config));
  const condition = physics?.condition ?? "none";
  const softness = physics?.softness ?? 1.35;
  const damping = physics?.damping ?? 0.75;
  const physicsOn = Boolean(physics?.enabled) && !reducedMotion;
  const modelKind: OriginalModelKind = modelId.startsWith("Male") ? "m014" : "f008";
  const lod = detail === "low" ? "low" : "high";
  const loadKey = `${modelId}:${lod}`;
  const paintSize = detail === "low" ? 512 : 1024;

  const drives = useMemo(() => {
    const out = {} as Record<AvatarClipId, number[][]>;
    for (const id of ALL_CLIPS) out[id] = clipSwayDrive(id, seed);
    return out;
  }, [seed]);

  // Load the original high-quality Rocketbox avatar once per model/LOD; all
  // customisation recolours its photographic maps and deforms its own meshes.
  useEffect(() => {
    let cancelled = false;
    let cleanupResources: (() => void) | null = null;
    const controller = new AbortController();
    setLoaded(null);
    setLoadedKey(null);
    avatarRef.current = null;
    animatorRef.current = null;
    clipsRef.current = null;
    lookResourcesRef.current = null;
    chestDeformRef.current = null;
    generatedLookRef.current = null;

    (async () => {
      let next: RocketboxAvatar | null = null;
      let nextClips: ClipSet | null = null;
      let nextAnimator: AvatarAnimator | null = null;
      let masks: OriginalMaskSet | null = null;
      try {
        const skeleton = modelId.startsWith("Male") ? "male" : "female";
        const avatarPromise = (async () => {
          try {
            return await loadAvatar({ id: modelId, lod, baseUrl: ASSET_BASE }, { signal: controller.signal });
          } catch (firstError) {
            if (cancelled || (firstError as Error)?.name === "AbortError" || lod === "low") throw firstError;
            return await loadAvatar({ id: modelId, lod: "mid", baseUrl: ASSET_BASE }, { signal: controller.signal });
          }
        })();
        const clipsPromise = loadClipSet(clipSetUrl(skeleton, CLIP_BASE), { signal: controller.signal });
        const masksPromise = loadOriginalMaskSet(modelKind);
        const results = await Promise.allSettled([avatarPromise, clipsPromise, masksPromise]);
        if (results[0]!.status === "fulfilled") next = results[0]!.value;
        if (results[1]!.status === "fulfilled") nextClips = results[1]!.value;
        if (results[2]!.status === "fulfilled") masks = results[2]!.value;
        if (results[0]!.status !== "fulfilled" || results[1]!.status !== "fulfilled" || !next || !nextClips) {
          next?.dispose();
          const reason =
            results[0]!.status === "rejected"
              ? results[0]!.reason
              : results[1]!.status === "rejected"
                ? results[1]!.reason
                : new Error("Character assets unavailable");
          throw reason;
        }
        if (cancelled) {
          next.dispose();
          return;
        }
        for (const mesh of next.skinnedMeshes) {
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          mesh.frustumCulled = false;
          mesh.visible = true;
        }
        next.scene.updateMatrixWorld(true);
        const bodyMesh = bodyMeshOf(next);
        if (!bodyMesh) throw new Error("Avatar has no body mesh");
        const headMesh = meshWithMaterial(next, /head/i);
        const opacityMesh = meshWithMaterial(next, /opacity/i);
        const bodyMap = materialMapImage(bodyMesh);
        const headMap = materialMapImage(headMesh);
        const opacityMap = materialMapImage(opacityMesh);
        const garmentSurface = captureOriginalGarmentSurface(next, bodyMesh);
        if (!bodyMap) throw new Error("Avatar body map unavailable");
        const bodyDeform = createCharacterMeshDeform(next, bodyMesh, "body");
        const headDeform = headMesh ? createCharacterMeshDeform(next, headMesh, "head") : null;
        const opacityDeform = opacityMesh ? createCharacterMeshDeform(next, opacityMesh, "head") : null;
        const extraDeforms = [headDeform, opacityDeform].filter((entry): entry is CharacterMeshDeform => Boolean(entry));
        const initialParams = resolveBodyParams(config);
        if (bodyDeform) {
          bodyDeform.compute(initialParams);
          bodyMesh.geometry.setAttribute("position", bodyDeform.outputAttribute);
        }
        for (const deform of extraDeforms) {
          deform.compute(initialParams);
          deform.geometry.setAttribute("position", deform.outputAttribute);
        }
        nextAnimator = new AvatarAnimator(next, { fade: 0.35 });
        if (cancelled) {
          headDeform?.restore();
          opacityDeform?.restore();
          bodyDeform?.restore();
          nextAnimator.dispose();
          next.dispose();
          return;
        }
        bodyMap.material.userData.__origNormalMap = bodyMap.material.normalMap ?? null;
        bodyMap.material.userData.__origRoughnessMap = bodyMap.material.roughnessMap ?? null;
        const resources: OriginalLookResources = {
          kind: modelKind,
          bodyMesh,
          headMesh,
          opacityMesh,
          body: bodyMap,
          bodyNormalMap: bodyMap.material.normalMap ?? null,
          bodyRoughnessMap: bodyMap.material.roughnessMap ?? null,
          bodyRoughness: bodyMap.material.roughness,
          head: headMap,
          opacity: opacityMap,
          masks,
          garmentSurface,
          bodyDeform,
          extraDeforms,
        };
        const loadedAvatar = next;
        const loadedAnimator = nextAnimator;
        cleanupResources = () => {
          if (generatedLookRef.current) {
            generatedLookRef.current.dispose();
            generatedLookRef.current = null;
          }
          const deform = chestDeformRef.current;
          if (deform) restoreDeform(deform);
          chestDeformRef.current = null;
          // Restore the original maps before the avatar disposes its resources.
          if (bodyMap.material.map !== bodyMap.map) bodyMap.material.map = bodyMap.map;
          bodyMap.material.normalMap = bodyMap.material.userData.__origNormalMap ?? bodyMap.material.normalMap;
          bodyMap.material.roughnessMap = bodyMap.material.userData.__origRoughnessMap ?? bodyMap.material.roughnessMap;
          if (headMap && headMap.material.map !== headMap.map) headMap.material.map = headMap.map;
          if (opacityMap && opacityMap.material.map !== opacityMap.map) opacityMap.material.map = opacityMap.map;
          bodyMap.material.needsUpdate = true;
          if (headMap) headMap.material.needsUpdate = true;
          if (opacityMap) opacityMap.material.needsUpdate = true;
          for (const entry of extraDeforms) entry.restore();
          bodyDeform?.restore();
          loadedAnimator.dispose();
          loadedAvatar.dispose();
          if (lookResourcesRef.current === resources) lookResourcesRef.current = null;
          if (avatarRef.current === loadedAvatar) avatarRef.current = null;
          if (animatorRef.current === loadedAnimator) animatorRef.current = null;
          if (clipsRef.current === nextClips) clipsRef.current = null;
          faceRef.current = null;
        };
        lookResourcesRef.current = resources;
        avatarRef.current = loadedAvatar;
        animatorRef.current = loadedAnimator;
        clipsRef.current = nextClips;
        appliedClipRef.current = null;
        baseClipRef.current = null;
        setLoaded(loadedAvatar);
        setLoadedKey(loadKey);
      } catch (error) {
        next?.dispose();
        if (!cancelled && (error as Error)?.name !== "AbortError") {
          console.warn(`[avatar] could not load character ${modelId}:`, error);
          onError?.("The 3D avatar could not load.");
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
      cleanupResources?.();
      cleanupResources = null;
    };
  }, [modelId, loadKey, modelKind, lod]);

  useEffect(() => {
    if (loaded && loadedKey === loadKey) onReady?.();
  }, [loaded, loadedKey, loadKey, onReady]);

  useEffect(() => {
    if (!loaded) {
      faceRef.current = null;
      return;
    }
    const face = new FaceExpression(loaded);
    faceRef.current = face;
    return () => {
      faceRef.current = null;
      face.dispose();
    };
  }, [loaded]);

  useEffect(() => {
    const expression = performance?.expression ?? "neutral";
    const table = motionDisabled ? AVATAR_EXPRESSIONS.neutral : AVATAR_EXPRESSIONS[expression] ?? AVATAR_EXPRESSIONS.neutral;
    try {
      faceRef.current?.set(table, { fade: motionDisabled ? 0 : 0.25, weight: 1 });
      if (motionDisabled) {
        loaded?.setMorph("AK_09_EyeBlinkLeft", 0);
        loaded?.setMorph("AK_10_EyeBlinkRight", 0);
      }
    } catch {
      // An expression can never break the avatar or gameplay.
    }
  }, [loaded, performance?.instanceId, performance?.expression, motionDisabled]);

  // Body proportion presets deform the original continuous body mesh; baked
  // clothing remains attached and head/hair only receive global height scaling.
  const bodyKey = useMemo(() => JSON.stringify(resolveBodyParams(config)), [config]);
  useEffect(() => {
    const resources = lookResourcesRef.current;
    if (!resources?.bodyDeform) return;
    const params = resolveBodyParams(config);
    const chest = chestDeformRef.current;
    if (chest) {
      resources.bodyDeform.compute(params, chest.base);
      chest.attribute.needsUpdate = true;
    } else {
      resources.bodyDeform.compute(params);
      resources.bodyMesh.geometry.setAttribute("position", resources.bodyDeform.outputAttribute);
      resources.bodyDeform.outputAttribute.needsUpdate = true;
    }
    for (const deform of resources.extraDeforms) {
      deform.compute(params);
      deform.geometry.setAttribute("position", deform.outputAttribute);
      deform.outputAttribute.needsUpdate = true;
    }
  }, [loaded, bodyKey, config]);

  // Recolour the original photographic maps for skin, hair, eyes, lips and the
  // baked/modular outfit colours without replacing the natural geometry.
  const lookKey = useMemo(() => {
    const normalized = normalizeAvatarConfig(config);
    return JSON.stringify({
      appearance: normalized.appearance,
      hair: normalized.hair,
      topColor: normalized.outfit?.topColor,
      bottomColor: normalized.outfit?.bottomColor,
      accentColor: normalized.outfit?.accentColor,
      secondaryColor: normalized.outfit?.secondaryColor,
      paintSize,
    });
  }, [config, paintSize]);
  useEffect(() => {
    if (!loaded) return;
    const resources = lookResourcesRef.current;
    if (!resources) return;
    const sources: OriginalLookSources = {
      bodyImage: resources.body.image,
      headImage: resources.head?.image ?? resources.body.image,
      opacityImage: resources.opacity?.image ?? resources.head?.image ?? resources.body.image,
    };
    const generated = buildOriginalLookTextures(
      resources.kind,
      sources,
      config,
      resources.masks,
      resources.garmentSurface,
      paintSize,
    );
    if (!generated) return;
    generatedLookRef.current?.dispose();
    generatedLookRef.current = generated;
    resources.body.material.map = generated.body;
    const underwearLook = normalizeAvatarConfig(config).outfit?.category === "underwear";
    resources.body.material.normalMap = underwearLook ? null : resources.bodyNormalMap;
    resources.body.material.roughnessMap = underwearLook ? null : resources.bodyRoughnessMap;
    resources.body.material.roughness = underwearLook ? 0.72 : resources.bodyRoughness;
    resources.body.material.needsUpdate = true;
    if (resources.head) {
      resources.head.material.map = generated.head;
      resources.head.material.needsUpdate = true;
    }
    if (resources.opacity) {
      resources.opacity.material.map = generated.opacity;
      resources.opacity.material.needsUpdate = true;
    }
    return () => {
      if (generatedLookRef.current === generated) {
        generatedLookRef.current = null;
        generated.dispose();
      }
    };
  }, [loaded, lookKey, config, paintSize]);

  useEffect(() => {
    if (!loaded || !physicsOn) {
      const previous = chestDeformRef.current;
      if (previous) {
        restoreDeform(previous);
        chestDeformRef.current = null;
        const resources = lookResourcesRef.current;
        if (resources?.bodyDeform) {
          resources.bodyMesh.geometry.setAttribute("position", resources.bodyDeform.outputAttribute);
          resources.bodyDeform.outputAttribute.needsUpdate = true;
        }
      }
      return;
    }
    const resources = lookResourcesRef.current;
    if (!resources?.bodyDeform) return;
    resources.bodyMesh.geometry.setAttribute("position", resources.bodyDeform.outputAttribute);
    resources.bodyDeform.compute(resolveBodyParams(config));
    resources.bodyDeform.outputAttribute.needsUpdate = true;
    const deform = prepareChestDeform(loaded, resources.bodyMesh, resources.bodyDeform.outputArray);
    chestDeformRef.current = deform;
    return () => {
      if (deform) {
        restoreDeform(deform);
        if (chestDeformRef.current === deform) chestDeformRef.current = null;
      }
      const current = lookResourcesRef.current;
      if (current?.bodyDeform) {
        current.bodyMesh.geometry.setAttribute("position", current.bodyDeform.outputAttribute);
        current.bodyDeform.outputAttribute.needsUpdate = true;
      }
    };
  }, [loaded, physicsOn]);

  // Switch the shared Rocketbox animation clip when gameplay/reaction state changes.
  useEffect(() => {
    clipRef.current = seated ? "idle" : effectiveClip;
    reducedRef.current = reducedMotion;
    const mainAnimator = animatorRef.current;
    const clips = clipsRef.current;
    const mainAvatar = avatarRef.current;
    if (!loaded || !mainAnimator || !clips || !mainAvatar) return;
    const name = seated ? SEATED_CLIP : CLIPS[effectiveClip] ?? CLIPS.idle;
    const target = clips.clipFor(name, mainAvatar);
    if (!target) return;
    const idle = clips.clipFor(seated ? SEATED_CLIP : CLIPS.idle, mainAvatar);
    const key = seated
      ? `seated:${motionDisabled ? "still" : "move"}`
      : `${effectiveClip}:${motionDisabled ? "still" : "move"}:${performance?.instanceId ?? "base"}`;
    if (appliedClipRef.current === key) return;
    appliedClipRef.current = key;
    mainAnimator.resume();
    if (motionDisabled) {
      if (idle) mainAnimator.play(idle, { fade: 0, loop: true, restart: true });
      mainAnimator.update(0);
      mainAnimator.pause();
      return;
    }
    if (!seated && ONE_SHOT.has(effectiveClip) && idle && target !== idle) {
      mainAnimator.play(target, { fade: 0.25, loop: false, then: idle, restart: true });
    } else {
      mainAnimator.play(target, { fade: 0.35, loop: true, restart: true });
    }
  }, [clip, effectiveClip, performance?.instanceId, loaded, motionDisabled, seated]);

  useEffect(() => {
    rigRef.current = null;
    if (!physicsOn || typeof window === "undefined") return;
    let cancelled = false;
    (async () => {
      try {
        const [fetchLoader, modelModule] = await Promise.all([
          import("@maju-ng/avatar-physics/fetch"),
          import("@maju-ng/avatar-physics"),
        ]);
        const { model, coefficients } = await fetchLoader.createSwayModelFromUrl("/physics", volumeMl, condition, {
          adult: true,
          side: "L",
          softness,
          damping,
        });
        if (cancelled) return;
        const right = new modelModule.SwayModel(
          volumeMl,
          condition,
          { adult: true, side: "R", softness, damping },
          coefficients,
        );
        rigRef.current = { left: model, right, clipTime: 0, lastClip: clipRef.current };
      } catch {
        rigRef.current = null;
      }
    })();
    return () => {
      cancelled = true;
      rigRef.current = null;
    };
  }, [physicsOn, volumeMl, condition, softness, damping]);

  useFrame((state, delta) => {
    const dt = clamp(delta, 1 / 240, 0.05);
    const animator = animatorRef.current;
    const loadedAvatar = avatarRef.current;
    restoreGestureRig(mainGestureRef.current);
    if (animator && !motionDisabled) animator.update(dt);
    faceRef.current?.update(dt);

    if (loadedAvatar && !motionDisabled) {
      const cycle = (state.clock.elapsedTime + seed * 1.7 + 1.3) % 4.4;
      const blink = cycle < 0.14 ? Math.sin((cycle / 0.14) * Math.PI) : 0;
      try {
        loadedAvatar.setMorph("AK_09_EyeBlinkLeft", blink);
        loadedAvatar.setMorph("AK_10_EyeBlinkRight", blink);
      } catch {
        // ignore
      }
    }

    const activePerformance = !motionDisabled ? performance : undefined;
    if (activePerformance && activePerformance.gesture !== "none") {
      if (gestureCueRef.current !== activePerformance.instanceId) {
        gestureCueRef.current = activePerformance.instanceId;
        gestureElapsedRef.current = 0;
      }
      gestureElapsedRef.current += dt;
      const elapsed = gestureElapsedRef.current;
      const durationSec = Math.max(0.4, activePerformance.durationMs / 1000);
      const progress = Math.min(1, elapsed / durationSec);
      if (loadedAvatar) {
        applyGestureRig(
          mainGestureRef.current,
          loadedAvatar,
          activePerformance.gesture,
          progress,
          elapsed,
          seed,
          activePerformance.energy,
          gestureEulerRef.current,
          gestureDeltaRef.current,
          seated,
        );
      }
    } else {
      gestureCueRef.current = null;
      gestureElapsedRef.current = 0;
    }

    const rig = rigRef.current;
    const deform = chestDeformRef.current;
    if (!rig || !deform || !physicsOn) return;

    const swayClip = seated ? "idle" : performance?.clip ?? clip;
    if (rig.lastClip !== swayClip) {
      rig.lastClip = swayClip;
      rig.clipTime = 0;
    }
    rig.clipTime += dt;
    const drive = drives[swayClip] ?? drives.idle;
    const frame = drive[Math.floor(rig.clipTime * DRIVE_FPS) % drive.length];

    try {
      const dispL = rig.left.step(dt, frame, 0);
      const dispR = rig.right.step(dt, frame, 0);
      const offL = pointOffset(rig.left.positions(dispL) as unknown as SwayPointPositions, rig.left.rest as unknown as SwayPointPositions, "N3");
      const offR = pointOffset(rig.right.positions(dispR) as unknown as SwayPointPositions, rig.right.rest as unknown as SwayPointPositions, "N3");
      const dL: [number, number, number] = [offL[0] * SWAY_GAIN, offL[1] * SWAY_GAIN, offL[2] * SWAY_GAIN];
      const dR: [number, number, number] = [offR[0] * SWAY_GAIN, offR[1] * SWAY_GAIN, offR[2] * SWAY_GAIN];

      const working = deform.attribute.array as Float32Array;
      const { base: basePositions, indices, weightsL, weightsR, invMatrices } = deform;
      for (let k = 0; k < indices.length; k++) {
        const index = indices[k];
        const i3 = index * 3;
        const wl = weightsL[k];
        const wr = weightsR[k];
        let dx = wl * dL[0] + wr * dR[0];
        let dy = wl * dL[1] + wr * dR[1];
        let dz = wl * dL[2] + wr * dR[2];
        const magnitude = Math.hypot(dx, dy, dz);
        if (magnitude > SWAY_MAX) {
          const scale = SWAY_MAX / magnitude;
          dx *= scale;
          dy *= scale;
          dz *= scale;
        }
        const m = k * 9;
        working[i3] = basePositions[i3] + invMatrices[m] * dx + invMatrices[m + 1] * dy + invMatrices[m + 2] * dz;
        working[i3 + 1] = basePositions[i3 + 1] + invMatrices[m + 3] * dx + invMatrices[m + 4] * dy + invMatrices[m + 5] * dz;
        working[i3 + 2] = basePositions[i3 + 2] + invMatrices[m + 6] * dx + invMatrices[m + 7] * dy + invMatrices[m + 8] * dz;
      }
      deform.attribute.needsUpdate = true;
    } catch {
      // Ignore a rejected frame; the next frame retries.
    }
  });

  if (!loaded || loadedKey !== loadKey) return null;
  return (
    <>
      <primitive object={loaded.scene} dispose={null} />
      <CharacterAccessories3D avatar={loaded} accessories={config.accessories ?? []} />
    </>
  );
}
