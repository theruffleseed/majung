"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { avatarPalette, bodyPreset, type AvatarClipId } from "@maju-ng/avatar-system";
import type { AvatarConfig } from "@maju-ng/shared-types";
import type { SwayModel } from "@maju-ng/avatar-physics";
import { idleSwayDrive, pointOffset, type SwayPointPositions } from "@/lib/swayDrive";
import { VOLUMES_ML } from "@maju-ng/avatar-physics";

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
}

interface SwayRig {
  left: SwayModel;
  right: SwayModel;
  drives: number[][];
  time: number;
}

const SHOE = "#2a2622";
const EYE = "#2a221c";

function clampVolume(ml: number): number {
  let best = VOLUMES_ML[0] as number;
  for (const v of VOLUMES_ML) {
    if (Math.abs(v - ml) < Math.abs(best - ml)) best = v;
  }
  return best;
}

export function Avatar3D({ avatar, clip = "idle", physics, reducedMotion = false, seed = 0, highlight = false }: Avatar3DProps) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const chestL = useRef<THREE.Mesh>(null);
  const chestR = useRef<THREE.Mesh>(null);
  const rig = useRef<SwayRig | null>(null);

  const palette = useMemo(() => avatarPalette(avatar), [avatar]);
  const preset = useMemo(() => bodyPreset(avatar.body), [avatar.body]);
  const heightScale = preset.height / 1.7;

  // All figure measurements are in metres for a 1.7 m figure, scaled by heightScale.
  const sw = preset.shoulderWidth;
  const hip = preset.hipWidth;
  const td = preset.torsoDepth;
  const headR = 0.105 * preset.headScale;
  const legH = 0.74;
  const torsoH = 0.54;
  const torsoY = legH + 0.08 + torsoH / 2 - 0.02;
  const shoulderTop = torsoY + torsoH / 2;
  const headY = shoulderTop + 0.075 + headR;
  const hijab = avatar.hat === "hijab";
  const faceZ = hijab ? headR * 0.98 : headR * 0.92;

  const physicsOn = Boolean(physics?.enabled) && !reducedMotion;
  const volumeMl = clampVolume(preset.swayVolumeMl);
  const condition = physics?.condition ?? "none";
  const softness = physics?.softness ?? 1;
  const damping = physics?.damping ?? 1;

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
        const drives = idleSwayDrive();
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
        rig.current = { left: model, right, drives, time: 0 };
      } catch {
        // Physics is optional; if a table fails to load the avatar simply stays still.
        rig.current = null;
      }
    })();
    return () => {
      cancelled = true;
    };
    // Recreate only when a parameter that changes the model changes.
  }, [physicsOn, volumeMl, condition, softness, damping]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const dt = Math.min(Math.max(delta, 1 / 240), 0.05);

    if (root.current) {
      let bob = 0;
      if (!reducedMotion) {
        if (clip === "win") bob = Math.abs(Math.sin(t * 7)) * 0.05;
        else if (clip === "react") bob = Math.abs(Math.sin(t * 11 + seed)) * 0.026;
        else if (clip === "thinking") bob = Math.sin(t * 1.3 + seed) * 0.003;
        else if (clip !== "lose") bob = Math.sin(t * 1.7 + seed) * 0.007;
      }
      root.current.position.y = bob;
    }

    if (body.current) {
      let lean = 0;
      if (!reducedMotion) {
        if (clip === "thinking") lean = 0.06;
        else if (clip === "lose") lean = 0.13;
        else if (clip === "win" || highlight) lean = -0.04;
        else if (clip === "react") lean = -0.05;
      }
      body.current.rotation.x += (lean - body.current.rotation.x) * Math.min(1, dt * 8);
    }

    if (armL.current && armR.current) {
      let raiseL = -0.08;
      let raiseR = -0.08;
      if (!reducedMotion) {
        if (clip === "win") {
          const lift = 1.7 + Math.sin(t * 7) * 0.18;
          raiseL = -lift;
          raiseR = -lift;
        } else if (clip === "react") {
          raiseL = -0.65 - Math.abs(Math.sin(t * 10 + seed)) * 0.3;
        } else if (clip === "lose") {
          raiseL = 0.04;
          raiseR = 0.04;
        } else if (clip === "discard") {
          raiseR = -0.7;
        } else if (clip === "draw") {
          raiseL = -0.5;
        }
      }
      armL.current.rotation.x += (raiseL - armL.current.rotation.x) * Math.min(1, dt * 10);
      armR.current.rotation.x += (raiseR - armR.current.rotation.x) * Math.min(1, dt * 10);
    }

    const activeRig = rig.current;
    if (activeRig && chestL.current && chestR.current) {
      activeRig.time += dt;
      const index = Math.floor(activeRig.time * 30) % activeRig.drives.length;
      const drive = activeRig.drives[index];
      try {
        const dispL = activeRig.left.step(dt, drive, 0);
        const dispR = activeRig.right.step(dt, drive, 0);
        const posL = activeRig.left.positions(dispL) as unknown as SwayPointPositions;
        const posR = activeRig.right.positions(dispR) as unknown as SwayPointPositions;
        const restL = activeRig.left.rest as unknown as SwayPointPositions;
        const restR = activeRig.right.rest as unknown as SwayPointPositions;
        const offL = pointOffset(posL, restL, "N3");
        const offR = pointOffset(posR, restR, "N3");
        const baseX = sw * 0.27;
        const baseY = torsoY + 0.09;
        const baseZ = td * 0.62;
        const gain = 1.0;
        chestL.current.position.set(-baseX + offL[0] * gain, baseY + offL[1] * gain, baseZ + offL[2] * gain);
        chestR.current.position.set(baseX + offR[0] * gain, baseY + offR[1] * gain, baseZ + offR[2] * gain);
      } catch {
        // Ignore a bad frame; the next frame retries.
      }
    }
  });

  const hairColor = palette.hair;
  const skin = palette.skin;

  const hairCap = !hijab ? (
    <mesh position={[0, headY + headR * 0.07, -headR * 0.05]} scale={[1.03, 1.0, 1.02]}>
      <sphereGeometry
        args={[
          headR,
          16,
          10,
          0,
          Math.PI * 2,
          0,
          avatar.hairStyle === "crop" ? Math.PI * 0.46 : avatar.hairStyle === "short" ? Math.PI * 0.56 : Math.PI * 0.62,
        ]}
      />
      <meshStandardMaterial color={hairColor} roughness={0.9} />
    </mesh>
  ) : null;

  const backHair =
    !hijab && (avatar.hairStyle === "bob" || avatar.hairStyle === "long") ? (
      <RoundedBox
        args={[headR * (avatar.hairStyle === "long" ? 2.0 : 1.9), avatar.hairStyle === "long" ? 0.42 : 0.2, headR * 0.9]}
        radius={headR * 0.4}
        smoothness={2}
        position={[0, headY - (avatar.hairStyle === "long" ? 0.2 : 0.08), -headR * 0.45]}
      >
        <meshStandardMaterial color={hairColor} roughness={0.9} />
      </RoundedBox>
    ) : null;

  const bun =
    !hijab && avatar.hairStyle === "bun" ? (
      <mesh position={[0, headY + headR * 0.92, -headR * 0.5]}>
        <sphereGeometry args={[headR * 0.42, 12, 10]} />
        <meshStandardMaterial color={hairColor} roughness={0.9} />
      </mesh>
    ) : null;

  const headwear = (() => {
    if (avatar.hat === "songkok") {
      return (
        <group>
          <mesh position={[0, headY + headR * 0.78, 0]}>
            <cylinderGeometry args={[headR * 0.82, headR * 0.78, headR * 0.78, 14]} />
            <meshStandardMaterial color="#1e1e1e" roughness={0.85} />
          </mesh>
          <mesh position={[0, headY + headR * 0.42, 0]}>
            <cylinderGeometry args={[headR * 0.84, headR * 0.84, 0.025, 14]} />
            <meshStandardMaterial color={palette.accent} roughness={0.5} />
          </mesh>
        </group>
      );
    }
    if (avatar.hat === "cap") {
      return (
        <group>
          <mesh position={[0, headY + headR * 0.48, 0]}>
            <sphereGeometry args={[headR * 1.04, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
            <meshStandardMaterial color={palette.accent} roughness={0.85} />
          </mesh>
          <mesh position={[0, headY + headR * 0.4, headR * 0.75]} scale={[1, 0.12, 1]}>
            <cylinderGeometry args={[headR * 1.02, headR * 1.02, 0.5, 16]} />
            <meshStandardMaterial color={palette.accent} roughness={0.85} />
          </mesh>
        </group>
      );
    }
    if (avatar.hat === "kain") {
      return (
        <group>
          <mesh position={[0, headY + headR * 0.4, 0]} scale={[1, 1, 1]}>
            <torusGeometry args={[headR * 0.98, 0.03, 8, 22]} />
            <meshStandardMaterial color={palette.accent} roughness={0.8} />
          </mesh>
          <mesh position={[headR * 0.72, headY + headR * 0.82, -headR * 0.25]} rotation={[0.3, 0, -0.5]}>
            <sphereGeometry args={[headR * 0.34, 10, 8]} />
            <meshStandardMaterial color={palette.accent} roughness={0.8} />
          </mesh>
        </group>
      );
    }
    return null;
  })();

  const glasses =
    avatar.accessory === "glasses" ? (
      <group position={[0, headY + headR * 0.09, faceZ + 0.008]}>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * headR * 0.36, 0, 0]}>
            <torusGeometry args={[headR * 0.26, 0.007, 6, 16]} />
            <meshStandardMaterial color="#27231f" roughness={0.5} />
          </mesh>
        ))}
        <mesh>
          <boxGeometry args={[headR * 0.26, 0.012, 0.012]} />
          <meshStandardMaterial color="#27231f" roughness={0.5} />
        </mesh>
      </group>
    ) : null;

  const headband =
    avatar.accessory === "headband" && avatar.hat === "none" && !hijab ? (
      <mesh position={[0, headY + headR * 0.42, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[headR * 1.02, 0.017, 6, 22]} />
        <meshStandardMaterial color={palette.accent} roughness={0.8} />
      </mesh>
    ) : null;

  const earrings =
    avatar.accessory === "earrings" && !hijab ? (
      <group>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * headR * 0.94, headY - headR * 0.32, headR * 0.05]}>
            <sphereGeometry args={[0.016, 8, 6]} />
            <meshStandardMaterial color={palette.accent} roughness={0.4} />
          </mesh>
        ))}
      </group>
    ) : null;

  const chestRadius = 0.058 + (volumeMl - 400) * 0.00006;

  return (
    <group ref={root} scale={heightScale}>
      <group ref={body}>
        {/* Legs and shoes */}
        {[-1, 1].map((side) => (
          <group key={side} position={[side * hip * 0.34, 0, 0]}>
            <mesh position={[0, legH / 2, 0]}>
              <capsuleGeometry args={[0.072, legH - 0.14, 4, 10]} />
              <meshStandardMaterial color={palette.bottom} roughness={0.9} />
            </mesh>
            <RoundedBox args={[0.135, 0.075, 0.25]} radius={0.032} smoothness={2} position={[0, 0.04, 0.045]}>
              <meshStandardMaterial color={SHOE} roughness={0.85} />
            </RoundedBox>
          </group>
        ))}

        {/* Hips and torso */}
        <RoundedBox args={[hip * 2, 0.24, td * 1.3]} radius={0.08} smoothness={3} position={[0, legH + 0.1, 0]}>
          <meshStandardMaterial color={palette.bottom} roughness={0.9} />
        </RoundedBox>
        <RoundedBox args={[sw * 1.12, torsoH, td * 1.3]} radius={0.1} smoothness={3} position={[0, torsoY, 0]}>
          <meshStandardMaterial color={palette.top} roughness={0.9} />
        </RoundedBox>
        <RoundedBox args={[hip * 1.98, 0.07, td * 1.32]} radius={0.03} smoothness={2} position={[0, torsoY - torsoH / 2 + 0.03, 0]}>
          <meshStandardMaterial color={palette.accent} roughness={0.7} />
        </RoundedBox>

        {/* Optional adult-only soft-body layer. Only present for the local, confirmed adult player. */}
        {physicsOn ? (
          <group>
            <mesh ref={chestL} position={[-sw * 0.27, torsoY + 0.09, td * 0.62]}>
              <sphereGeometry args={[chestRadius, 18, 14]} />
              <meshStandardMaterial color={palette.top} roughness={0.9} />
            </mesh>
            <mesh ref={chestR} position={[sw * 0.27, torsoY + 0.09, td * 0.62]}>
              <sphereGeometry args={[chestRadius, 18, 14]} />
              <meshStandardMaterial color={palette.top} roughness={0.9} />
            </mesh>
          </group>
        ) : null}

        {/* Arms */}
        <group ref={armL} position={[-(sw * 0.5 + 0.06), shoulderTop - 0.06, 0]} rotation={[0, 0, 0.1]}>
          <mesh position={[0, -0.2, 0]}>
            <capsuleGeometry args={[0.05, 0.34, 4, 8]} />
            <meshStandardMaterial color={palette.top} roughness={0.9} />
          </mesh>
          <mesh position={[0, -0.42, 0]}>
            <sphereGeometry args={[0.052, 10, 8]} />
            <meshStandardMaterial color={skin} roughness={0.8} />
          </mesh>
        </group>
        <group ref={armR} position={[sw * 0.5 + 0.06, shoulderTop - 0.06, 0]} rotation={[0, 0, -0.1]}>
          <mesh position={[0, -0.2, 0]}>
            <capsuleGeometry args={[0.05, 0.34, 4, 8]} />
            <meshStandardMaterial color={palette.top} roughness={0.9} />
          </mesh>
          <mesh position={[0, -0.42, 0]}>
            <sphereGeometry args={[0.052, 10, 8]} />
            <meshStandardMaterial color={skin} roughness={0.8} />
          </mesh>
        </group>

        {/* Neck and head */}
        <mesh position={[0, shoulderTop + 0.045, 0]}>
          <cylinderGeometry args={[0.042, 0.048, 0.1, 10]} />
          <meshStandardMaterial color={skin} roughness={0.8} />
        </mesh>

        {hijab ? (
          <>
            <mesh position={[0, headY, -headR * 0.08]} scale={[1.08, 1.12, 1.05]}>
              <sphereGeometry args={[headR, 18, 14]} />
              <meshStandardMaterial color={palette.top} roughness={0.9} />
            </mesh>
            <RoundedBox
              args={[sw * 0.92, 0.25, td * 0.85]}
              radius={0.08}
              smoothness={3}
              position={[0, shoulderTop - 0.03, -0.01]}
            >
              <meshStandardMaterial color={palette.top} roughness={0.9} />
            </RoundedBox>
            <mesh position={[0, headY + headR * 0.01, headR * 0.62]} scale={[0.62, 0.74, 0.4]}>
              <sphereGeometry args={[headR, 16, 12]} />
              <meshStandardMaterial color={skin} roughness={0.8} />
            </mesh>
            <mesh position={[0, headY + headR * 0.01, headR * 0.86]} scale={[0.74, 0.88, 1]}>
              <torusGeometry args={[headR * 0.76, 0.011, 6, 22]} />
              <meshStandardMaterial color={palette.accent} roughness={0.7} />
            </mesh>
          </>
        ) : (
          <>
            <mesh position={[0, headY, 0]} scale={[0.93, 1.06, 0.96]}>
              <sphereGeometry args={[headR, 18, 14]} />
              <meshStandardMaterial color={skin} roughness={0.8} />
            </mesh>
            {hairCap}
            {backHair}
            {bun}
            <mesh position={[-headR * 0.9, headY - 0.01, 0]}>
              <sphereGeometry args={[0.022, 8, 6]} />
              <meshStandardMaterial color={skin} roughness={0.8} />
            </mesh>
            <mesh position={[headR * 0.9, headY - 0.01, 0]}>
              <sphereGeometry args={[0.022, 8, 6]} />
              <meshStandardMaterial color={skin} roughness={0.8} />
            </mesh>
          </>
        )}

        {/* Eyes are always on the front of the face. */}
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * headR * 0.34, headY + headR * 0.09, faceZ]}>
            <sphereGeometry args={[0.012, 8, 6]} />
            <meshStandardMaterial color={EYE} roughness={0.5} />
          </mesh>
        ))}

        {headwear}
        {headband}
        {glasses}
        {earrings}
      </group>
    </group>
  );
}
