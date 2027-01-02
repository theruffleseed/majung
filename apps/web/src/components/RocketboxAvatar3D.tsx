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
import { avatarModel } from "@maju-ng/avatar-system";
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
import { outfitStyleForCondition } from "@/lib/outfits";
import {
  OUTFIT_BASE_TONES,
  applyOutfit,
  disposeOutfitSurface,
  loadSkinTextureSet,
  prepareOutfitSurface,
  type OutfitSurface,
  type SkinKind,
  type SkinTextureSet,
} from "@/lib/rocketboxOutfit";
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
function prepareChestDeform(avatar: RocketboxAvatar): ChestDeform | null {
  const mesh = bodyMeshOf(avatar);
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

  const base = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    base[i * 3] = attr.getX(i);
    base[i * 3 + 1] = attr.getY(i);
    base[i * 3 + 2] = attr.getZ(i);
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

interface BaseBody {
  kind: SkinKind;
  avatar: RocketboxAvatar;
  animator: AvatarAnimator;
  surface: OutfitSurface;
  headMaterial: THREE.MeshStandardMaterial | null;
  deform: ChestDeform | null;
}

/** Self-hosted realistic Rocketbox human avatar (MIT, Microsoft Rocketbox via rocketbox-threejs). */
export function RocketboxAvatar3D({
  avatar,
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
  const [loaded, setLoaded] = useState<RocketboxAvatar | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [base, setBase] = useState<BaseBody | null>(null);
  const avatarRef = useRef<RocketboxAvatar | null>(null);
  const animatorRef = useRef<AvatarAnimator | null>(null);
  const clipsRef = useRef<ClipSet | null>(null);
  const baseRef = useRef<BaseBody | null>(null);
  const bodyTextureSnapshotRef = useRef<BodyTextureSnapshot | null>(null);
  const appliedClipRef = useRef<string | null>(null);
  const baseClipRef = useRef<string | null>(null);
  const clipRef = useRef<AvatarClipId>(clip);
  const reducedRef = useRef(reducedMotion);
  const rigRef = useRef<SwayRig | null>(null);
  const faceRef = useRef<FaceExpression | null>(null);
  const baseFaceRef = useRef<FaceExpression | null>(null);
  const mainGestureRef = useRef<GestureRig>(createGestureRig());
  const baseGestureRef = useRef<GestureRig>(createGestureRig());
  const gestureCueRef = useRef<string | null>(null);
  const gestureElapsedRef = useRef(0);
  const gestureEulerRef = useRef(new THREE.Euler());
  const gestureDeltaRef = useRef(new THREE.Quaternion());
  const motionDisabled = reducedMotion || !animationsEnabled;
  const effectiveClip = performance?.clip ?? clip;

  const modelOption = avatarModel(modelId);
  const volumeMl = clampVolume(modelOption.swayVolumeMl ?? 400);
  const condition = physics?.condition ?? "none";
  const softness = physics?.softness ?? 1.35;
  const damping = physics?.damping ?? 0.75;
  const physicsOn = Boolean(physics?.enabled) && !reducedMotion;
  const skinKind: SkinKind = modelId.startsWith("Male") ? "male" : "female";
  const baseBodyId = skinKind === "male" ? "Outfit_Male" : "Outfit_Female";
  const outfitSkinHex = OUTFIT_BASE_TONES[skinKind];
  const outfitSkinHexRef = useRef(outfitSkinHex);
  outfitSkinHexRef.current = outfitSkinHex;
  const lod = detail === "low" ? "low" : "high";
  const loadKey = `${modelId}:${lod}`;

  const activeBase =
    physicsOn && base && baseRef.current === base && base.kind === skinKind ? base : null;

  const drives = useMemo(() => {
    const out = {} as Record<AvatarClipId, number[][]>;
    for (const id of ALL_CLIPS) out[id] = clipSwayDrive(id, seed);
    return out;
  }, [seed]);

  // Load the avatar and its shared animation set once per model/lod.
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setLoaded(null);
    setLoadedKey(null);
    (async () => {
      try {
        const skeleton = modelId.startsWith("Male") ? "male" : "female";
        const avatarPromise = (async () => {
          try {
            return await loadAvatar({ id: modelId, lod, baseUrl: ASSET_BASE }, { signal: controller.signal });
          } catch (firstError) {
            if (cancelled || (firstError as Error)?.name === "AbortError" || lod === "low") throw firstError;
            console.warn(`[avatar] ${lod} LOD failed for ${modelId}; falling back to mid:`, firstError);
            return await loadAvatar({ id: modelId, lod: "mid", baseUrl: ASSET_BASE }, { signal: controller.signal });
          }
        })();
        const clipsPromise = loadClipSet(clipSetUrl(skeleton, CLIP_BASE), { signal: controller.signal });
        const [avatarResult, clipsResult] = await Promise.allSettled([avatarPromise, clipsPromise]);
        if (avatarResult.status !== "fulfilled" || clipsResult.status !== "fulfilled") {
          if (avatarResult.status === "fulfilled") avatarResult.value.dispose();
          throw avatarResult.status === "rejected" ? avatarResult.reason : clipsResult.status === "rejected" ? clipsResult.reason : new Error("Aborted");
        }
        const next = avatarResult.value;
        const clips = clipsResult.value;
        if (cancelled) {
          next.dispose();
          return;
        }
        for (const mesh of next.skinnedMeshes) {
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          mesh.frustumCulled = false;
        }
        avatarRef.current = next;
        clipsRef.current = clips;
        const animator = new AvatarAnimator(next, { fade: 0.35 });
        animatorRef.current = animator;
        appliedClipRef.current = null;
        baseClipRef.current = null;
        setLoaded(next);
        setLoadedKey(loadKey);
      } catch (error) {
        if (!cancelled && (error as Error)?.name !== "AbortError") {
          console.warn(`[avatar] could not load ${modelId}:`, error);
          onError?.("The 3D avatar could not load.");
        }
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
      animatorRef.current?.dispose();
      animatorRef.current = null;
      clipsRef.current = null;
      avatarRef.current?.dispose();
      avatarRef.current = null;
      bodyTextureSnapshotRef.current = null;
    };
  }, [modelId, lod, loadKey]);

  useEffect(() => {
    if (loaded && loadedKey === loadKey) onReady?.();
  }, [loaded, loadedKey, loadKey, onReady]);

  // Face-expression layers are owned per Avatar handle and disposed with it.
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
    if (!activeBase) {
      baseFaceRef.current = null;
      return;
    }
    const face = new FaceExpression(activeBase.avatar);
    baseFaceRef.current = face;
    return () => {
      baseFaceRef.current = null;
      face.dispose();
    };
  }, [activeBase]);

  useEffect(() => {
    const expression = performance?.expression ?? "neutral";
    const table = motionDisabled ? AVATAR_EXPRESSIONS.neutral : AVATAR_EXPRESSIONS[expression] ?? AVATAR_EXPRESSIONS.neutral;
    try {
      faceRef.current?.set(table, { fade: motionDisabled ? 0 : 0.25, weight: 1 });
      baseFaceRef.current?.set(table, { fade: motionDisabled ? 0 : 0.25, weight: 1 });
      if (motionDisabled) {
        loaded?.setMorph("AK_09_EyeBlinkLeft", 0);
        loaded?.setMorph("AK_10_EyeBlinkRight", 0);
        activeBase?.avatar.setMorph("AK_09_EyeBlinkLeft", 0);
        activeBase?.avatar.setMorph("AK_10_EyeBlinkRight", 0);
      }
    } catch {
      // An expression can never break the avatar or gameplay.
    }
  }, [loaded, activeBase, performance?.instanceId, performance?.expression, motionDisabled]);

  // Load the complete skinned sports model (body + its own head) and clean
  // high-resolution skin maps when the local 18+ outfit/physics layer is on.
  // Keeping the model's matched head and body avoids any neck seam or
  // mismatched skin-tone patches between separate head/body assets.
  useEffect(() => {
    if (!physicsOn || typeof window === "undefined") {
      setBase(null);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    setBase(null);
    (async () => {
      const results = await Promise.allSettled([
        loadAvatar({ id: baseBodyId, lod: "high", baseUrl: ASSET_BASE }, { signal: controller.signal }),
        loadSkinTextureSet(skinKind, controller.signal),
      ]);
      const avatarResult = results[0];
      const mapsResult = results[1];
      if (cancelled) {
        if (avatarResult?.status === "fulfilled") avatarResult.value.dispose();
        if (mapsResult?.status === "fulfilled") mapsResult.value.dispose();
        return;
      }
      if (avatarResult?.status !== "fulfilled" || mapsResult?.status !== "fulfilled") {
        if (avatarResult?.status === "fulfilled") avatarResult.value.dispose();
        if (mapsResult?.status === "fulfilled") mapsResult.value.dispose();
        const reason =
          avatarResult?.status === "rejected"
            ? avatarResult.reason
            : mapsResult?.status === "rejected"
              ? mapsResult.reason
              : new Error("Could not load outfit base");
        if ((reason as Error)?.name !== "AbortError") {
          console.warn(`[avatar] could not load outfit base ${baseBodyId}:`, reason);
        }
        return;
      }
      const baseAvatar = avatarResult.value;
      const skinMaps: SkinTextureSet = mapsResult.value;
      let surface: OutfitSurface | null = null;
      try {
        const body = bodyMeshOf(baseAvatar);
        if (!body) throw new Error("Outfit base has no body mesh");
        for (const mesh of baseAvatar.skinnedMeshes) {
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          mesh.frustumCulled = false;
          mesh.visible = true;
        }
        surface = prepareOutfitSurface(baseAvatar, skinMaps, outfitSkinHexRef.current, skinKind === "male");
        if (!surface) throw new Error("Outfit base has no usable body surface");
        const head = baseAvatar.skinnedMeshes.find((mesh) => {
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          return materials.some((material) => /head/i.test(material?.name ?? ""));
        });
        let headMaterial: THREE.MeshStandardMaterial | null = null;
        if (head) {
          headMaterial = new THREE.MeshStandardMaterial({
            name: "outfit_head",
            map: skinMaps.headColorTexture,
            normalMap: skinMaps.headNormalTexture,
            normalScale: new THREE.Vector2(1.15, 1.15),
            roughnessMap: skinMaps.headRoughnessTexture,
            roughness: 1,
            metalness: 0,
            envMapIntensity: 0.85,
          });
          head.material = headMaterial;
          head.visible = true;
        }
        const deform = prepareChestDeform(baseAvatar);
        const animator = new AvatarAnimator(baseAvatar, { fade: 0.35 });
        baseAvatar.scene.visible = false;
        appliedClipRef.current = null;
        baseClipRef.current = null;
        const next: BaseBody = { kind: skinKind, avatar: baseAvatar, animator, surface, headMaterial, deform };
        baseRef.current = next;
        setBase(next);
      } catch (error) {
        if (surface) disposeOutfitSurface(surface);
        else skinMaps.dispose();
        baseAvatar.dispose();
        if (!cancelled && (error as Error)?.name !== "AbortError") {
          console.warn(`[avatar] could not prepare outfit base ${baseBodyId}:`, error);
        }
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
      const current = baseRef.current;
      if (current) {
        baseRef.current = null;
        current.animator.dispose();
        if (current.deform) restoreDeform(current.deform);
        disposeOutfitSurface(current.surface);
        current.headMaterial?.dispose();
        current.avatar.dispose();
      }
    };
  }, [physicsOn, skinKind, baseBodyId]);

  // Switch the shared Rocketbox animation clip when gameplay/reaction state changes.
  useEffect(() => {
    clipRef.current = seated ? "idle" : effectiveClip;
    reducedRef.current = reducedMotion;
    const mainAnimator = animatorRef.current;
    const clips = clipsRef.current;
    const mainAvatar = avatarRef.current;
    if (!loaded || !mainAnimator || !clips || !mainAvatar) return;

    const applyClip = (animator: AvatarAnimator, current: RocketboxAvatar, clipId: AvatarClipId) => {
      const name = seated ? SEATED_CLIP : CLIPS[clipId] ?? CLIPS.idle;
      const target = clips.clipFor(name, current);
      if (!target) return;
      const idle = clips.clipFor(seated ? SEATED_CLIP : CLIPS.idle, current);
      if (motionDisabled) {
        animator.resume();
        if (idle) animator.play(idle, { fade: 0, loop: true, restart: true });
        animator.update(0);
        animator.pause();
        return;
      }
      animator.resume();
      if (!seated && ONE_SHOT.has(clipId) && idle && target !== idle) {
        animator.play(target, { fade: 0.25, loop: false, then: idle, restart: true });
      } else {
        animator.play(target, { fade: 0.35, loop: true, restart: true });
      }
    };

    const key = seated
      ? `seated:${motionDisabled ? "still" : "move"}`
      : `${effectiveClip}:${motionDisabled ? "still" : "move"}:${performance?.instanceId ?? "base"}`;
    const needMain = appliedClipRef.current !== key;
    const needBase = Boolean(activeBase && baseClipRef.current !== key);
    if (!needMain && !needBase) return;
    if (needMain) {
      appliedClipRef.current = key;
      applyClip(mainAnimator, mainAvatar, effectiveClip);
    }
    if (needBase && activeBase) {
      baseClipRef.current = key;
      applyClip(activeBase.animator, activeBase.avatar, effectiveClip);
    }
  }, [clip, effectiveClip, performance?.instanceId, loaded, motionDisabled, activeBase, seated]);

  // Apply the local clothing preset to the photographic skin body.
  useEffect(() => {
    if (!activeBase) return;
    applyOutfit(activeBase.surface, outfitStyleForCondition(condition), OUTFIT_BASE_TONES[activeBase.kind]);
  }, [activeBase, condition]);

  // Reveal the complete outfit model only after its material is ready, hide
  // the selected preset completely, and free its unused high-res textures so
  // mobile WebGL memory stays manageable.
  useEffect(() => {
    if (!loaded) return;
    const snapshot = bodyTextureSnapshotRef.current;
    if (snapshot && snapshot.avatar !== loaded) bodyTextureSnapshotRef.current = null;
    if (!activeBase) {
      loaded.scene.visible = true;
      const current = bodyTextureSnapshotRef.current;
      if (current) {
        restoreMainBodyTextures(current);
        bodyTextureSnapshotRef.current = null;
      }
      return;
    }
    loaded.scene.visible = false;
    if (!bodyTextureSnapshotRef.current) {
      bodyTextureSnapshotRef.current = disposeMainAvatarTextures(loaded);
    }
    activeBase.avatar.scene.visible = true;
    return () => {
      loaded.scene.visible = true;
      activeBase.avatar.scene.visible = false;
    };
  }, [loaded, activeBase]);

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
    };
  }, [physicsOn, volumeMl, condition, softness, damping]);

  useFrame((state, delta) => {
    const dt = clamp(delta, 1 / 240, 0.05);
    const animator = animatorRef.current;
    const currentBase = baseRef.current;
    const loadedAvatar = avatarRef.current;
    // Restore the animated base pose before the mixer writes this frame.
    restoreGestureRig(mainGestureRef.current);
    restoreGestureRig(baseGestureRef.current);
    if (animator && !motionDisabled) animator.update(dt);
    if (currentBase && !motionDisabled) currentBase.animator.update(dt);

    faceRef.current?.update(dt);
    baseFaceRef.current?.update(dt);

    if (loadedAvatar && !motionDisabled) {
      // Subtle periodic blink layered on top of expressions.
      const cycle = (state.clock.elapsedTime + seed * 1.7 + 1.3) % 4.4;
      const blink = cycle < 0.14 ? Math.sin((cycle / 0.14) * Math.PI) : 0;
      try {
        loadedAvatar.setMorph("AK_09_EyeBlinkLeft", blink);
        loadedAvatar.setMorph("AK_10_EyeBlinkRight", blink);
        if (currentBase) {
          currentBase.avatar.setMorph("AK_09_EyeBlinkLeft", blink);
          currentBase.avatar.setMorph("AK_10_EyeBlinkRight", blink);
        }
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
      if (currentBase) {
        applyGestureRig(
          baseGestureRef.current,
          currentBase.avatar,
          activePerformance.gesture,
          progress,
          elapsed,
          seed + 0.7,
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
    const deform = currentBase?.deform ?? null;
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
      {activeBase ? <primitive object={activeBase.avatar.scene} dispose={null} /> : null}
    </>
  );
}
