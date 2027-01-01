"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { VOLUMES_ML, type SwayModel } from "@maju-ng/avatar-physics";
import { avatarPalette, bodyPreset, type AvatarClipId } from "@maju-ng/avatar-system";
import type { AvatarConfig } from "@maju-ng/shared-types";
import { clipSwayDrive, DRIVE_FPS, pointOffset, type SwayPointPositions } from "@/lib/swayDrive";
import { OUTFIT_PALETTES, outfitStyleForCondition, rgbToHex } from "@/lib/outfits";

export interface AvatarPhysicsSettings {
  enabled: boolean;
  condition: "none" | "bra" | "sports" | "bikini";
  softness: number;
  damping: number;
}

export interface Avatar3DProps {
  avatar: AvatarConfig;
  clip?: AvatarClipId;
  physics?: AvatarPhysicsSettings;
  reducedMotion?: boolean;
  /** Phase offset so three avatars do not bob in sync. */
  seed?: number;
  /** Raise arms / lean for the winner. */
  highlight?: boolean;
  /** Geometry tessellation tier. */
  detail?: "low" | "medium" | "high";
  /** Called once the first frame of the avatar is ready to show. */
  onReady?: () => void;
  /** Called when the avatar cannot be drawn at all. */
  onError?: (message: string) => void;
}

interface SwayRig {
  left: SwayModel;
  right: SwayModel;
  clipTime: number;
  lastClip: AvatarClipId;
}

const SHOE = "#2a2521";
const SOLE = "#d8cfc0";
const EYE_WHITE = "#fbf8f1";
const EYE_DARK = "#241b15";
const BROW = "#33241a";
const LIP = "#9a5346";
const SWAY_GAIN = 2.9;
const SWAY_MAX = 0.082;
const ALL_CLIPS: AvatarClipId[] = ["idle", "thinking", "draw", "discard", "win", "lose", "react"];

function clampVolume(ml: number): number {
  let best = VOLUMES_ML[0] as number;
  for (const v of VOLUMES_ML) {
    if (Math.abs(v - ml) < Math.abs(best - ml)) best = v;
  }
  return best;
}

