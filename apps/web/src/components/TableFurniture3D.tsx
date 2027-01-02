"use client";

import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import {
  CHAIR_BACK_HEIGHT,
  CHAIR_CUSHION_TOP,
  CHAIR_DEPTH,
  CHAIR_HALF_WIDTH,
  CHAIR_SEAT_HEIGHT,
  TABLE_HALF,
  TABLE_LEG_HEIGHT,
  TABLE_OUTER_HALF,
  TABLE_SURFACE_Y,
  TABLE_TOP_SLAB_HEIGHT,
} from "@/lib/tableLayout";

const TIMBER = "#3a2418";
const TIMBER_DARK = "#28170f";
const TIMBER_EDGE = "#4a2d1d";
const FELT = "#185247";
const FELT_LINE = "#3e8d7c";
const CUSHION = "#1d4a40";
const CUSHION_HIGHLIGHT = "#275c4f";
const BRASS = "#b9933d";

let shadowTexture: THREE.CanvasTexture | null = null;

function getSoftShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  if (shadowTexture) return shadowTexture;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  gradient.addColorStop(0, "rgba(0, 0, 0, 0.72)");
  gradient.addColorStop(0.48, "rgba(0, 0, 0, 0.36)");
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  shadowTexture = new THREE.CanvasTexture(canvas);
  shadowTexture.colorSpace = THREE.SRGBColorSpace;
  return shadowTexture;
}

