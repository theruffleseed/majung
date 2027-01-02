"use client";

import { useCallback, useEffect, useMemo, useRef, type ComponentRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { ClientGameState, LobbyView, ReactionMessage, Seat, TileKind } from "@maju-ng/shared-types";
import type { Meld } from "@maju-ng/mahjong-engine";
import type { AvatarClipId } from "@maju-ng/avatar-system";
import type { AvatarConfig } from "@maju-ng/shared-types";
import { relativeSeat, sortedHand } from "@/lib/gameText";
import { useGameStore } from "@/lib/store";
import { Avatar3D } from "./Avatar3D";
import { ConcealedHand3D, OpponentHandBacks } from "./TableHand3D";
import { TableTile } from "./TableTile3D";
import { TABLE_SURFACE_Y } from "@/lib/hand3d";

const TABLE_RADIUS = 3.18;
const TABLE_TOP = TABLE_SURFACE_Y;
const TWO_PI = Math.PI * 2;
const TABLE_CAMERA_TARGET: [number, number, number] = [0, 0.7, -0.2];

function clampViewTarget(controls: ComponentRef<typeof OrbitControls> | null): void {
  if (!controls) return;
  const target = controls.target;
  const x = THREE.MathUtils.clamp(target.x, -3.6, 3.6);
  const y = THREE.MathUtils.clamp(target.y, 0, 1.8);
  const z = THREE.MathUtils.clamp(target.z, -2.6, 2.1);
  const dx = x - target.x;
  const dy = y - target.y;
  const dz = z - target.z;
  if (dx === 0 && dy === 0 && dz === 0) return;
  target.set(x, y, z);
  controls.object.position.x += dx;
  controls.object.position.y += dy;
  controls.object.position.z += dz;
}

export interface Table3DProps {
  game: ClientGameState;
  lobby: LobbyView | null;
  viewer: Seat;
  reactions: ReactionMessage[];
  /** Local solo test mode: show both bots as local bra-outfit/physics avatars. */
  soloBots?: boolean;
  /** Called when the local 3D hand requests a discard. Return false on immediate rejection. */
  onDiscard?: (tile: TileKind) => boolean | void;
  /** Disable local-hand interaction (for example while offline). */
  handDisabled?: boolean;
}

type Vec2 = [number, number];

/** Local frame for a relative seat: u points outward from the table centre, t is tangent. */
function seatFrame(rel: number): { u: Vec2; t: Vec2; angle: number } {
  const angle = (rel * TWO_PI) / 3;
  return {
    angle,
    u: [Math.sin(angle), Math.cos(angle)],
    t: [Math.cos(angle), -Math.sin(angle)],
  };
}

function localToWorld(frame: { u: Vec2; t: Vec2 }, radial: number, tangent: number): [number, number] {
  return [
    frame.u[0] * radial + frame.t[0] * tangent,
    frame.u[1] * radial + frame.t[1] * tangent,
  ];
}

/**
 * The viewer-relative seat frame puts the local player at +Z. Keep the camera
 * on that same axis so every player gets the same seated point of view.
 */
function CameraSetup() {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const portrait = size.width < size.height;
    camera.position.set(0, 4.7, 6.1);
    camera.fov = portrait ? 55 : 48;
    camera.lookAt(0, 0.7, -0.2);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height]);
  return null;
}

function TurnRing({ position, color = "#c9a227", reducedMotion }: { position: [number, number]; color?: string; reducedMotion: boolean }) {
  const mesh = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (!mesh.current || reducedMotion) return;
    const pulse = 1 + Math.sin(state.clock.elapsedTime * 3.2) * 0.05;
    mesh.current.scale.set(pulse, pulse, 1);
  });
  return (
    <mesh ref={mesh} position={[position[0], TABLE_TOP + 0.005, position[1]]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.46, 0.56, 36]} />
      <meshBasicMaterial color={color} transparent opacity={0.9} side={THREE.DoubleSide} />
    </mesh>
  );
}

function WallTiles({ remaining }: { remaining: number }) {
  const positions = useMemo(() => {
    // Border cells of a 6 x 6 square, stacked in two layers: up to 40 tiles.
    const cells: Array<[number, number]> = [];
    for (let z = 0; z < 6; z++) {
      for (let x = 0; x < 6; x++) {
        if (x === 0 || x === 5 || z === 0 || z === 5) cells.push([x, z]);
      }
    }
    const count = Math.min(40, Math.max(0, Math.ceil(remaining / 2)));
    const out: Array<[number, number, number]> = [];
    for (let i = 0; i < count; i++) {
      const cell = cells[i % cells.length];
      const layer = Math.floor(i / cells.length);
      const step = 0.36;
      const x = (cell[0] - 2.5) * step;
      const z = (cell[1] - 2.5) * step;
      out.push([x, TABLE_TOP + layer * 0.07, z]);
    }
    return out;
  }, [remaining]);

  return (
    <group>
      {positions.map((pos, index) => (
        <TableTile key={index} position={pos} width={0.3} depth={0.4} faceDown />
      ))}
    </group>
  );
}

