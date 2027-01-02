"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import type { TileKind } from "@maju-ng/shared-types";
import {
  HAND_DISCARD_RADIUS,
  HAND_DRAG_MAX_RADIUS,
  HAND_DRAG_PLANE_OFFSET,
  HAND_DRAG_THRESHOLD_PX,
  HAND_LIFT_DRAGGED,
  handInteractionReducer,
  initialHandInteraction,
  reconcileVisualHand,
  TABLE_SURFACE_Y,
  type ArcPlacement,
  type HandInteractionAction,
  type VisualTile,
} from "@/lib/hand3d";
import {
  HAND_ROW_RADIAL,
  HAND_TILE_DEPTH,
  HAND_TILE_HEIGHT,
  HAND_TILE_WIDTH,
  OPPONENT_HAND_RADIAL,
  OPPONENT_HAND_TILE_DEPTH,
  OPPONENT_HAND_TILE_HEIGHT,
  OPPONENT_HAND_TILE_WIDTH,
  rowPlacements,
  seatFrame,
  type SquareSeatFrame,
} from "@/lib/tableLayout";
import { playHaptic } from "@/lib/haptics";
import { playSound } from "@/lib/sound";
import { TableTile } from "./TableTile3D";

const HAND_DRAG_PLANE_Y = TABLE_SURFACE_Y + HAND_DRAG_PLANE_OFFSET;

function useVisualHand(handNumber: number, tiles: TileKind[]): VisualTile[] {
  const stateRef = useRef<{ handNumber: number; key: string; tiles: VisualTile[]; nextId: number }>({
    handNumber: -1,
    key: "",
    tiles: [],
    nextId: 1,
  });
  const key = `${handNumber}|${tiles.join(",")}`;
  if (stateRef.current.handNumber !== handNumber) {
    const previousNextId = stateRef.current.nextId;
    let counter = previousNextId;
    const visual = reconcileVisualHand([], tiles, () => `hand-tile-${counter++}`);
    stateRef.current = { handNumber, key, tiles: visual, nextId: counter };
  } else if (stateRef.current.key !== key) {
    let counter = stateRef.current.nextId;
    const visual = reconcileVisualHand(stateRef.current.tiles, tiles, () => `hand-tile-${counter++}`);
    stateRef.current = { handNumber, key, tiles: visual, nextId: counter };
  }
  return stateRef.current.tiles;
}

interface DragSession {
  pointerId: number;
  startX: number;
  startY: number;
  tileId: string;
  tile: TileKind;
  offsetX: number;
  offsetZ: number;
  moved: boolean;
  dragDistance: number;
  overTarget: boolean;
  startPlacement: ArcPlacement;
}

export interface ConcealedHand3DProps {
  handNumber: number;
  tiles: TileKind[];
  canDiscard: boolean;
  forbidden: TileKind[];
  onDiscard?: (tile: TileKind) => boolean | void;
}

/**
 * Local concealed hand on the near table edge. Supports tap-to-select,
 * tap-again-to-discard, drag-to-discard, pending lockout and rejection restore.
 */