/** Lightweight fake contact shadow so mobile doesn't pay real-time shadow-map cost. */
export function SoftShadow({
  position,
  size,
  opacity = 0.4,
}: {
  position: [number, number];
  size: number;
  opacity?: number;
}) {
  const texture = getSoftShadowTexture();
  return (
    <mesh position={[position[0], 0.008, position[1]]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial
        map={texture ?? undefined}
        color="#000000"
        transparent
        opacity={opacity}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

/** Intimate floor/rug stage under the table and chairs; avoids building a full room. */
export function TableFloor() {
  return (
    <group>
      <RoundedBox args={[3.75, 0.018, 3.75]} radius={0.12} smoothness={2} position={[0, -0.012, 0]}>
        <meshStandardMaterial color="#0b1513" roughness={0.98} metalness={0.02} />
      </RoundedBox>
      <RoundedBox args={[3.2, 0.012, 3.2]} radius={0.1} smoothness={2} position={[0, -0.002, 0]}>
        <meshStandardMaterial color="#10241f" roughness={0.96} />
      </RoundedBox>
      <SoftShadow position={[0, 0]} size={3.35} opacity={0.7} />
    </group>
  );
}

/** Square mahjong table with rounded timber top, recessed jade felt, apron and legs. */
export function MahjongTable() {
  const supportTop = TABLE_SURFACE_Y - TABLE_TOP_SLAB_HEIGHT + 0.07;
  const supportHeight = 0.14;
  const supportCenter = supportTop - supportHeight / 2;
  const feltThickness = 0.03;
  const rimHeight = 0.055;
  const border = TABLE_OUTER_HALF - TABLE_HALF;
  const rimCenter = TABLE_SURFACE_Y + rimHeight / 2 - 0.025;
  const rimCoord = TABLE_HALF + border / 2;
  const apronHeight = 0.16;
  const apronTop = supportCenter - supportHeight / 2;
  const apronCenter = apronTop - apronHeight / 2;
  const legHeight = Math.max(0.1, apronTop - apronHeight);
  const legCenter = legHeight / 2;
  const legSize = 0.115;
  const legOffset = TABLE_OUTER_HALF - 0.17;

  return (
    <group>
      {/* Support slab under the felt. */}
      <RoundedBox
        args={[TABLE_OUTER_HALF * 2, supportHeight, TABLE_OUTER_HALF * 2]}
        radius={0.035}
        smoothness={2}
        position={[0, supportCenter, 0]}
      >
        <meshStandardMaterial color={TIMBER_DARK} roughness={0.62} metalness={0.06} />
      </RoundedBox>

      {/* Jade-green felt surface, top flush with TABLE_SURFACE_Y. */}
      <mesh position={[0, TABLE_SURFACE_Y - feltThickness / 2, 0]}>
        <boxGeometry args={[TABLE_HALF * 2, feltThickness, TABLE_HALF * 2]} />
        <meshStandardMaterial color={FELT} roughness={0.96} metalness={0} />
      </mesh>

      {/* Slim inner border accent on the felt. */}
      {([-1, 1] as const).map((sign) => (
        <group key={sign}>
          <mesh position={[sign * (TABLE_HALF - 0.075), TABLE_SURFACE_Y + 0.002, 0]}>
            <boxGeometry args={[0.018, 0.004, TABLE_HALF * 2 - 0.14]} />
            <meshBasicMaterial color={FELT_LINE} transparent opacity={0.5} />
          </mesh>
          <mesh position={[0, TABLE_SURFACE_Y + 0.002, sign * (TABLE_HALF - 0.075)]}>
            <boxGeometry args={[TABLE_HALF * 2 - 0.14, 0.004, 0.018]} />
            <meshBasicMaterial color={FELT_LINE} transparent opacity={0.5} />
          </mesh>
        </group>
      ))}

      {/* Rounded timber frame rim around the felt. */}
      <RoundedBox
        args={[TABLE_OUTER_HALF * 2, rimHeight, border]}
        radius={0.025}
        smoothness={2}
        position={[0, rimCenter, rimCoord]}
      >
        <meshStandardMaterial color={TIMBER} roughness={0.52} metalness={0.07} />
      </RoundedBox>
      <RoundedBox
        args={[TABLE_OUTER_HALF * 2, rimHeight, border]}
        radius={0.025}
        smoothness={2}
        position={[0, rimCenter, -rimCoord]}
      >
        <meshStandardMaterial color={TIMBER} roughness={0.52} metalness={0.07} />
      </RoundedBox>
      <RoundedBox
        args={[border, rimHeight, TABLE_OUTER_HALF * 2]}
        radius={0.025}
        smoothness={2}
        position={[rimCoord, rimCenter, 0]}
      >
        <meshStandardMaterial color={TIMBER} roughness={0.52} metalness={0.07} />
      </RoundedBox>
      <RoundedBox
        args={[border, rimHeight, TABLE_OUTER_HALF * 2]}
        radius={0.025}
        smoothness={2}
        position={[-rimCoord, rimCenter, 0]}
      >
        <meshStandardMaterial color={TIMBER} roughness={0.52} metalness={0.07} />
      </RoundedBox>

      {/* Apron around the underside. */}
      <mesh position={[0, apronCenter, TABLE_OUTER_HALF - 0.11]}>
        <boxGeometry args={[TABLE_OUTER_HALF * 2 - 0.16, apronHeight, 0.07]} />
        <meshStandardMaterial color={TIMBER_DARK} roughness={0.68} />
      </mesh>
      <mesh position={[0, apronCenter, -(TABLE_OUTER_HALF - 0.11)]}>
        <boxGeometry args={[TABLE_OUTER_HALF * 2 - 0.16, apronHeight, 0.07]} />
        <meshStandardMaterial color={TIMBER_DARK} roughness={0.68} />
      </mesh>
      <mesh position={[TABLE_OUTER_HALF - 0.11, apronCenter, 0]}>
        <boxGeometry args={[0.07, apronHeight, TABLE_OUTER_HALF * 2 - 0.16]} />
        <meshStandardMaterial color={TIMBER_DARK} roughness={0.68} />
      </mesh>
      <mesh position={[-(TABLE_OUTER_HALF - 0.11), apronCenter, 0]}>
        <boxGeometry args={[0.07, apronHeight, TABLE_OUTER_HALF * 2 - 0.16]} />
        <meshStandardMaterial color={TIMBER_DARK} roughness={0.68} />
      </mesh>

      {/* Four timber legs with subtle brass feet. */}
      {([-1, 1] as const).flatMap((sx) =>
        ([-1, 1] as const).map((sz) => (
          <group key={`${sx}:${sz}`} position={[sx * legOffset, 0, sz * legOffset]}>
            <RoundedBox args={[legSize, legHeight, legSize]} radius={0.022} smoothness={2} position={[0, legCenter, 0]}>
              <meshStandardMaterial color={TIMBER_DARK} roughness={0.58} metalness={0.05} />
            </RoundedBox>
            <mesh position={[0, 0.035, 0]}>
              <boxGeometry args={[legSize + 0.018, 0.07, legSize + 0.018]} />
              <meshStandardMaterial color={BRASS} roughness={0.42} metalness={0.55} />
            </mesh>
          </group>
        )),
      )}
    </group>
  );
}

/** Chinese-inspired timber chair with a muted jade cushion, aligned to a seat frame. */
export function TableChair() {
  const seatCenterZ = -0.04;
  const seatDepth = CHAIR_DEPTH;
  const backZ = seatCenterZ - seatDepth / 2 + 0.025;
  const postHeight = CHAIR_BACK_HEIGHT - CHAIR_SEAT_HEIGHT;
  const postCenter = CHAIR_SEAT_HEIGHT + postHeight / 2;
  const legHeight = CHAIR_SEAT_HEIGHT;
  const legCenter = legHeight / 2;
  const legX = CHAIR_HALF_WIDTH - 0.05;
  const legFrontZ = seatCenterZ + seatDepth / 2 - 0.06;
  const legBackZ = seatCenterZ - seatDepth / 2 + 0.06;
  const cushionThickness = 0.085;
  const cushionCenterY = CHAIR_CUSHION_TOP - cushionThickness / 2;

  return (
    <group>
      {/* Seat frame and apron. */}
      <RoundedBox
        args={[CHAIR_HALF_WIDTH * 2, 0.085, seatDepth]}
        radius={0.025}
        smoothness={2}
        position={[0, CHAIR_SEAT_HEIGHT - 0.0425, seatCenterZ]}
      >
        <meshStandardMaterial color={TIMBER} roughness={0.55} metalness={0.05} />
      </RoundedBox>
      <mesh position={[0, CHAIR_SEAT_HEIGHT - 0.105, seatCenterZ]}>
        <boxGeometry args={[CHAIR_HALF_WIDTH * 2 - 0.06, 0.055, seatDepth - 0.08]} />
        <meshStandardMaterial color={TIMBER_DARK} roughness={0.68} />
      </mesh>

      {/* Deep jade cushion. */}
      <RoundedBox
        args={[CHAIR_HALF_WIDTH * 2 - 0.08, cushionThickness, seatDepth - 0.08]}
        radius={0.035}
        smoothness={3}
        position={[0, cushionCenterY, seatCenterZ + 0.005]}
      >
        <meshStandardMaterial color={CUSHION} roughness={0.9} />
      </RoundedBox>
      <RoundedBox
        args={[CHAIR_HALF_WIDTH * 2 - 0.14, 0.012, seatDepth - 0.14]}
        radius={0.018}
        smoothness={2}
        position={[0, CHAIR_CUSHION_TOP + 0.004, seatCenterZ + 0.005]}
      >
        <meshStandardMaterial color={CUSHION_HIGHLIGHT} roughness={0.86} />
      </RoundedBox>

      {/* Four legs and side stretchers. */}
      {([-1, 1] as const).flatMap((sx) =>
        ([legBackZ, legFrontZ] as const).map((z) => (
          <RoundedBox
            key={`${sx}:${z}`}
            args={[0.058, legHeight, 0.058]}
            radius={0.015}
            smoothness={2}
            position={[sx * legX, legCenter, z]}
          >
            <meshStandardMaterial color={TIMBER_DARK} roughness={0.58} />
          </RoundedBox>
        )),
      )}
      {([-1, 1] as const).map((sx) => (
        <mesh key={`stretcher-${sx}`} position={[sx * legX, 0.2, (legFrontZ + legBackZ) / 2]}>
          <boxGeometry args={[0.035, 0.04, Math.abs(legFrontZ - legBackZ) + 0.02]} />
          <meshStandardMaterial color={TIMBER_DARK} roughness={0.68} />
        </mesh>
      ))}
      <mesh position={[0, 0.17, legBackZ]}>
        <boxGeometry args={[legX * 2, 0.04, 0.035]} />
        <meshStandardMaterial color={TIMBER_DARK} roughness={0.68} />
      </mesh>

      {/* Back posts, lower rail, splat and gently rounded top rail. */}
      {([-1, 1] as const).map((sx) => (
        <group key={`post-${sx}`}>
          <RoundedBox
            args={[0.055, postHeight, 0.055]}
            radius={0.015}
            smoothness={2}
            position={[sx * (CHAIR_HALF_WIDTH - 0.035), postCenter, backZ]}
          >
            <meshStandardMaterial color={TIMBER} roughness={0.55} />
          </RoundedBox>
          <mesh position={[sx * (CHAIR_HALF_WIDTH - 0.035), CHAIR_BACK_HEIGHT - 0.03, backZ]}>
            <boxGeometry args={[0.068, 0.04, 0.068]} />
            <meshStandardMaterial color={BRASS} roughness={0.4} metalness={0.55} />
          </mesh>
        </group>
      ))}
      <RoundedBox
        args={[CHAIR_HALF_WIDTH * 2 + 0.04, 0.085, 0.075]}
        radius={0.03}
        smoothness={3}
        position={[0, CHAIR_BACK_HEIGHT - 0.07, backZ]}
      >
        <meshStandardMaterial color={TIMBER_EDGE} roughness={0.48} metalness={0.06} />
      </RoundedBox>
      <mesh position={[0, CHAIR_SEAT_HEIGHT + 0.16, backZ]}>
        <boxGeometry args={[CHAIR_HALF_WIDTH * 2 - 0.12, 0.045, 0.04]} />
        <meshStandardMaterial color={TIMBER_DARK} roughness={0.62} />
      </mesh>
      <RoundedBox
        args={[0.13, 0.44, 0.032]}
        radius={0.016}
        smoothness={2}
        position={[0, CHAIR_SEAT_HEIGHT + 0.4, backZ + 0.006]}
      >
        <meshStandardMaterial color={TIMBER} roughness={0.55} />
      </RoundedBox>
      {([-1, 1] as const).map((sx) => (
        <mesh key={`slat-${sx}`} position={[sx * 0.135, CHAIR_SEAT_HEIGHT + 0.4, backZ + 0.004]}>
          <boxGeometry args={[0.042, 0.38, 0.028]} />
          <meshStandardMaterial color={TIMBER_DARK} roughness={0.62} />
        </mesh>
      ))}
    </group>
  );
}