function MeldRow({
  melds,
  frame,
}: {
  melds: Meld[];
  frame: { u: Vec2; t: Vec2; angle: number };
}) {
  const placed = useMemo(() => {
    const out: Array<{ tile: TileKind; pos: [number, number, number]; down: boolean }> = [];
    if (melds.length === 0) return out;
    const step = 0.33;
    const meldGap = 0.22;
    let cursor = -1.28;
    for (const meld of melds) {
      const tiles = meld.tiles;
      for (let i = 0; i < tiles.length; i++) {
        const tangent = cursor + i * step;
        const [x, z] = localToWorld(frame, 2.86, tangent);
        out.push({
          tile: tiles[i],
          pos: [x, TABLE_TOP, z],
          down: false,
        });
      }
      cursor += tiles.length * step + meldGap;
    }
    return out;
  }, [melds, frame]);

  return (
    <group>
      {placed.map((item, index) => (
        <TableTile
          key={index}
          kind={item.tile}
          position={item.pos}
          rotationY={frame.angle}
          width={0.31}
          depth={0.43}
          faceDown={item.down}
        />
      ))}
    </group>
  );
}

function DiscardPile({
  discards,
  frame,
  highlightLast,
}: {
  discards: TileKind[];
  frame: { u: Vec2; t: Vec2; angle: number };
  highlightLast: boolean;
}) {
  return (
    <group>
      {discards.map((tile, index) => {
        const col = index % 8;
        const row = Math.floor(index / 8);
        const tangent = (col - 3.5) * 0.45;
        const radial = 2.18 - row * 0.5;
        const [x, z] = localToWorld(frame, radial, tangent);
        return (
          <TableTile
            key={index}
            kind={tile}
            position={[x, TABLE_TOP, z]}
            rotationY={frame.angle}
            width={0.42}
            depth={0.58}
            lifted={highlightLast && index === discards.length - 1}
          />
        );
      })}
    </group>
  );
}

function Scene({
  game,
  lobby,
  viewer,
  reactions,
  soloBots,
  onDiscard,
  handDisabled,
}: {
  game: ClientGameState;
  lobby: LobbyView | null;
  viewer: Seat;
  reactions: ReactionMessage[];
  soloBots: boolean;
  onDiscard?: (tile: TileKind) => boolean | void;
  handDisabled?: boolean;
}) {
  const settings = useGameStore((state) => state.settings);
  const profile = useGameStore((state) => state.profile);
  const reducedMotion = settings.reducedMotion;
  const physics = useMemo(
    () => ({
      enabled: settings.adultConfirmed && settings.adultPhysics && !settings.reducedMotion,
      condition: settings.physicsCondition,
      softness: settings.physicsSoftness,
      damping: settings.physicsDamping,
    }),
    [settings.adultConfirmed, settings.adultPhysics, settings.reducedMotion, settings.physicsCondition, settings.physicsSoftness, settings.physicsDamping],
  );

  const recentReactionBySeat = useMemo(() => {
    const map = new Map<Seat, number>();
    const now = Date.now();
    for (const reaction of reactions) {
      if (now - reaction.ts < 900) map.set(reaction.seat, reaction.ts);
    }
    return map;
  }, [reactions]);

  const seats: Seat[] = [0, 1, 2];
  const winnerSeat = game.phase === "ROUND_COMPLETED" && game.result?.outcome === "WIN" ? game.result.winnerSeat : undefined;

  return (
    <>
      <CameraSetup />
      <color attach="background" args={["#12201d"]} />
      <ambientLight intensity={0.38} />
      <hemisphereLight args={["#fff3dd", "#173f3a", 0.7]} />
      <directionalLight position={[-3.8, 9, 6]} intensity={1.75} color="#fff2dd" />
      <directionalLight position={[5, 4.5, 2]} intensity={0.6} color="#b9ddd5" />
      <directionalLight position={[0, 4.5, -5.5]} intensity={0.55} color="#f3d6b8" />

      {/* Table */}
      <mesh position={[0, -0.06, 0]}>
        <cylinderGeometry args={[3.42, 3.42, 0.26, 48]} />
        <meshStandardMaterial color="#4b382b" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.04, 0]}>
        <cylinderGeometry args={[TABLE_RADIUS, TABLE_RADIUS, 0.1, 48]} />
        <meshStandardMaterial color="#1f5a52" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.092, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[3.02, 3.08, 48]} />
        <meshBasicMaterial color="#3d8a7e" transparent opacity={0.7} />
      </mesh>

      <WallTiles remaining={game.wallRemaining} />

      {/* Discards and melds per seat, in relative positions */}
      {seats.map((seat) => {
        const rel = relativeSeat(viewer, seat);
        const frame = seatFrame(rel);
        const player = game.players[seat];
        if (!player) return null;
        return (
          <group key={seat}>
            <DiscardPile
              discards={player.discards}
              frame={frame}
              highlightLast={Boolean(game.lastDiscard && game.lastDiscard.seat === seat)}
            />
            <MeldRow melds={player.melds} frame={frame} />
            {seat !== viewer ? (
              <OpponentHandBacks handCount={player.handCount} frameAngle={frame.angle} />
            ) : null}
          </group>
        );
      })}

      {/* Local concealed hand on the near table edge. */}
      <ConcealedHand3D
        handNumber={game.handNumber}
        tiles={sortedHand(game, viewer)}
        canDiscard={
          !handDisabled &&
          game.phase === "AWAITING_DISCARD" &&
          game.turnSeat === viewer &&
          Boolean(game.selfActions?.mustDiscard)
        }
        forbidden={game.selfActions?.forbiddenDiscards ?? []}
        onDiscard={onDiscard}
      />

      {/* Opponent avatars. The viewer is the camera in the seat perspective,
          so drawing their own avatar would block their own cards and discard pile. */}
      {seats.filter((seat) => seat !== viewer).map((seat) => {
        const rel = relativeSeat(viewer, seat);
        const frame = seatFrame(rel);
        const member = lobby?.seats?.[seat] ?? null;
        const avatar: AvatarConfig =
          member?.avatar ??
          (soloBots ? { ...profile.avatar, model: "Female_Adult_08" } : { ...profile.avatar });
        const [x, z] = localToWorld(frame, 3.72, 0);
        // Every avatar faces inward toward the table, including the viewer.
        const connected = member?.connected ?? true;

        let clip: AvatarClipId = "idle";
        if (!reducedMotion) {
          if (reactionBySeatHas(recentReactionBySeat, seat)) clip = "react";
          else if (game.phase === "ROUND_COMPLETED") {
            if (winnerSeat === seat) clip = "win";
            else if (winnerSeat !== undefined) clip = "lose";
          } else if (game.phase === "AWAITING_DISCARD" && game.turnSeat === seat) {
            clip = "thinking";
          }
        }

        return (
          <group key={seat}>
            <group position={[x, 0, z]} rotation={[0, frame.angle + Math.PI, 0]} visible={connected}>
              <Avatar3D
                avatar={avatar}
                clip={clip}
                physics={soloBots ? { ...physics, condition: "bra" } : undefined}
                reducedMotion={reducedMotion}
                seed={seat * 1.7}
                detail={settings.quality}
              />
            </group>
            {(game.phase === "AWAITING_DISCARD" && game.turnSeat === seat) || winnerSeat === seat ? (
              <TurnRing
                position={[x, z]}
                color={winnerSeat === seat ? "#e6c85a" : "#c9a227"}
                reducedMotion={reducedMotion}
              />
            ) : null}
          </group>
        );
      })}
    </>
  );
}

