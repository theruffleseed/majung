"use client";

import { useCallback, useEffect, useMemo, useRef, type ComponentRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { ClientGameState, LobbyView, ReactionMessage, Seat, TileKind } from "@maju-ng/shared-types";
import type { Meld } from "@maju-ng/mahjong-engine";
import type { AvatarConfig } from "@maju-ng/shared-types";
import { relativeSeat, sortedHand } from "@/lib/gameText";
import { useGameStore } from "@/lib/store";
import { Avatar3D } from "./Avatar3D";
import { ConcealedHand3D, OpponentHandBacks } from "./TableHand3D";
import { TableSequence } from "./TableSequence3D";
import { TableTile } from "./TableTile3D";
import { MahjongTable, SoftShadow, TableChair, TableFloor } from "./TableFurniture3D";
import { TABLE_SURFACE_Y } from "@/lib/hand3d";
import {
  AVATAR_DISTANCE,
  AVATAR_SCALE,
  DISCARD_COLUMNS,
  DISCARD_COLUMN_STEP,
  DISCARD_ROW_STEP,
  DISCARD_START_RADIAL,
  DISCARD_TILE_DEPTH,
  DISCARD_TILE_WIDTH,
  HAND_TILE_HEIGHT,
  MELD_ROW_RADIAL,
  MELD_TILE_DEPTH,
  MELD_TILE_WIDTH,
  TABLE_LAYOUT_SCALE,
  localToWorld,
  seatFrame,
} from "@/lib/tableLayout";
import { avatarClipForSeat } from "@/lib/presentation";
import type { AvatarPerformanceCue } from "@/lib/avatarReactions";

const TABLE_TOP = TABLE_SURFACE_Y;
const TABLE_CAMERA_TARGET: [number, number, number] = [0, 0.82, -0.08];
const CAMERA_POSITION: [number, number, number] = [0, 2.05, 3.0];
const EMPTY_PERFORMANCES: ReadonlyMap<Seat, AvatarPerformanceCue> = new Map();

function clampViewTarget(controls: ComponentRef<typeof OrbitControls> | null): void {
  if (!controls) return;
  const target = controls.target;
  const x = THREE.MathUtils.clamp(target.x, -2.1, 2.1);
  const y = THREE.MathUtils.clamp(target.y, 0, 2.2);
  const z = THREE.MathUtils.clamp(target.z, -1.7, 1.7);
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
  /** Increment on reconnect so sequence animations are not replayed. */
  sequenceResetKey?: number;
  /** Expressive reaction cues resolved by the parent screen (active in both 3D and 2D). */
  performances?: ReadonlyMap<Seat, AvatarPerformanceCue>;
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
    const aspect = size.height > 0 ? size.width / size.height : 1;
    const target = TABLE_CAMERA_TARGET;
    // Seated eye-level camera; pull back modestly on narrow/portrait canvases so both seated
    // opponents and the whole table stay framed without excessive empty space.
    const pullBack = aspect < 1.05 ? Math.min(1.45, 1.05 / aspect) : 1;
    camera.position.set(
      target[0] + (CAMERA_POSITION[0] - target[0]) * pullBack,
      target[1] + (CAMERA_POSITION[1] - target[1]) * pullBack,
      target[2] + (CAMERA_POSITION[2] - target[2]) * pullBack,
    );
    camera.fov = portrait ? 53 : 45;
    camera.lookAt(...target);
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
    <mesh ref={mesh} position={[position[0], 0.012, position[1]]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.62, 0.74, 36]} />
      <meshBasicMaterial color={color} transparent opacity={0.9} side={THREE.DoubleSide} />
    </mesh>
  );
}

