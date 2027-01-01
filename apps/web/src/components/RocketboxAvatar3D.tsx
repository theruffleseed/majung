"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  AvatarAnimator,
  clipSkeletonFor,
  clipSetUrl,
  loadAvatar,
  loadClipSet,
  type Avatar as RocketboxAvatar,
  type ClipSet,
} from "rocketbox-threejs";
import { VOLUMES_ML, type SwayModel } from "@maju-ng/avatar-physics";
import { avatarModel } from "@maju-ng/avatar-system";
import type { AvatarClipId } from "@maju-ng/avatar-system";
import { clipSwayDrive, DRIVE_FPS, pointOffset, type SwayPointPositions } from "@/lib/swayDrive";
import { outfitStyleForCondition } from "@/lib/outfits";
import {
  applyOutfit,
  disposeOutfitSurface,
  prepareOutfitSurface,
  restoreOutfit,
  type OutfitSurface,
} from "@/lib/rocketboxOutfit";
import type { Avatar3DProps } from "./ProceduralAvatar3D";

const ASSET_BASE = "/avatars/rocketbox";
const CLIP_BASE = "/avatars/rocketbox/animations";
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

function resetDeform(deform: ChestDeform): void {
  const working = deform.attribute.array as Float32Array;
  working.set(deform.base);
  deform.attribute.needsUpdate = true;
}

/**
 * Finds the clothed body mesh and builds a smooth chest-region deformation that
 * follows the same NatuPy soft-body model as the procedural avatar. The weights
 * are computed once from the rest-pose surface; each frame the model's offset is
 * mapped through the skinning transform so it moves with the animated skeleton.
 */