function reactionBySeatHas(map: Map<Seat, number>, seat: Seat): boolean {
  return map.has(seat);
}

export default function Table3D({
  game,
  lobby,
  viewer,
  reactions,
  soloBots = false,
  onDiscard,
  handDisabled = false,
}: Table3DProps) {
  const settings = useGameStore((state) => state.settings);
  const dpr: number | [number, number] = settings.quality === "low" ? 1 : [1, 2];
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const attachControls = useCallback((controls: ComponentRef<typeof OrbitControls> | null) => {
    controlsRef.current = controls;
    if (!controls) return;
    const c = controls as unknown as {
      touches?: { ONE?: number; TWO?: number };
      mouseButtons?: { LEFT?: number; MIDDLE?: number; RIGHT?: number };
    };
    // Map-style navigation: one-finger/left-drag pans, pinch/wheel zooms.
    if (c.touches) {
      c.touches.ONE = THREE.TOUCH.PAN;
      c.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    }
    if (c.mouseButtons) {
      c.mouseButtons.LEFT = THREE.MOUSE.PAN;
      c.mouseButtons.RIGHT = THREE.MOUSE.PAN;
    }
  }, []);

  return (
    <div className="h-full w-full" aria-label="3D mahjong table">
      <Canvas
        dpr={dpr}
        gl={{
          antialias: settings.quality !== "low",
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
        camera={{ position: [0, 4.7, 6.1], fov: 48, near: 0.1, far: 60 }}
        style={{ touchAction: "none" }}
      >
        <Scene
          game={game}
          lobby={lobby}
          viewer={viewer}
          reactions={reactions}
          soloBots={soloBots}
          onDiscard={onDiscard}
          handDisabled={handDisabled}
        />
        <OrbitControls
          ref={attachControls}
          makeDefault
          target={TABLE_CAMERA_TARGET}
          enableRotate={false}
          enablePan
          screenSpacePanning
          enableZoom
          zoomSpeed={0.85}
          panSpeed={0.85}
          enableDamping
          dampingFactor={0.1}
          minDistance={1.4}
          maxDistance={10}
          onChange={() => clampViewTarget(controlsRef.current)}
        />
      </Canvas>
    </div>
  );
}
