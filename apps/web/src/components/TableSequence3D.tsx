"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { ClientGameState, Seat } from "@maju-ng/shared-types";
import { TABLE_SURFACE_Y } from "@/lib/hand3d";
import {
  TABLE_LAYOUT_SCALE,
  WALL_LAYER_OFFSET,
  WALL_MARKER_RADIUS,
  WALL_TILE_DEPTH,
  WALL_TILE_HEIGHT,
  WALL_TILE_WIDTH,
} from "@/lib/tableLayout";
import {
  reconcileSequence,
  WALL_CAPACITY,
  WALL_SLOTS,
  wallSlotPosition,
  type SequenceState,
  type TableAnimation,
} from "@/lib/tableSequence";
import { TableTile } from "./TableTile3D";

function WallMarker({ position, color }: { position: [number, number, number]; color: string }) {
  return (
    <mesh position={[position[0], TABLE_SURFACE_Y + 0.006, position[2]]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[WALL_MARKER_RADIUS * 0.8, WALL_MARKER_RADIUS, 24]} />
      <meshBasicMaterial color={color} transparent opacity={0.9} side={THREE.DoubleSide} />
    </mesh>
  );
}

function TableWall({ headRemoved, tailRemoved }: { headRemoved: number; tailRemoved: number }) {
  const first = Math.max(0, Math.min(WALL_CAPACITY, headRemoved));
  const last = Math.max(first, WALL_CAPACITY - Math.max(0, Math.min(WALL_CAPACITY, tailRemoved)));
  const slots = WALL_SLOTS.slice(first, last);
  return (
    <group>
      {slots.map((slot) => (
        <TableTile
          key={slot.index}
          position={[slot.x, TABLE_SURFACE_Y + slot.layer * WALL_LAYER_OFFSET, slot.z]}
          width={WALL_TILE_WIDTH}
          depth={WALL_TILE_DEPTH}
          height={WALL_TILE_HEIGHT}
          faceDown
        />
      ))}
      {first < last ? <WallMarker position={wallSlotPosition(first)} color="#c9a227" /> : null}
      {first < last ? <WallMarker position={wallSlotPosition(last - 1)} color="#3d9a8c" /> : null}
    </group>
  );
}

function ghostTransform(animation: TableAnimation, index: number, t: number) {
  const count = animation.tiles?.length ?? 1;
  const [sx, sy, sz] = animation.start;
  const [ex, ey, ez] = animation.end;
  const dx = ex - sx;
  const dz = ez - sz;
  const length = Math.hypot(dx, dz) || 1;
  const perpX = -dz / length;
  const perpZ = dx / length;
  const spread = animation.kind === "meld" ? 0.24 * TABLE_LAYOUT_SCALE : 0;
  const offset = (index - (count - 1) / 2) * spread;
  const x = sx + dx * t + perpX * offset;
  const z = sz + dz * t + perpZ * offset;
  const y = sy + (ey - sy) * t + Math.sin(Math.PI * t) * animation.arc;
  const scale = t < 0.85 ? 1 : Math.max(0.25, 1 - ((t - 0.85) / 0.15) * 0.55);
  return { x, y, z, scale, rotationY: (1 - t) * 0.9 };
}

/** Explicit 3D wall layout plus ordered, event-driven transition ghosts. */
export function TableSequence({
  game,
  viewer,
  resetKey = 0,
}: {
  game: ClientGameState;
  viewer: Seat;
  resetKey?: number;
}) {
  const seqRef = useRef<SequenceState | null>(null);
  const queueRef = useRef<TableAnimation[]>([]);
  const activeRef = useRef<TableAnimation | null>(null);
  const elapsedRef = useRef(0);
  const ghostRefs = useRef<Array<THREE.Group | null>>([]);
  const resetKeyRef = useRef(resetKey);
  const [active, setActive] = useState<TableAnimation | null>(null);
  const [wall, setWall] = useState(() => {
    const rec = reconcileSequence(null, {
      handNumber: game.handNumber,
      wallRemaining: game.wallRemaining,
      events: game.recentEvents,
      viewer,
      discardCounts: game.players.map((player) => player.discards.length) as [number, number, number],
    });
    seqRef.current = rec.state;
    return { headRemoved: rec.state.headRemoved, tailRemoved: rec.state.tailRemoved };
  });

  const beginNext = useCallback(() => {
    const next = queueRef.current.shift() ?? null;
    activeRef.current = next;
    elapsedRef.current = 0;
    ghostRefs.current = [];
    setActive(next);
  }, []);

  useEffect(() => {
    const input = {
      handNumber: game.handNumber,
      wallRemaining: game.wallRemaining,
      events: game.recentEvents,
      viewer,
      discardCounts: game.players.map((player) => player.discards.length) as [number, number, number],
    };
    if (resetKeyRef.current !== resetKey) {
      resetKeyRef.current = resetKey;
      const rec = reconcileSequence(null, input);
      seqRef.current = rec.state;
      queueRef.current = [];
      activeRef.current = null;
      elapsedRef.current = 0;
      setActive(null);
      setWall({ headRemoved: rec.state.headRemoved, tailRemoved: rec.state.tailRemoved });
      return;
    }
    const rec = reconcileSequence(seqRef.current, input);
    seqRef.current = rec.state;
    setWall((prev) =>
      prev.headRemoved === rec.state.headRemoved && prev.tailRemoved === rec.state.tailRemoved
        ? prev
        : { headRemoved: rec.state.headRemoved, tailRemoved: rec.state.tailRemoved },
    );
    if (rec.animations.length > 0) {
      queueRef.current.push(...rec.animations);
      if (!activeRef.current) beginNext();
    }
  }, [game, viewer, resetKey, beginNext]);

  useFrame((_state, delta) => {
    if (!activeRef.current) {
      if (queueRef.current.length > 0) beginNext();
      return;
    }
    const animation = activeRef.current;
    elapsedRef.current += delta * 1000;
    const t = Math.min(1, elapsedRef.current / animation.durationMs);
    const count = animation.tiles?.length ?? 1;
    for (let index = 0; index < count; index++) {
      const mesh = ghostRefs.current[index];
      if (!mesh) continue;
      const transform = ghostTransform(animation, index, t);
      mesh.visible = true;
      mesh.position.set(transform.x, transform.y, transform.z);
      mesh.rotation.y = transform.rotationY;
      mesh.scale.setScalar(transform.scale);
    }
    if (t >= 1) {
      activeRef.current = null;
      if (queueRef.current.length > 0) beginNext();
      else setActive(null);
    }
  });

  return (
    <group>
      <TableWall headRemoved={wall.headRemoved} tailRemoved={wall.tailRemoved} />
      {active
        ? (active.tiles ?? [active.tile]).map((tile, index) => {
            const transform = ghostTransform(active, index, 0);
            return (
              <group
                key={`${active.id}-${index}`}
                ref={(element) => {
                  ghostRefs.current[index] = element;
                }}
                position={[transform.x, transform.y, transform.z]}
                visible={false}
              >
                <TableTile
                  kind={tile}
                  position={[0, 0, 0]}
                  width={(active.kind === "meld" ? 0.26 : 0.3) * TABLE_LAYOUT_SCALE}
                  depth={(active.kind === "meld" ? 0.36 : 0.4) * TABLE_LAYOUT_SCALE}
                  height={WALL_TILE_HEIGHT}
                  faceDown={active.faceDown}
                />
              </group>
            );
          })
        : null}
    </group>
  );
}
