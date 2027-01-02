import type { TileKind } from "@maju-ng/shared-types";
import { TABLE_HALF, TABLE_LAYOUT_SCALE, TABLE_SURFACE_Y } from "./tableLayout";

export { TABLE_SURFACE_Y };
export const HAND_DRAG_THRESHOLD_PX = 8;
export const HAND_DISCARD_RADIUS = TABLE_HALF * 0.96;
export const HAND_DRAG_MAX_RADIUS = TABLE_HALF + 0.15 * (TABLE_LAYOUT_SCALE * 2.45);
export const HAND_LIFT_DRAGGED = 0.2 * TABLE_LAYOUT_SCALE;
export const HAND_LIFT_SELECTED = 0.1 * TABLE_LAYOUT_SCALE;
export const HAND_DRAG_PLANE_OFFSET = 0.12 * TABLE_LAYOUT_SCALE * 1.6;

export interface VisualTile {
  id: string;
  tile: TileKind;
}

/**
 * Reconcile authoritative hand tiles with client-only visual IDs. Existing
 * IDs stay attached to matching tile kinds across sorting/re-renders/draws;
 * newly drawn copies get new IDs. IDs never leave the client.
 */
export function reconcileVisualHand(
  previous: readonly VisualTile[],
  nextTiles: readonly TileKind[],
  makeId: () => string,
): VisualTile[] {
  const queues = new Map<TileKind, string[]>();
  for (const entry of previous) {
    const ids = queues.get(entry.tile);
    if (ids) ids.push(entry.id);
    else queues.set(entry.tile, [entry.id]);
  }
  return nextTiles.map((tile) => {
    const ids = queues.get(tile);
    const id = ids && ids.length > 0 ? ids.shift()! : makeId();
    return { id, tile };
  });
}

export type HandInteractionPhase = "idle" | "selected" | "dragging" | "pending";

export interface HandInteractionState {
  phase: HandInteractionPhase;
  tileId: string | null;
  dragDistance: number;
  overTarget: boolean;
}

export type HandInteractionAction =
  | { type: "TAP"; tileId: string; allowed: boolean }
  | { type: "DRAG_START"; tileId: string; allowed: boolean }
  | { type: "DRAG_MOVE"; dragDistance: number; overTarget: boolean }
  | { type: "DRAG_END" }
  | { type: "REJECT" }
  | { type: "CANCEL" }
  | { type: "ACCEPT" }
  | { type: "RESET" };

export function initialHandInteraction(): HandInteractionState {
  return { phase: "idle", tileId: null, dragDistance: 0, overTarget: false };
}

/** Pure state machine shared by the 3D tile hand and its unit tests. */
export function handInteractionReducer(
  state: HandInteractionState,
  action: HandInteractionAction,
): HandInteractionState {
  switch (action.type) {
    case "TAP": {
      if (!action.allowed || state.phase === "pending" || state.phase === "dragging") return state;
      if (state.phase === "selected" && state.tileId === action.tileId) {
        return { phase: "pending", tileId: action.tileId, dragDistance: 0, overTarget: false };
      }
      return { phase: "selected", tileId: action.tileId, dragDistance: 0, overTarget: false };
    }
    case "DRAG_START": {
      if (!action.allowed || state.phase === "pending" || state.phase === "dragging") return state;
      return { phase: "dragging", tileId: action.tileId, dragDistance: 0, overTarget: false };
    }
    case "DRAG_MOVE": {
      if (state.phase !== "dragging") return state;
      return { ...state, dragDistance: action.dragDistance, overTarget: action.overTarget };
    }
    case "DRAG_END": {
      if (state.phase !== "dragging") return state;
      if (state.dragDistance >= HAND_DRAG_THRESHOLD_PX && state.overTarget) {
        return { phase: "pending", tileId: state.tileId, dragDistance: 0, overTarget: false };
      }
      return { phase: "selected", tileId: state.tileId, dragDistance: 0, overTarget: false };
    }
    case "REJECT":
    case "CANCEL": {
      if (state.phase === "pending" || state.phase === "dragging") {
        return { phase: "selected", tileId: state.tileId, dragDistance: 0, overTarget: false };
      }
      if (state.phase === "selected" && action.type === "CANCEL") {
        return initialHandInteraction();
      }
      return state;
    }
    case "ACCEPT":
    case "RESET":
      return initialHandInteraction();
  }
}

export interface ArcPlacement {
  x: number;
  z: number;
  rotationY: number;
}

/** Legacy circular placement helper (kept for tests/tools; the live table uses straight square rows). */
export function arcPlacements(
  count: number,
  frameAngle: number,
  radius: number,
  tileWidth: number,
): ArcPlacement[] {
  if (count <= 0) return [];
  const stepAngle = Math.max(0.09, (tileWidth / radius) * 1.15);
  return Array.from({ length: count }, (_, index) => {
    const delta = (index - (count - 1) / 2) * stepAngle;
    const angle = frameAngle + delta;
    return {
      x: Math.sin(angle) * radius,
      z: Math.cos(angle) * radius,
      rotationY: angle,
    };
  });
}