function prepareChestDeform(avatar: RocketboxAvatar): ChestDeform | null {
  const mesh =
    avatar.skinnedMeshes.find((candidate) => {
      const materials = Array.isArray(candidate.material) ? candidate.material : [candidate.material];
      return materials.some((material) => /(^|_)body$/i.test(material?.name ?? "") || /body/i.test(material?.name ?? ""));
    }) ?? null;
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

/** Self-hosted realistic Rocketbox human avatar (MIT, Microsoft Rocketbox via rocketbox-threejs). */
export function RocketboxAvatar3D({
  avatar,
  modelId,
  clip = "idle",
  physics,
  reducedMotion = false,
  detail = "medium",
  seed = 0,
}: RocketboxAvatar3DProps) {
  const [loaded, setLoaded] = useState<RocketboxAvatar | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const avatarRef = useRef<RocketboxAvatar | null>(null);
  const animatorRef = useRef<AvatarAnimator | null>(null);
  const clipsRef = useRef<ClipSet | null>(null);
  const appliedClipRef = useRef<string | null>(null);
  const clipRef = useRef<AvatarClipId>(clip);
  const reducedRef = useRef(reducedMotion);
  const deformRef = useRef<ChestDeform | null>(null);
  const outfitRef = useRef<OutfitSurface | null>(null);
  const rigRef = useRef<SwayRig | null>(null);

  const modelOption = avatarModel(modelId);
  const volumeMl = clampVolume(modelOption.swayVolumeMl ?? 400);
  const condition = physics?.condition ?? "none";
  const softness = physics?.softness ?? 1.35;
  const damping = physics?.damping ?? 0.75;
  const physicsOn = Boolean(physics?.enabled) && !reducedMotion;
  const outfitStyle = physicsOn ? outfitStyleForCondition(condition) : null;
  const lod = detail === "low" ? "low" : "mid";
  const loadKey = `${modelId}:${lod}`;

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
        const next = await loadAvatar({ id: modelId, lod, baseUrl: ASSET_BASE }, { signal: controller.signal });
        if (cancelled) {
          next.dispose();
          return;
        }
        const skeleton = clipSkeletonFor(next) ?? (modelId.startsWith("Male") ? "male" : "female");
        const clips = await loadClipSet(clipSetUrl(skeleton, CLIP_BASE), { signal: controller.signal });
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
        setLoaded(next);
        setLoadedKey(loadKey);
      } catch (error) {
        if (!cancelled && (error as Error)?.name !== "AbortError") {
          console.warn(`[avatar] could not load ${modelId}:`, error);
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
    };
  }, [modelId, lod, loadKey]);

  // Switch the shared Rocketbox animation clip when gameplay state changes.
  useEffect(() => {
    clipRef.current = clip;
    reducedRef.current = reducedMotion;
    const animator = animatorRef.current;
    const clips = clipsRef.current;
    const current = avatarRef.current;
    if (!loaded || !animator || !clips || !current) return;

    const applyClip = (clipId: AvatarClipId) => {
      const name = CLIPS[clipId] ?? CLIPS.idle;
      const target = clips.clipFor(name, current);
      if (!target) return;
      const idle = clips.clipFor(CLIPS.idle, current);
      if (reducedMotion) {
        animator.resume();
        if (idle) animator.play(idle, { fade: 0 });
        animator.update(0);
        animator.pause();
        return;
      }
      animator.resume();
      if (ONE_SHOT.has(clipId) && idle && target !== idle) {
        animator.play(target, { fade: 0.25, loop: false, then: idle });
      } else {
        animator.play(target, { fade: 0.35 });
      }
    };

    const key = `${clip}:${reducedMotion ? "still" : "move"}`;
    if (appliedClipRef.current === key) return;
    appliedClipRef.current = key;
    applyClip(clip);
  }, [clip, loaded, reducedMotion]);

  // Capture the bind-pose surface while it is still at rest. Both the
  // soft-body weights and the painted outfit texture depend on these rest
  // coordinates, even if the player enables physics later mid-animation.
  useEffect(() => {
    if (!loaded) return;
    const deform = prepareChestDeform(loaded);
    const outfit = prepareOutfitSurface(loaded, modelOption.skinTone ?? "#c7916f");
    deformRef.current = deform;
    outfitRef.current = outfit;
    return () => {
      if (deform) restoreDeform(deform);
      if (deformRef.current === deform) deformRef.current = null;
      if (outfit) disposeOutfitSurface(outfit);
      if (outfitRef.current === outfit) outfitRef.current = null;
    };
  }, [loaded, modelOption.skinTone]);

  // Apply the local clothing preset selected by the physics condition.
  useEffect(() => {
    const surface = outfitRef.current;
    if (!surface) return;
    if (outfitStyle) applyOutfit(surface, outfitStyle);
    else restoreOutfit(surface);
  }, [loaded, outfitStyle]);

  // When physics is turned off, restore the chest vertices to the bind shape
  // so the avatar keeps its normal silhouette while the original material is
  // already restored by restoreOutfit above.
  useEffect(() => {
    if (!physicsOn && deformRef.current) resetDeform(deformRef.current);
  }, [physicsOn]);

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

  useFrame((_state, delta) => {
    const dt = clamp(delta, 1 / 240, 0.05);
    const animator = animatorRef.current;
    if (animator && !reducedMotion) animator.update(dt);

    const rig = rigRef.current;
    const deform = deformRef.current;
    if (!rig || !deform || !physicsOn) return;

    if (rig.lastClip !== clip) {
      rig.lastClip = clip;
      rig.clipTime = 0;
    }
    rig.clipTime += dt;
    const drive = drives[clip] ?? drives.idle;
    const frame = drive[Math.floor(rig.clipTime * DRIVE_FPS) % drive.length];

    try {
      const dispL = rig.left.step(dt, frame, 0);
      const dispR = rig.right.step(dt, frame, 0);
      const offL = pointOffset(rig.left.positions(dispL) as unknown as SwayPointPositions, rig.left.rest as unknown as SwayPointPositions, "N3");
      const offR = pointOffset(rig.right.positions(dispR) as unknown as SwayPointPositions, rig.right.rest as unknown as SwayPointPositions, "N3");
      const dL: [number, number, number] = [offL[0] * SWAY_GAIN, offL[1] * SWAY_GAIN, offL[2] * SWAY_GAIN];
      const dR: [number, number, number] = [offR[0] * SWAY_GAIN, offR[1] * SWAY_GAIN, offR[2] * SWAY_GAIN];

      const working = deform.attribute.array as Float32Array;
      const { base, indices, weightsL, weightsR, invMatrices } = deform;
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
        working[i3] = base[i3] + invMatrices[m] * dx + invMatrices[m + 1] * dy + invMatrices[m + 2] * dz;
        working[i3 + 1] = base[i3 + 1] + invMatrices[m + 3] * dx + invMatrices[m + 4] * dy + invMatrices[m + 5] * dz;
        working[i3 + 2] = base[i3 + 2] + invMatrices[m + 6] * dx + invMatrices[m + 7] * dy + invMatrices[m + 8] * dz;
      }
      deform.attribute.needsUpdate = true;
    } catch {
      // Ignore a rejected frame; the next frame retries.
    }
  });

  if (!loaded || loadedKey !== loadKey) return null;
  return <primitive object={loaded.scene} dispose={null} />;
}