export function ConcealedHand3D({
  handNumber,
  tiles,
  canDiscard,
  forbidden,
  onDiscard,
}: ConcealedHand3DProps) {
  const visualTiles = useVisualHand(handNumber, tiles);
  const [interaction, dispatch] = useReducer(handInteractionReducer, undefined, initialHandInteraction);
  const interactionRef = useRef(interaction);
  interactionRef.current = interaction;
  const [dragPosition, setDragPosition] = useState<{ x: number; z: number } | null>(null);
  const dragRef = useRef<DragSession | null>(null);
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestLockRef = useRef(false);
  const windowCleanupRef = useRef<(() => void) | null>(null);

  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const controls = useThree((state) => state.controls) as unknown as { enabled: boolean } | null;
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const dragPlane = useMemo(
    () => new THREE.Plane(new THREE.Vector3(0, 1, 0), -HAND_DRAG_PLANE_Y),
    [],
  );

  const placements = useMemo(
    () => rowPlacements(visualTiles.length, seatFrame(0), HAND_ROW_RADIAL, HAND_TILE_WIDTH),
    [visualTiles.length],
  );
  const placementById = useMemo(() => {
    const map = new Map<string, ArcPlacement>();
    visualTiles.forEach((entry, index) => {
      const placement = placements[index];
      if (placement) map.set(entry.id, placement);
    });
    return map;
  }, [placements, visualTiles]);

  const handKey = visualTiles.map((entry) => `${entry.id}:${entry.tile}`).join("|");

  const clearPendingTimer = useCallback(() => {
    if (pendingTimerRef.current) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
  }, []);

  const clearWindowListeners = useCallback(() => {
    windowCleanupRef.current?.();
    windowCleanupRef.current = null;
  }, []);

  useEffect(() => {
    clearPendingTimer();
    clearWindowListeners();
    requestLockRef.current = false;
    if (dragRef.current && controls) controls.enabled = true;
    dragRef.current = null;
    setDragPosition(null);
    dispatch({ type: "RESET" });
  }, [clearPendingTimer, clearWindowListeners, controls, handKey, canDiscard, handNumber]);

  useEffect(
    () => () => {
      clearPendingTimer();
      clearWindowListeners();
      if (controls) controls.enabled = true;
    },
    [clearPendingTimer, clearWindowListeners, controls],
  );

  const pointerToPlane = useCallback(
    (clientX: number, clientY: number): { x: number; z: number } | null => {
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      const hit = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(dragPlane, hit)) return null;
      const dist = Math.hypot(hit.x, hit.z);
      const maxRadius = HAND_DRAG_MAX_RADIUS;
      if (dist > maxRadius) {
        const scale = maxRadius / dist;
        hit.x *= scale;
        hit.z *= scale;
      }
      return { x: hit.x, z: hit.z };
    },
    [camera, dragPlane, gl, raycaster],
  );

  const requestDiscard = useCallback(
    (entry: VisualTile) => {
      if (requestLockRef.current) return;
      clearPendingTimer();
      requestLockRef.current = true;
      if (!onDiscard) {
        requestLockRef.current = false;
        dispatch({ type: "REJECT" });
        return;
      }
      const accepted = onDiscard(entry.tile);
      if (accepted === false) {
        requestLockRef.current = false;
        dispatch({ type: "REJECT" });
        return;
      }
      pendingTimerRef.current = setTimeout(() => {
        requestLockRef.current = false;
        dispatch({ type: "REJECT" });
        pendingTimerRef.current = null;
      }, 2500);
    },
    [clearPendingTimer, onDiscard],
  );

  const finishDrag = useCallback(() => {
    const session = dragRef.current;
    clearWindowListeners();
    if (controls) controls.enabled = true;
    if (!session) return;
    dragRef.current = null;
    setDragPosition(null);
    const entry: VisualTile = { id: session.tileId, tile: session.tile };
    if (!session.moved) {
      const wasSelected = interactionRef.current.phase === "selected" && interactionRef.current.tileId === session.tileId;
      dispatch({ type: "TAP", tileId: session.tileId, allowed: true });
      if (wasSelected) {
        playSound("discard");
        playHaptic("discard");
        requestDiscard(entry);
      } else {
        playSound("select");
        playHaptic("select");
      }
      return;
    }
    const action: HandInteractionAction = { type: "DRAG_END" };
    dispatch(action);
    if (session.dragDistance >= HAND_DRAG_THRESHOLD_PX && session.overTarget) {
      playSound("discard");
      playHaptic("discard");
      requestDiscard(entry);
    }
  }, [clearWindowListeners, controls, requestDiscard]);

  const cancelDrag = useCallback(() => {
    clearWindowListeners();
    if (controls) controls.enabled = true;
    dragRef.current = null;
    setDragPosition(null);
    dispatch({ type: "CANCEL" });
  }, [clearWindowListeners, controls]);

  const startPointer = useCallback(
    (event: ThreeEvent<PointerEvent>, entry: VisualTile, blocked: boolean) => {
      if (blocked || requestLockRef.current || interactionRef.current.phase === "pending") return;
      event.stopPropagation();
      const native = event.nativeEvent;
      const placement = placementById.get(entry.id) ?? { x: 0, z: HAND_ROW_RADIAL, rotationY: 0 };
      const hit = pointerToPlane(native.clientX, native.clientY);
      if (controls) controls.enabled = false;
      dragRef.current = {
        pointerId: native.pointerId,
        startX: native.clientX,
        startY: native.clientY,
        tileId: entry.id,
        tile: entry.tile,
        offsetX: hit ? placement.x - hit.x : 0,
        offsetZ: hit ? placement.z - hit.z : 0,
        moved: false,
        dragDistance: 0,
        overTarget: false,
        startPlacement: placement,
      };

      const onMove = (moveEvent: PointerEvent) => {
        const session = dragRef.current;
        if (!session || moveEvent.pointerId !== session.pointerId) return;
        const distance = Math.hypot(moveEvent.clientX - session.startX, moveEvent.clientY - session.startY);
        if (!session.moved && distance > HAND_DRAG_THRESHOLD_PX) {
          session.moved = true;
          dispatch({ type: "DRAG_START", tileId: session.tileId, allowed: true });
          playSound("select");
          playHaptic("select");
        }
        if (!session.moved) return;
        const point = pointerToPlane(moveEvent.clientX, moveEvent.clientY);
        if (!point) return;
        const x = point.x + session.offsetX;
        const z = point.z + session.offsetZ;
        const overTarget = Math.hypot(x, z) <= HAND_DISCARD_RADIUS;
        session.dragDistance = distance;
        session.overTarget = overTarget;
        setDragPosition({ x, z });
        dispatch({ type: "DRAG_MOVE", dragDistance: distance, overTarget });
      };
      const onUp = (upEvent: PointerEvent) => {
        if (!dragRef.current || upEvent.pointerId !== dragRef.current.pointerId) return;
        finishDrag();
      };
      const onCancel = (cancelEvent: PointerEvent) => {
        if (!dragRef.current || cancelEvent.pointerId !== dragRef.current.pointerId) return;
        cancelDrag();
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      windowCleanupRef.current = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      };
    },
    [cancelDrag, controls, finishDrag, placementById, pointerToPlane],
  );

  const isDragging = interaction.phase === "dragging";
  const activeTileId = interaction.phase === "selected" || interaction.phase === "pending" ? interaction.tileId : null;

  return (
    <group>
      {isDragging ? (
        <mesh position={[0, TABLE_SURFACE_Y + 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[HAND_DISCARD_RADIUS * 0.88, HAND_DISCARD_RADIUS, 48]} />
          <meshBasicMaterial color={interaction.overTarget ? "#e6c85a" : "#3d8a7e"} transparent opacity={0.55} side={THREE.DoubleSide} />
        </mesh>
      ) : null}
      {visualTiles.map((entry, index) => {
        const placement = placements[index];
        if (!placement) return null;
        const selected = activeTileId === entry.id || (isDragging && interaction.tileId === entry.id);
        const dragged = isDragging && interaction.tileId === entry.id;
        const blocked = !canDiscard || forbidden.includes(entry.tile);
        const x = dragged && dragPosition ? dragPosition.x : placement.x;
        const z = dragged && dragPosition ? dragPosition.z : placement.z;
        const y = TABLE_SURFACE_Y + (dragged ? HAND_LIFT_DRAGGED : 0);
        const dimmed = blocked || (interaction.phase !== "idle" && !selected);
        return (
          <group
            key={entry.id}
            position={[x, y, z]}
            rotation={[0, placement.rotationY, 0]}
            onPointerDown={(event) => startPointer(event, entry, blocked)}
          >
            <TableTile
              kind={entry.tile}
              position={[0, 0, 0]}
              width={HAND_TILE_WIDTH}
              depth={HAND_TILE_DEPTH}
              height={HAND_TILE_HEIGHT}
              orientation={dragged ? "flat" : "upright"}
              lifted={selected && !dragged}
              dimmed={dimmed}
              selected={selected && !blocked}
            />
          </group>
        );
      })}
    </group>
  );
}

/** Opponent concealed hands use public hand counts only (never tile kinds). */
export function OpponentHandBacks({
  handCount,
  frame,
}: {
  handCount: number;
  frame: SquareSeatFrame;
}) {
  const placements = useMemo(
    () => rowPlacements(handCount, frame, OPPONENT_HAND_RADIAL, OPPONENT_HAND_TILE_WIDTH),
    [handCount, frame],
  );
  if (handCount <= 0) return null;
  return (
    <group>
      {placements.map((placement, index) => (
        <TableTile
          key={index}
          position={[placement.x, TABLE_SURFACE_Y, placement.z]}
          rotationY={placement.rotationY}
          width={OPPONENT_HAND_TILE_WIDTH}
          depth={OPPONENT_HAND_TILE_DEPTH}
          height={OPPONENT_HAND_TILE_HEIGHT}
          orientation="upright"
          faceDown
        />
      ))}
    </group>
  );
}