function shade(hex: string, factor: number): string {
  const color = new THREE.Color(hex);
  color.multiplyScalar(factor);
  return `#${color.getHexString()}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function ProceduralAvatar3D({
  avatar,
  clip = "idle",
  physics,
  reducedMotion = false,
  seed = 0,
  highlight = false,
  detail = "medium",
  onReady,
}: Avatar3DProps) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const chestL = useRef<THREE.Mesh>(null);
  const chestR = useRef<THREE.Mesh>(null);
  const rig = useRef<SwayRig | null>(null);

  const palette = useMemo(() => avatarPalette(avatar), [avatar]);
  const preset = useMemo(() => bodyPreset(avatar.body), [avatar.body]);

  const sphereSeg = detail === "high" ? 36 : detail === "low" ? 14 : 24;
  const latheSeg = detail === "high" ? 48 : detail === "low" ? 20 : 34;
  const limbSeg = detail === "high" ? 18 : detail === "low" ? 8 : 12;
  const capSeg = detail === "high" ? 6 : detail === "low" ? 3 : 4;
  const roundSmooth = detail === "high" ? 4 : detail === "low" ? 2 : 3;

  // --- Proportions (metres for a ~1.7 m figure, scaled to the preset height) ---
  const heightScale = preset.height / 1.69;
  const sw = preset.shoulderWidth;
  const hip = preset.hipWidth;
  const td = preset.torsoDepth;
  const headR = 0.105 * preset.headScale;
  const shoulderHalf = sw * 0.53;
  const hipHalf = hip * 0.54;
  const depthHalf = td * 0.56;
  const ankleY = 0.075;
  const kneeY = 0.47;
  const hipY = 0.86;
  const shoulderY = 1.38;
  const torsoBaseY = 0.83;
  const torsoH = 0.57;
  const waistY = 1.08;
  const bustY = 1.225;
  const neckBaseY = shoulderY + 0.035;
  const headY = neckBaseY + 0.045 + headR * 0.95;
  const faceZ = headR * 0.89;
  const armX = shoulderHalf + 0.045;
  const legX = hip * 0.255;
  const hijab = avatar.hat === "hijab";

  const volumeMl = clampVolume(preset.swayVolumeMl);
  const chestRadius = 0.056 + (volumeMl - 400) * 0.000065;
  const chestBaseX = sw * 0.275;
  const chestBaseY = bustY;
  const chestBaseZ = td * 0.49;
  const chestBaseScale: [number, number, number] = [chestRadius * 0.98, chestRadius * 1.04, chestRadius * 0.9];

  const topShade = useMemo(() => shade(palette.top, 0.82), [palette.top]);

  const torsoGeometry = useMemo(() => {
    const profile: Array<[number, number]> = [
      [0.0, 0.92],
      [0.06, 0.98],
      [0.15, 0.96],
      [0.27, 0.84],
      [0.4, 0.81],
      [0.52, 0.89],
      [0.63, 0.97],
      [0.73, 1.0],
      [0.83, 0.97],
      [0.92, 0.87],
      [0.97, 0.66],
      [1.0, 0.42],
    ];
    const points = profile.map(([t, r]) => new THREE.Vector2(r, t * torsoH));
    const geometry = new THREE.LatheGeometry(points, latheSeg);
    geometry.computeVertexNormals();
    return geometry;
  }, [torsoH, latheSeg]);

  const physicsOn = Boolean(physics?.enabled) && !reducedMotion;
  const condition = physics?.condition ?? "none";
  const softness = physics?.softness ?? 1.35;
  const damping = physics?.damping ?? 0.75;
  const outfitStyle = physicsOn ? outfitStyleForCondition(condition) : null;

  const drives = useMemo(() => {
    const out = {} as Record<AvatarClipId, number[][]>;
    for (const id of ALL_CLIPS) out[id] = clipSwayDrive(id, seed);
    return out;
  }, [seed]);

  // Reset the chest forms to their standing shape whenever physics is off or its
  // parameters change before the model finishes loading.
  useEffect(() => {
    const left = chestL.current;
    const right = chestR.current;
    if (!left || !right) return;
    left.position.set(chestBaseX, chestBaseY, chestBaseZ);
    right.position.set(-chestBaseX, chestBaseY, chestBaseZ);
    left.scale.set(...chestBaseScale);
    right.scale.set(...chestBaseScale);
    left.rotation.set(0, 0, 0);
    right.rotation.set(0, 0, 0);
  }, [chestBaseX, chestBaseY, chestBaseZ, chestBaseScale[0], chestBaseScale[1], chestBaseScale[2], physicsOn, condition, softness, damping]);

  useEffect(() => {
    onReady?.();
  }, [onReady]);

  useEffect(() => {
    rig.current = null;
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
        rig.current = { left: model, right, clipTime: 0, lastClip: clip };
      } catch {
        rig.current = null;
      }
    })();
    return () => {
      cancelled = true;
    };
    // The model is rebuilt only when a parameter that changes its tuning changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [physicsOn, volumeMl, condition, softness, damping]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const dt = clamp(delta, 1 / 240, 0.05);
    const motion = reducedMotion ? 0 : 1;
    const idlePhase = t * Math.PI * 2 * 1.5 + seed;

    // Body bob, sway and lean match the drive profiles so the soft-body follow-through
    // feels attached to the procedural motion.
    let bob = 0;
    let lean = 0;
    let sway = 0;
    let armTargetL = -0.08;
    let armTargetR = -0.08;
    if (motion) {
      if (clip === "win" || highlight) {
        bob = 0.045 * Math.max(0, Math.sin(t * Math.PI * 2 * 2.667 + seed));
        lean = -0.05;
        sway = 0.035 * Math.sin(t * 4 + seed);
        const lift = 1.55 + 0.14 * Math.sin(t * 8);
        armTargetL = -lift;
        armTargetR = -lift;
      } else if (clip === "react") {
        bob = 0.028 * Math.max(0, Math.sin(t * Math.PI * 2 * 2.5 + seed));
        lean = -0.055;
        sway = 0.02 * Math.sin(t * 6 + seed);
        armTargetL = -0.6 - 0.25 * Math.abs(Math.sin(t * 11 + seed));
        armTargetR = -0.6 - 0.25 * Math.abs(Math.sin(t * 11 + seed + 0.4));
      } else if (clip === "lose") {
        bob = 0.012 * Math.sin(t * Math.PI * 2 + seed);
        lean = 0.14;
        sway = 0.015 * Math.sin(t * 1.3 + seed);
        armTargetL = 0.05;
        armTargetR = 0.05;
      } else if (clip === "thinking") {
        bob = 0.016 * Math.sin(t * Math.PI * 2 + seed);
        lean = 0.065;
        sway = 0.04 * Math.sin(t * Math.PI * 2 + seed * 0.7);
        armTargetL = -0.18;
        armTargetR = -0.08;
      } else if (clip === "draw") {
        bob = 0.012 * Math.sin(idlePhase);
        sway = 0.04 * Math.sin(idlePhase + 0.5);
        armTargetL = -0.55;
        armTargetR = -0.08;
      } else if (clip === "discard") {
        bob = 0.018 * Math.min(1, Math.abs(Math.sin(t * Math.PI * 2 * 1.25)));
        lean = 0.1;
        sway = 0.03 * Math.sin(idlePhase + 0.5);
        armTargetR = -0.75;
      } else {
        bob = 0.026 * Math.sin(idlePhase);
        sway = 0.045 * Math.sin(idlePhase + 0.5);
      }
    }

    if (root.current) root.current.position.y = bob;
    if (body.current) {
      body.current.rotation.x = THREE.MathUtils.damp(body.current.rotation.x, lean, 7, dt);
      body.current.rotation.z = THREE.MathUtils.damp(body.current.rotation.z, sway, 5, dt);
    }
    if (armL.current && armR.current) {
      armL.current.rotation.x = THREE.MathUtils.damp(armL.current.rotation.x, armTargetL, 10, dt);
      armR.current.rotation.x = THREE.MathUtils.damp(armR.current.rotation.x, armTargetR, 10, dt);
    }

    const activeRig = rig.current;
    if (!activeRig || !physicsOn || !chestL.current || !chestR.current) return;

    if (activeRig.lastClip !== clip) {
      activeRig.lastClip = clip;
      activeRig.clipTime = 0;
    }
    activeRig.clipTime += dt;
    const drive = drives[clip] ?? drives.idle;
    const frame = drive[Math.floor(activeRig.clipTime * DRIVE_FPS) % drive.length];

    try {
      const dispL = activeRig.left.step(dt, frame, 0);
      const dispR = activeRig.right.step(dt, frame, 0);
      const posL = activeRig.left.positions(dispL) as unknown as SwayPointPositions;
      const posR = activeRig.right.positions(dispR) as unknown as SwayPointPositions;
      const restL = activeRig.left.rest as unknown as SwayPointPositions;
      const restR = activeRig.right.rest as unknown as SwayPointPositions;
      const offL = pointOffset(posL, restL, "N3");
      const offR = pointOffset(posR, restR, "N3");

      const applyChest = (mesh: THREE.Mesh, side: 1 | -1, offset: [number, number, number]) => {
        const visual: [number, number, number] = [offset[0] * SWAY_GAIN, offset[1] * SWAY_GAIN, offset[2] * SWAY_GAIN];
        const magnitude = Math.hypot(...visual);
        if (magnitude > SWAY_MAX) {
          const k = SWAY_MAX / magnitude;
          visual[0] *= k;
          visual[1] *= k;
          visual[2] *= k;
        }
        const bulge = clamp((Math.hypot(...visual) / SWAY_MAX) * 0.1, 0, 0.1);
        mesh.position.set(side * chestBaseX + visual[0], chestBaseY + visual[1], chestBaseZ + visual[2]);
        mesh.scale.set(chestBaseScale[0] * (1 + bulge * 0.5), chestBaseScale[1] * (1 + bulge * 0.7), chestBaseScale[2] * (1 - bulge * 0.3));
        mesh.rotation.x = clamp(-visual[2] * 2.2, -0.3, 0.3);
        mesh.rotation.z = clamp(-visual[0] * 2.6, -0.32, 0.32);
      };

      applyChest(chestL.current, 1, offL);
      applyChest(chestR.current, -1, offR);
    } catch {
      // Keep the previous frame if a model step is rejected; the next frame retries.
    }
  });

  const skin = palette.skin;
  const top = palette.top;
  const bottom = palette.bottom;
  const hair = palette.hair;
  const accent = palette.accent;

  // Local clothing presets mirror the realistic Rocketbox outfit preview.
  const outfitPalette = outfitStyle ? OUTFIT_PALETTES[outfitStyle] : null;
  const outfitTop = outfitPalette ? rgbToHex(outfitPalette.top) : null;
  const outfitBottom = outfitPalette ? rgbToHex(outfitPalette.bottom) : null;
  const outfitTrim = outfitPalette ? rgbToHex(outfitPalette.trim) : null;
  const torsoColor = outfitStyle ? (outfitStyle === "light" ? outfitTop! : skin) : top;
  const chestColor = outfitStyle ? outfitTop! : top;
  const armColor = outfitStyle ? skin : top;
  const armTrimColor = outfitStyle ? skin : topShade;
  const hipColor = outfitStyle ? outfitBottom! : bottom;
  const thighColor =
    outfitStyle && (outfitStyle === "light" || outfitStyle === "sports")
      ? outfitBottom!
      : outfitStyle
        ? skin
        : bottom;
  const shinColor = outfitStyle ? skin : bottom;

  const hairStyle = avatar.hairStyle;
  const hairTheta =
    hairStyle === "crop" ? Math.PI * 0.4 : hairStyle === "short" ? Math.PI * 0.46 : Math.PI * 0.52;

  return (
    <group ref={root} scale={heightScale}>
      <group ref={body}>
        {/* Shoes and legs */}
        {([-1, 1] as const).map((side) => (
          <group key={side} position={[side * legX, 0, 0]}>
            <RoundedBox args={[0.108, 0.066, 0.245]} radius={0.032} smoothness={roundSmooth} position={[0, 0.033, 0.032]}>
              <meshStandardMaterial color={SHOE} roughness={0.7} />
            </RoundedBox>
            <mesh position={[0, 0.014, 0.032]} scale={[1.01, 0.25, 1.02]}>
              <boxGeometry args={[0.108, 0.066, 0.245]} />
              <meshStandardMaterial color={SOLE} roughness={0.85} />
            </mesh>
            <mesh position={[0, 0.2, 0]}>
              <capsuleGeometry args={[0.05, 0.24, capSeg, limbSeg]} />
              <meshStandardMaterial color={shinColor} roughness={0.86} />
            </mesh>
            <mesh position={[0, kneeY - 0.01, 0]}>
              <sphereGeometry args={[0.06, sphereSeg, Math.max(12, sphereSeg - 4)]} />
              <meshStandardMaterial color={shinColor} roughness={0.86} />
            </mesh>
            <mesh position={[0, 0.655, 0]}>
              <capsuleGeometry args={[0.074, 0.23, capSeg, limbSeg]} />
              <meshStandardMaterial color={thighColor} roughness={0.86} />
            </mesh>
            <mesh position={[0, 0.085, 0.002]}>
              <sphereGeometry args={[0.052, sphereSeg, Math.max(12, sphereSeg - 4)]} />
              <meshStandardMaterial color={skin} roughness={0.7} />
            </mesh>
          </group>
        ))}\)

        {/* Hips */}
        <mesh position={[0, hipY + 0.035, 0]} scale={[hipHalf, 0.155, depthHalf]}>
          <sphereGeometry args={[1, sphereSeg, Math.max(14, sphereSeg - 6)]} />
          <meshStandardMaterial color={hipColor} roughness={0.86} />
        </mesh>

        {/* Torso: smooth lathe silhouette in the top colour */}
        <mesh geometry={torsoGeometry} position={[0, torsoBaseY, 0]} scale={[shoulderHalf, 1, depthHalf]}>
          <meshStandardMaterial color={torsoColor} roughness={0.82} />
        </mesh>
        {/* Soft chest forms, clothed in the top colour. Physics moves these when enabled. */}
        <mesh ref={chestL} position={[chestBaseX, chestBaseY, chestBaseZ]} scale={chestBaseScale}>
          <sphereGeometry args={[1, sphereSeg, Math.max(14, sphereSeg - 6)]} />
          <meshStandardMaterial color={chestColor} roughness={0.8} />
        </mesh>
        <mesh ref={chestR} position={[-chestBaseX, chestBaseY, chestBaseZ]} scale={chestBaseScale}>
          <sphereGeometry args={[1, sphereSeg, Math.max(14, sphereSeg - 6)]} />
          <meshStandardMaterial color={chestColor} roughness={0.8} />
        </mesh>

        {/* Waist sash, hem and collar details, or the outfit underband. */}
        {outfitStyle ? (
          outfitStyle !== "light" ? (
            <mesh
              position={[0, bustY - (outfitStyle === "sports" ? 0.035 : 0.045), 0]}
              scale={[shoulderHalf * 0.86, 1, depthHalf * 0.88]}
            >
              <cylinderGeometry
                args={[1, 1.01, outfitStyle === "sports" ? 0.07 : outfitStyle === "bra" ? 0.04 : 0.028, latheSeg, 1, true]}
              />
              <meshStandardMaterial color={outfitTrim!} roughness={0.7} side={THREE.DoubleSide} />
            </mesh>
          ) : null
        ) : (
          <>
            <mesh position={[0, waistY, 0]} scale={[shoulderHalf * 0.84, 1, depthHalf * 0.86]}>
              <cylinderGeometry args={[1, 1.01, 0.038, latheSeg, 1, true]} />
              <meshStandardMaterial color={accent} roughness={0.6} />
            </mesh>
            <mesh position={[0, waistY, depthHalf * 0.84]}>
              <boxGeometry args={[0.036, 0.03, 0.012]} />
              <meshStandardMaterial color={shade(accent, 0.78)} roughness={0.45} metalness={0.35} />
            </mesh>
            <mesh position={[0, torsoBaseY + 0.02, 0]} scale={[shoulderHalf * 0.955, 1, depthHalf * 0.98]}>
              <cylinderGeometry args={[1, 1.01, 0.03, latheSeg, 1, true]} />
              <meshStandardMaterial color={topShade} roughness={0.84} />
            </mesh>
            <mesh position={[0, neckBaseY + 0.002, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 1]}>
              <torusGeometry args={[0.058, 0.014, 10, latheSeg]} />
              <meshStandardMaterial color={topShade} roughness={0.78} />
            </mesh>
          </>
        )}
        {/* Neck */}
        <mesh position={[0, shoulderY + 0.052, 0]}>
          <cylinderGeometry args={[0.037, 0.044, 0.11, sphereSeg, 1]} />
          <meshStandardMaterial color={skin} roughness={0.68} />
        </mesh>

        {/* Arms: shoulder, sleeve, elbow, forearm, hand */}
        {([-1, 1] as const).map((side) => {
          const armRef = side === -1 ? armL : armR;
          return (
            <group
              key={side}
              ref={armRef}
              position={[side * armX, shoulderY - 0.045, 0]}
              rotation={[0, 0, side * 0.09]}
            >
              <mesh position={[0, 0.005, 0]}>
                <sphereGeometry args={[0.066, sphereSeg, Math.max(12, sphereSeg - 4)]} />
                <meshStandardMaterial color={armColor} roughness={0.82} />
              </mesh>
              {/* Sleeve */}
              <mesh position={[0, -0.105, 0]}>
                <capsuleGeometry args={[0.056, 0.11, capSeg, limbSeg]} />
                <meshStandardMaterial color={armColor} roughness={0.82} />
              </mesh>
              <mesh position={[0, -0.185, 0]} scale={[1, 0.35, 1]}>
                <cylinderGeometry args={[0.056, 0.058, 0.11, limbSeg]} />
                <meshStandardMaterial color={armTrimColor} roughness={0.82} />
              </mesh>
              {/* Upper arm / elbow / forearm */}
              <mesh position={[0, -0.235, 0]}>
                <capsuleGeometry args={[0.04, 0.12, capSeg, limbSeg]} />
                <meshStandardMaterial color={skin} roughness={0.68} />
              </mesh>
              <mesh position={[0, -0.305, 0]}>
                <sphereGeometry args={[0.041, sphereSeg, Math.max(10, sphereSeg - 6)]} />
                <meshStandardMaterial color={skin} roughness={0.68} />
              </mesh>
              <mesh position={[0, -0.415, 0]}>
                <capsuleGeometry args={[0.035, 0.165, capSeg, limbSeg]} />
                <meshStandardMaterial color={skin} roughness={0.68} />
              </mesh>
              {/* Hand: palm, thumb and a hint of fingers */}
              <mesh position={[0, -0.545, 0.004]} scale={[0.8, 1.12, 0.52]}>
                <sphereGeometry args={[0.045, sphereSeg, Math.max(10, sphereSeg - 6)]} />
                <meshStandardMaterial color={skin} roughness={0.68} />
              </mesh>
              <mesh position={[side * -0.035, -0.525, 0.012]} rotation={[0.2, 0, side * 0.55]}>
                <capsuleGeometry args={[0.014, 0.04, 3, 8]} />
                <meshStandardMaterial color={skin} roughness={0.68} />
              </mesh>
              {[0, 1, 2, 3].map((finger) => (
                <mesh key={finger} position={[(finger - 1.5) * 0.016, -0.605, 0.004]}>
                  <capsuleGeometry args={[0.0105, 0.035, 2, 6]} />
                  <meshStandardMaterial color={skin} roughness={0.68} />
                </mesh>
              ))}
            </group>
          );
        })}

        {/* Head */}
        <>
          <group position={[0, headY, 0]}>
            {hijab ? (
              <>
                <mesh position={[0, 0.004, -headR * 0.06]} scale={[1.09, 1.12, 1.06]}>
                  <sphereGeometry args={[headR, sphereSeg + 2, sphereSeg]} />
                  <meshStandardMaterial color={top} roughness={0.88} />
                </mesh>
                {/* Face opening shows the skin of the face */}
                <mesh position={[0, -headR * 0.01, headR * 0.67]} scale={[0.63, 0.78, 0.43]}>
                  <sphereGeometry args={[headR, sphereSeg, Math.max(12, sphereSeg - 4)]} />
                  <meshStandardMaterial color={skin} roughness={0.68} />
                </mesh>
                <mesh position={[0, -headR * 0.01, headR * 0.905]} scale={[0.68, 0.84, 1]}>
                  <torusGeometry args={[headR * 0.78, 0.008, 8, sphereSeg]} />
                  <meshStandardMaterial color={accent} roughness={0.65} />
                </mesh>
                <mesh position={[0, -headR * 1.5, headR * 0.05]} scale={[shoulderHalf * 0.95, 0.16, depthHalf * 0.75]}>
                  <sphereGeometry args={[1, sphereSeg, Math.max(12, sphereSeg - 6)]} />
                  <meshStandardMaterial color={top} roughness={0.88} />
                </mesh>
              </>
            ) : (
              <>
                {/* Skull, jaw, ears */}
                <mesh scale={[0.93, 1.06, 0.96]}>
                  <sphereGeometry args={[headR, sphereSeg + 2, sphereSeg]} />
                  <meshStandardMaterial color={skin} roughness={0.66} />
                </mesh>
                <mesh position={[0, -headR * 0.48, headR * 0.16]} scale={[0.79, 0.67, 0.77]}>
                  <sphereGeometry args={[headR, sphereSeg, Math.max(12, sphereSeg - 6)]} />
                  <meshStandardMaterial color={skin} roughness={0.66} />
                </mesh>
                {([-1, 1] as const).map((side) => (
                  <mesh key={side} position={[side * headR * 0.91, -headR * 0.04, 0]} scale={[0.42, 1, 0.65]}>
                    <sphereGeometry args={[headR * 0.22, 14, 10]} />
                    <meshStandardMaterial color={skin} roughness={0.66} />
                  </mesh>
                ))}
                {/* Nose and lips */}
                <mesh position={[0, -headR * 0.12, headR * 0.9]} scale={[0.17, 0.28, 0.22]}>
                  <sphereGeometry args={[headR, 14, 10]} />
                  <meshStandardMaterial color={skin} roughness={0.66} />
                </mesh>
                <mesh position={[0, -headR * 0.45, headR * 0.84]} rotation={[0, 0, Math.PI / 2]}>
                  <capsuleGeometry args={[0.008, headR * 0.3, 4, 8]} />
                  <meshStandardMaterial color={LIP} roughness={0.6} />
                </mesh>
                {/* Eyes, iris, brows */}
                {([-1, 1] as const).map((side) => (
                  <group key={side} position={[side * headR * 0.34, headR * 0.1, headR * 0.875]}>
                    <mesh scale={[0.25, 0.17, 0.13]}>
                      <sphereGeometry args={[headR, 16, 12]} />
                      <meshStandardMaterial color={EYE_WHITE} roughness={0.3} />
                    </mesh>
                    <mesh position={[0, 0, headR * 0.105]} scale={[0.115, 0.125, 0.08]}>
                      <sphereGeometry args={[headR, 14, 10]} />
                      <meshStandardMaterial color={EYE_DARK} roughness={0.25} />
                    </mesh>
                    <mesh position={[0, headR * 0.055, headR * 0.065]} scale={[0.045, 0.045, 0.03]}>
                      <sphereGeometry args={[headR, 10, 8]} />
                      <meshStandardMaterial color="#fffdf8" roughness={0.2} />
                    </mesh>
                  </group>
                ))}
                {([-1, 1] as const).map((side) => (
                  <mesh
                    key={side}
                    position={[side * headR * 0.34, headR * 0.34, headR * 0.85]}
                    rotation={[0, 0, side * -0.12]}
                  >
                    <capsuleGeometry args={[0.0065, headR * 0.34, 3, 6]} />
                    <meshStandardMaterial color={BROW} roughness={0.7} />
                  </mesh>
                ))}
                {/* Hair cap and style-specific volume */}
                <mesh
                  position={[0, headR * 0.07, -headR * 0.03]}
                  scale={[1.03, 1.0, 1.02]}
                >
                  <sphereGeometry args={[headR, sphereSeg + 2, sphereSeg, 0, Math.PI * 2, 0, hairTheta]} />
                  <meshStandardMaterial color={hair} roughness={0.55} />
                </mesh>
                {hairStyle !== "crop" ? (
                  <mesh position={[0, headR * 0.38, headR * 0.58]} scale={[0.78, 0.28, 0.36]} rotation={[0.25, 0, 0]}>
                    <sphereGeometry args={[headR, 20, 12]} />
                    <meshStandardMaterial color={hair} roughness={0.55} />
                  </mesh>
                ) : null}
                {hairStyle === "bob" || hairStyle === "long" ? (
                  <RoundedBox
                    args={[headR * 1.86, hairStyle === "long" ? 0.44 : 0.22, headR * 0.82]}
                    radius={headR * 0.34}
                    smoothness={roundSmooth}
                    position={[0, -headR * (hairStyle === "long" ? 1.45 : 0.62), -headR * 0.46]}
                  >
                    <meshStandardMaterial color={hair} roughness={0.55} />
                  </RoundedBox>
                ) : null}
                {hairStyle === "long" ? (
                  <>
                    {([-1, 1] as const).map((side) => (
                      <mesh key={side} position={[side * headR * 0.84, -headR * 1.1, -headR * 0.08]}>
                        <capsuleGeometry args={[headR * 0.28, headR * 2.4, 4, limbSeg]} />
                        <meshStandardMaterial color={hair} roughness={0.55} />
                      </mesh>
                    ))}
                  </>
                ) : null}
                {hairStyle === "bun" ? (
                  <mesh position={[0, headR * 0.92, -headR * 0.45]}>
                    <sphereGeometry args={[headR * 0.42, sphereSeg, Math.max(12, sphereSeg - 6)]} />
                    <meshStandardMaterial color={hair} roughness={0.55} />
                  </mesh>
                ) : null}
              </>
            )}

            {/* Hats */}
            {avatar.hat === "songkok" ? (
              <group>
                <mesh position={[0, headR * 0.66, 0]}>
                  <cylinderGeometry args={[headR * 0.78, headR * 0.84, headR * 0.78, sphereSeg, 1]} />
                  <meshStandardMaterial color="#1c1c1e" roughness={0.8} />
                </mesh>
                <mesh position={[0, headR * 0.31, 0]}>
                  <cylinderGeometry args={[headR * 0.86, headR * 0.86, 0.03, sphereSeg, 1]} />
                  <meshStandardMaterial color={accent} roughness={0.5} />
                </mesh>
              </group>
            ) : null}
            {avatar.hat === "cap" ? (
              <group>
                <mesh position={[0, headR * 0.34, 0]}>
                  <sphereGeometry args={[headR * 1.04, sphereSeg, Math.max(12, sphereSeg - 4), 0, Math.PI * 2, 0, Math.PI * 0.5]} />
                  <meshStandardMaterial color={accent} roughness={0.82} />
                </mesh>
                <mesh position={[0, headR * 0.33, headR * 0.78]} scale={[1, 0.11, 1]}>
                  <cylinderGeometry args={[headR * 1.04, headR * 1.04, headR * 0.5, sphereSeg]} />
                  <meshStandardMaterial color={shade(accent, 0.86)} roughness={0.82} />
                </mesh>
                <mesh position={[0, headR * 0.64, 0]}>
                  <sphereGeometry args={[headR * 0.09, 12, 8]} />
                  <meshStandardMaterial color={shade(accent, 0.7)} roughness={0.7} />
                </mesh>
              </group>
            ) : null}
            {avatar.hat === "kain" ? (
              <group>
                <mesh position={[0, headR * 0.4, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[headR * 0.99, 0.03, 10, sphereSeg]} />
                  <meshStandardMaterial color={accent} roughness={0.78} />
                </mesh>
                <mesh position={[headR * 0.7, headR * 0.86, -headR * 0.22]} rotation={[0.35, 0.2, -0.5]}>
                  <sphereGeometry args={[headR * 0.34, sphereSeg, Math.max(12, sphereSeg - 4)]} />
                  <meshStandardMaterial color={accent} roughness={0.78} />
                </mesh>
              </group>
            ) : null}
          </group>
        </>

        {/* Accessories */}
        {avatar.accessory === "glasses" ? (
          <group position={[0, headY + headR * 0.1, hijab ? headR * 0.98 : headR * 0.93]}>
            {([-1, 1] as const).map((side) => (
              <group key={side} position={[side * headR * 0.35, 0, 0]}>
                <mesh>
                  <torusGeometry args={[headR * 0.27, 0.0065, 8, sphereSeg]} />
                  <meshStandardMaterial color="#27231f" roughness={0.4} metalness={0.2} />
                </mesh>
                <mesh scale={[1, 1, 1]}>
                  <circleGeometry args={[headR * 0.25, sphereSeg]} />
                  <meshStandardMaterial color="#d9edf2" transparent opacity={0.16} roughness={0.1} depthWrite={false} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, headR * 0.04, 0]}>
              <boxGeometry args={[headR * 0.17, 0.012, 0.012]} />
              <meshStandardMaterial color="#27231f" roughness={0.4} metalness={0.2} />
            </mesh>
            {([-1, 1] as const).map((side) => (
              <mesh key={side} position={[side * headR * 0.62, 0.008, -headR * 0.42]} rotation={[0, side * 0.75, 0]}>
                <boxGeometry args={[headR * 0.025, 0.012, headR * 0.8]} />
                <meshStandardMaterial color="#27231f" roughness={0.4} metalness={0.2} />
              </mesh>
            ))}
          </group>
        ) : null}
        {avatar.accessory === "headband" && avatar.hat === "none" && !hijab ? (
          <mesh position={[0, headY + headR * 0.4, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[headR * 1.01, 0.016, 10, sphereSeg]} />
            <meshStandardMaterial color={accent} roughness={0.7} />
          </mesh>
        ) : null}
        {avatar.accessory === "earrings" && !hijab ? (
          <group>
            {([-1, 1] as const).map((side) => (
              <group key={side} position={[side * headR * 0.94, headY - headR * 0.28, headR * 0.02]}>
                <mesh>
                  <sphereGeometry args={[0.013, 12, 10]} />
                  <meshStandardMaterial color={accent} roughness={0.3} metalness={0.55} />
                </mesh>
                <mesh position={[0, -0.025, 0]}>
                  <sphereGeometry args={[0.017, 12, 10]} />
                  <meshStandardMaterial color={accent} roughness={0.3} metalness={0.55} />
                </mesh>
              </group>
            ))}
          </group>
        ) : null}
      </group>
    </group>
  );
}
