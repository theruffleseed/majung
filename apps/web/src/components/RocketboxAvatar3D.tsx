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
  ACCENT_COLORS,
  BOTTOM_COLORS,
  EYE_COLORS,
  HAIR_COLORS,
  HAIR_HIGHLIGHTS,
  LIP_COLORS,
  SECONDARY_COLORS,
  TOP_COLORS,
  avatarModel,
  colorHex,
  effectiveSkinRgb,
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
  hexToRgb,
  rgbToHex,
  type CharacterGarmentLook,
} from "@/lib/outfits";
import {
  OUTFIT_BASE_TONES,
  applyCharacterLook,
  disposeOutfitSurface,
  loadSkinTextureSet,
  paintCharacterHeadTexture,
  prepareOutfitSurface,
  type CharacterHeadLook,
  type OutfitSurface,
  type SkinKind,
  type SkinTextureSet,
} from "@/lib/rocketboxOutfit";
import {
  createCharacterMeshDeform,
  headMeshForAvatar,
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
  const surfaceRef = useRef<OutfitSurface | null>(null);
  const skinMapsRef = useRef<SkinTextureSet | null>(null);
  const headMaterialRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const headMapRef = useRef<THREE.CanvasTexture | null>(null);
  const neckFillerRef = useRef<{ mesh: THREE.Mesh; material: THREE.MeshStandardMaterial; bone: THREE.Object3D } | null>(null);
  const bodyDeformRef = useRef<CharacterMeshDeform | null>(null);
  const headDeformRef = useRef<CharacterMeshDeform | null>(null);
  const chestDeformRef = useRef<ChestDeform | null>(null);
  const appliedClipRef = useRef<string | null>(null);
  const baseClipRef = useRef<string | null>(null);
  const clipRef = useRef<AvatarClipId>(clip);
  const reducedRef = useRef(reducedMotion);
  const rigRef = useRef<SwayRig | null>(null);
  const faceRef = useRef<FaceExpression | null>(null);
  const mainGestureRef = useRef<GestureRig>(createGestureRig());
  const gestureCueRef = useRef<string | null>(null);
  const gestureElapsedRef = useRef(0);
  const gestureEulerRef = useRef(new THREE.Euler());
  const gestureDeltaRef = useRef(new THREE.Quaternion());
  const motionDisabled = reducedMotion || !animationsEnabled;
  const effectiveClip = performance?.clip ?? clip;

  const modelOption = avatarModel(modelId);
  const volumeMl = clampVolume(presetVolumeForBody(config));
  const condition = physics?.condition ?? "none";
  const softness = physics?.softness ?? 1.35;
  const damping = physics?.damping ?? 0.75;
  const physicsOn = Boolean(physics?.enabled) && !reducedMotion;
  const skinKind: SkinKind = modelId.startsWith("Male") ? "male" : "female";
  const baseBodyId = skinKind === "male" ? "Outfit_Male" : "Outfit_Female";
  const lod = detail === "low" ? "low" : "high";
  const loadKey = `${baseBodyId}:character`;
  const paintSize = detail === "low" ? 512 : 1024;

  const drives = useMemo(() => {
    const out = {} as Record<AvatarClipId, number[][]>;
    for (const id of ALL_CLIPS) out[id] = clipSwayDrive(id, seed);
    return out;
  }, [seed]);

  // Load the clean skinned Rocketbox character base once per model; appearance,
  // outfit and body sliders update the loaded character without reloading it.
  useEffect(() => {
    let cancelled = false;
    let cleanupResources: (() => void) | null = null;
    const controller = new AbortController();
    setLoaded(null);
    setLoadedKey(null);
    avatarRef.current = null;
    animatorRef.current = null;
    clipsRef.current = null;
    surfaceRef.current = null;
    skinMapsRef.current = null;
    headMaterialRef.current = null;
    bodyDeformRef.current = null;
    headDeformRef.current = null;
    chestDeformRef.current = null;
    headMapRef.current?.dispose();
    headMapRef.current = null;

    (async () => {
      let next: RocketboxAvatar | null = null;
      let nextClips: ClipSet | null = null;
      let nextMaps: SkinTextureSet | null = null;
      let nextSurface: OutfitSurface | null = null;
      let headMaterial: THREE.MeshStandardMaterial | null = null;
      let originalHeadMaterial: THREE.Material | THREE.Material[] | null = null;
      let headMesh: THREE.SkinnedMesh | null = null;
      let nextAnimator: AvatarAnimator | null = null;
      let bodyDeform: CharacterMeshDeform | null = null;
      let headDeform: CharacterMeshDeform | null = null;
      try {
        const skeleton = skinKind === "male" ? "male" : "female";
        const avatarPromise = loadAvatar({ id: baseBodyId, lod: "high", baseUrl: ASSET_BASE }, { signal: controller.signal });
        const clipsPromise = loadClipSet(clipSetUrl(skeleton, CLIP_BASE), { signal: controller.signal });
        const mapsPromise = loadSkinTextureSet(skinKind, controller.signal);
        const results = await Promise.allSettled([avatarPromise, clipsPromise, mapsPromise]);
        if (results[0]!.status === "fulfilled") next = results[0]!.value;
        if (results[1]!.status === "fulfilled") nextClips = results[1]!.value;
        if (results[2]!.status === "fulfilled") nextMaps = results[2]!.value;
        if (results[0]!.status !== "fulfilled" || results[1]!.status !== "fulfilled" || results[2]!.status !== "fulfilled") {
          next?.dispose();
          nextMaps?.dispose();
          const reason =
            results[0]!.status === "rejected"
              ? results[0]!.reason
              : results[1]!.status === "rejected"
                ? results[1]!.reason
                : results[2]!.status === "rejected"
                  ? results[2]!.reason
                  : new Error("Character assets unavailable");
          throw reason;
        }
        if (!next || !nextClips || !nextMaps) throw new Error("Character assets unavailable");
        if (cancelled) {
          next.dispose();
          nextMaps.dispose();
          return;
        }
        for (const mesh of next.skinnedMeshes) {
          mesh.castShadow = false;
          mesh.receiveShadow = false;
          mesh.frustumCulled = false;
          mesh.visible = true;
        }
        next.scene.updateMatrixWorld(true);
        nextSurface = prepareOutfitSurface(next, nextMaps, OUTFIT_BASE_TONES[skinKind], skinKind === "male");
        if (!nextSurface) throw new Error("Character base has no usable body surface");
        headMesh = headMeshForAvatar(next);
        if (headMesh) {
          originalHeadMaterial = headMesh.material;
          headMaterial = new THREE.MeshStandardMaterial({
            name: "character_head",
            normalMap: nextMaps.headNormalTexture,
            normalScale: new THREE.Vector2(1.15, 1.15),
            roughnessMap: nextMaps.headRoughnessTexture,
            roughness: 1,
            metalness: 0,
            envMapIntensity: 0.85,
          });
          headMesh.material = headMaterial;
        }
        // Small skin-coloured neck/upper-chest filler behind the head and body
        // shells closes tiny gaps between the separate Rocketbox head and body
        // meshes without altering the rig or visible silhouette.
        let neckFiller: { mesh: THREE.Mesh; material: THREE.MeshStandardMaterial; bone: THREE.Object3D } | null = null;
        if (headMesh) {
          const neckBone = next.getBone("Bip01 Neck");
          if (neckBone) {
            const headBoxMinY = 1.36;
            const headCenterZ = skinKind === "male" ? 0.035 : -0.06;
            const fillerGeo = new THREE.SphereGeometry(1, 24, 16);
            const fillerUv = fillerGeo.getAttribute("uv") as THREE.BufferAttribute | undefined;
            if (fillerUv) {
              for (let i = 0; i < fillerUv.count; i++) fillerUv.setXY(i, 0.1, 0.5);
              fillerUv.needsUpdate = true;
            }
            const fillerMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.84, metalness: 0 });
            const fillerMesh = new THREE.Mesh(fillerGeo, fillerMat);
            fillerMesh.name = "character_neck_filler";
            fillerMesh.scale.set(
              skinKind === "male" ? 0.13 : 0.14,
              0.11,
              0.07,
            );
            const modelCenter = new THREE.Vector3(0, headBoxMinY + 0.045, headCenterZ - 0.04);
            next.scene.updateMatrixWorld(true);
            const worldPos = next.scene.localToWorld(modelCenter.clone());
            fillerMesh.position.copy(neckBone.worldToLocal(worldPos.clone()));
            const boneQ = new THREE.Quaternion();
            neckBone.getWorldQuaternion(boneQ);
            const sceneQ = new THREE.Quaternion();
            next.scene.getWorldQuaternion(sceneQ);
            fillerMesh.quaternion.copy(boneQ).invert().multiply(sceneQ);
            neckBone.add(fillerMesh);
            neckFiller = { mesh: fillerMesh, material: fillerMat, bone: neckBone };
            neckFillerRef.current = neckFiller;
          }
        }
        bodyDeform = createCharacterMeshDeform(next, nextSurface.mesh, "body");
        headDeform = headMesh ? createCharacterMeshDeform(next, headMesh, "head") : null;
        const initialParams = resolveBodyParams(config);
        if (bodyDeform) {
          bodyDeform.compute(initialParams);
          nextSurface.mesh.geometry.setAttribute("position", bodyDeform.outputAttribute);
        }
        if (headDeform && headMesh) {
          headDeform.compute(initialParams);
          headMesh.geometry.setAttribute("position", headDeform.outputAttribute);
        }
        nextAnimator = new AvatarAnimator(next, { fade: 0.35 });
        if (cancelled) {
          if (neckFiller) {
            neckFiller.bone.remove(neckFiller.mesh);
            neckFiller.mesh.geometry.dispose();
            neckFiller.material.dispose();
            if (neckFillerRef.current === neckFiller) neckFillerRef.current = null;
          }
          headDeform?.restore();
          bodyDeform?.restore();
          disposeOutfitSurface(nextSurface);
          headMaterial?.dispose();
          nextAnimator.dispose();
          next.dispose();
          nextMaps.dispose();
          return;
        }
        const loadedAvatar = next;
        const loadedSurface = nextSurface;
        const loadedMaps = nextMaps;
        const loadedHeadMaterial = headMaterial;
        const loadedHeadMesh = headMesh;
        const loadedOriginalHeadMaterial = originalHeadMaterial;
        const loadedAnimator = nextAnimator;
        cleanupResources = () => {
          if (neckFiller) {
            neckFiller.bone.remove(neckFiller.mesh);
            neckFiller.mesh.geometry.dispose();
            neckFiller.material.dispose();
            if (neckFillerRef.current === neckFiller) neckFillerRef.current = null;
          }
          const deform = chestDeformRef.current;
          if (deform) restoreDeform(deform);
          chestDeformRef.current = null;
          if (headMapRef.current) {
            headMapRef.current.dispose();
            headMapRef.current = null;
          }
          if (headMaterialRef.current === loadedHeadMaterial) headMaterialRef.current = null;
          if (surfaceRef.current === loadedSurface) surfaceRef.current = null;
          if (skinMapsRef.current === loadedMaps) skinMapsRef.current = null;
          if (bodyDeformRef.current === bodyDeform) bodyDeformRef.current = null;
          if (headDeformRef.current === headDeform) headDeformRef.current = null;
          if (avatarRef.current === loadedAvatar) avatarRef.current = null;
          if (animatorRef.current === loadedAnimator) animatorRef.current = null;
          if (clipsRef.current === nextClips) clipsRef.current = null;
          faceRef.current = null;
          headDeform?.restore();
          bodyDeform?.restore();
          loadedAnimator.dispose();
          disposeOutfitSurface(loadedSurface);
          if (loadedHeadMesh && loadedOriginalHeadMaterial) loadedHeadMesh.material = loadedOriginalHeadMaterial;
          loadedHeadMaterial?.dispose();
          loadedMaps.dispose();
          loadedAvatar.dispose();
        };
        avatarRef.current = loadedAvatar;
        animatorRef.current = loadedAnimator;
        clipsRef.current = nextClips;
        surfaceRef.current = loadedSurface;
        skinMapsRef.current = loadedMaps;
        headMaterialRef.current = loadedHeadMaterial;
        bodyDeformRef.current = bodyDeform;
        headDeformRef.current = headDeform;
        appliedClipRef.current = null;
        baseClipRef.current = null;
        setLoaded(loadedAvatar);
        setLoadedKey(loadKey);
      } catch (error) {
        next?.dispose();
        nextMaps?.dispose();
        if (!cancelled && (error as Error)?.name !== "AbortError") {
          console.warn(`[avatar] could not load character ${baseBodyId}:`, error);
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
  }, [baseBodyId, skinKind, loadKey]);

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

  // Body proportion sliders deform the continuous body/head meshes in place.
  const bodyKey = useMemo(() => JSON.stringify(resolveBodyParams(config)), [config]);
  useEffect(() => {
    const bodyDeform = bodyDeformRef.current;
    const headDeform = headDeformRef.current;
    if (!bodyDeform) return;
    const params = resolveBodyParams(config);
    const chest = chestDeformRef.current;
    if (chest) {
      bodyDeform.compute(params, chest.base);
      chest.attribute.needsUpdate = true;
    } else {
      bodyDeform.compute(params);
      bodyDeform.geometry.setAttribute("position", bodyDeform.outputAttribute);
      bodyDeform.outputAttribute.needsUpdate = true;
    }
    if (headDeform) {
      headDeform.compute(params);
      headDeform.geometry.setAttribute("position", headDeform.outputAttribute);
      headDeform.outputAttribute.needsUpdate = true;
    }
  }, [loaded, bodyKey, config]);

  // Paint skin, modular outfit colours, hair, eyes and makeup on the loaded
  // body/head maps without reloading geometry or animations.
  const lookKey = useMemo(
    () =>
      JSON.stringify({
        appearance: config.appearance,
        hair: config.hair,
        outfit: config.outfit,
        detail: paintSize,
      }),
    [config, paintSize],
  );
  useEffect(() => {
    if (!loaded) return;
    const surface = surfaceRef.current;
    const skinMaps = skinMapsRef.current;
    const headMaterial = headMaterialRef.current;
    if (!surface || !skinMaps || !headMaterial) return;
    const appearance = config.appearance!;
    const hair = config.hair!;
    const outfit = config.outfit!;
    const skinRgb = effectiveSkinRgb(appearance.skinTone, appearance.undertone);
    const skinHex = rgbToHex(skinRgb);
    const look: CharacterGarmentLook = {
      category: outfit.category,
      top: outfit.top,
      bottom: outfit.bottom,
      topColor: hexToRgb(colorHex(TOP_COLORS, outfit.topColor)),
      bottomColor: hexToRgb(colorHex(BOTTOM_COLORS, outfit.bottomColor)),
      accentColor: hexToRgb(colorHex(ACCENT_COLORS, outfit.accentColor)),
      secondaryColor: hexToRgb(colorHex(SECONDARY_COLORS, outfit.secondaryColor)),
    };
    applyCharacterLook(surface, look, skinHex, paintSize);
    if (neckFillerRef.current) {
      const fillerMaterial = neckFillerRef.current.material;
      fillerMaterial.map = surface.material?.map ?? null;
      fillerMaterial.color.set("#ffffff");
      fillerMaterial.needsUpdate = true;
    }
    const headLook: CharacterHeadLook = {
      skin: skinRgb,
      hair: hexToRgb(colorHex(HAIR_COLORS, hair.color)),
      highlight: hair.highlights === "none" ? null : hexToRgb(colorHex(HAIR_HIGHLIGHTS, hair.highlights)),
      eye: hexToRgb(colorHex(EYE_COLORS, appearance.eyeColor)),
      lip: appearance.lipColor === "natural" ? null : hexToRgb(colorHex(LIP_COLORS, appearance.lipColor)),
    };
    const texture = paintCharacterHeadTexture(skinMaps, skinKind, headLook, paintSize);
    const previousHeadMap = headMapRef.current;
    previousHeadMap?.dispose();
    headMapRef.current = texture;
    headMaterial.map = texture;
    headMaterial.needsUpdate = true;
    return () => {
      if (headMapRef.current === texture) {
        texture?.dispose();
        headMapRef.current = null;
        if (headMaterial.map === texture) headMaterial.map = null;
      }
    };
  }, [loaded, lookKey, config, paintSize, skinKind]);

  useEffect(() => {
    if (!loaded || !physicsOn) {
      const previous = chestDeformRef.current;
      if (previous) {
        restoreDeform(previous);
        chestDeformRef.current = null;
        const bodyDeform = bodyDeformRef.current;
        if (bodyDeform) {
          bodyDeform.geometry.setAttribute("position", bodyDeform.outputAttribute);
          bodyDeform.outputAttribute.needsUpdate = true;
        }
      }
      return;
    }
    const surface = surfaceRef.current;
    const bodyDeform = bodyDeformRef.current;
    if (!surface || !bodyDeform) return;
    const params = resolveBodyParams(config);
    bodyDeform.geometry.setAttribute("position", bodyDeform.outputAttribute);
    bodyDeform.compute(params);
    bodyDeform.outputAttribute.needsUpdate = true;
    const deform = prepareChestDeform(loaded, surface.mesh, bodyDeform.outputArray);
    chestDeformRef.current = deform;
    return () => {
      if (deform) {
        restoreDeform(deform);
        if (chestDeformRef.current === deform) chestDeformRef.current = null;
      }
      if (bodyDeformRef.current === bodyDeform) {
        bodyDeform.geometry.setAttribute("position", bodyDeform.outputAttribute);
        bodyDeform.outputAttribute.needsUpdate = true;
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