function MeldRow({
  melds,
  frame,
}: {
  melds: Meld[];
  frame: ReturnType<typeof seatFrame>;
}) {
  const placed = useMemo(() => {
    const out: Array<{ tile: TileKind; pos: [number, number, number]; down: boolean }> = [];
    if (melds.length === 0) return out;
    const step = MELD_TILE_WIDTH * 1.02;
    const meldGap = MELD_TILE_WIDTH * 0.55;
    const totalWidth =
      melds.reduce((sum, meld) => sum + meld.tiles.length * step, 0) +
      Math.max(0, melds.length - 1) * meldGap;
    let cursor = -totalWidth / 2 + step / 2;
    for (const meld of melds) {
      const tiles = meld.tiles;
      for (let i = 0; i < tiles.length; i++) {
        const tangent = cursor + i * step;
        const [x, z] = localToWorld(frame, MELD_ROW_RADIAL, tangent);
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
          width={MELD_TILE_WIDTH}
          depth={MELD_TILE_DEPTH}
          height={HAND_TILE_HEIGHT}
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
  frame: ReturnType<typeof seatFrame>;
  highlightLast: boolean;
}) {
  return (
    <group>
      {discards.map((tile, index) => {
        const col = index % DISCARD_COLUMNS;
        const row = Math.floor(index / DISCARD_COLUMNS);
        const tangent = (col - (DISCARD_COLUMNS - 1) / 2) * DISCARD_COLUMN_STEP;
        const radial = DISCARD_START_RADIAL - row * DISCARD_ROW_STEP;
        const [x, z] = localToWorld(frame, radial, tangent);
        return (
          <TableTile
            key={index}
            kind={tile}
            position={[x, TABLE_TOP, z]}
            rotationY={frame.angle}
            width={DISCARD_TILE_WIDTH}
            depth={DISCARD_TILE_DEPTH}
            height={HAND_TILE_HEIGHT}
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
  sequenceResetKey,
  performances,
}: {
  game: ClientGameState;
  lobby: LobbyView | null;
  viewer: Seat;
  reactions: ReactionMessage[];
  soloBots: boolean;
  onDiscard?: (tile: TileKind) => boolean | void;
  handDisabled?: boolean;
  sequenceResetKey: number;
  performances: ReadonlyMap<Seat, AvatarPerformanceCue>;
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


  const seats: Seat[] = [0, 1, 2];
  const winnerSeat = game.phase === "ROUND_COMPLETED" && game.result?.outcome === "WIN" ? game.result.winnerSeat : undefined;

  return (
    <>
      <CameraSetup />
      <color attach="background" args={["#0d1a16"]} />
      <ambientLight intensity={0.28} />
      <hemisphereLight args={["#fff2dc", "#0e211c", 0.62]} />
      <directionalLight position={[-2.5, 4.6, 3.4]} intensity={1.85} color="#fff0d6" />
      <directionalLight position={[3.2, 2.4, 2.0]} intensity={0.65} color="#b7d9d0" />
      <directionalLight position={[0, 3.0, -3.4]} intensity={0.85} color="#f6d1aa" />
      <pointLight position={[0, 2.5, 0.45]} intensity={0.5} distance={7} decay={2} color="#ffe6c0" />

      <TableFloor />
      <MahjongTable />

      <TableSequence game={game} viewer={viewer} resetKey={sequenceResetKey} />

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
              <OpponentHandBacks handCount={player.handCount} frame={frame} />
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
        const [x, z] = localToWorld(frame, AVATAR_DISTANCE, 0);
        // Every avatar faces inward toward the table, including the viewer.
        const connected = member?.connected ?? true;

        const performance = performances.get(seat);
        const clip =
          performance?.clip ??
          avatarClipForSeat({
            seat,
            phase: game.phase,
            turnSeat: game.turnSeat,
            outcome: game.result?.outcome,
            winnerSeat: game.result?.winnerSeat,
            reducedMotion: reducedMotion || !settings.avatarAnimations,
          });

        return (
          <group key={seat}>
            <SoftShadow position={[x, z]} size={1.05} opacity={0.4} />
            <group position={[x, 0, z]} rotation={[0, frame.angle + Math.PI, 0]}>
              <TableChair />
              <group scale={[AVATAR_SCALE, AVATAR_SCALE, AVATAR_SCALE]} visible={connected}>
                <Avatar3D
                  avatar={avatar}
                  clip={clip}
                  performance={performance}
                  seated
                  animationsEnabled={settings.avatarAnimations}
                  physics={soloBots ? { ...physics, condition: "bra" } : undefined}
                  reducedMotion={reducedMotion}
                  seed={seat * 1.7}
                  detail={settings.quality}
                />
              </group>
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

export default function Table3D({
  game,
  lobby,
  viewer,
  reactions,
  soloBots = false,
  onDiscard,
  handDisabled = false,
  sequenceResetKey = 0,
  performances,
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
        camera={{ position: CAMERA_POSITION, fov: 45, near: 0.05, far: 40 }}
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
          sequenceResetKey={sequenceResetKey}
          performances={performances ?? EMPTY_PERFORMANCES}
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
          minDistance={0.8}
          maxDistance={7.5}
          onChange={() => clampViewTarget(controlsRef.current)}
        />
      </Canvas>
    </div>
  );
}
