import type { GameEvent, Seat, TileKind } from "@maju-ng/mahjong-engine";
import { relativeSeat } from "./gameText";
import { TABLE_SURFACE_Y } from "./hand3d";
import {
  TABLE_LAYOUT_SCALE,
  WALL_ANIMATION_ARC,
  WALL_ANIMATION_ARC_MELD,
  WALL_ANIMATION_ARC_SMALL,
  WALL_CELL_STEP,
  WALL_LAYER_OFFSET,
} from "./tableLayout";
import {
  BONUS_RADIAL,
  BONUS_TANGENT,
  DISCARD_COLUMN_STEP,
  DISCARD_COLUMNS,
  DISCARD_ROW_STEP,
  DISCARD_START_RADIAL,
  HAND_ROW_RADIAL,
  MELD_ROW_RADIAL,
  localToWorld as squareLocalToWorld,
  seatFrame as squareSeatFrame,
  type SquareSeatFrame,
} from "./tableLayout";

export const WALL_CAPACITY = 40;

export interface WallSlot {
  index: number;
  x: number;
  z: number;
  layer: number;
  /** Tiles on left/right wall runs are rotated so their long axis is radial. */
  rotationY: number;
}

function buildWallSlots(): WallSlot[] {
  // Three-player wall after the deal has at most 40 remaining tiles: twenty
  // stacks (two tiles high) on an explicit 6x6 border path, ordered from the
  // normal draw head to the tail-replacement end.
  const cells: Array<[number, number]> = [];
  for (let z = 0; z < 6; z++) {
    for (let x = 0; x < 6; x++) {
      if (x === 0 || x === 5 || z === 0 || z === 5) cells.push([x, z]);
    }
  }
  const slots: WallSlot[] = [];
  for (const [cx, cz] of cells) {
    for (let layer = 0; layer < 2; layer++) {
      slots.push({
        index: slots.length,
        x: (cx - 2.5) * WALL_CELL_STEP,
        z: (cz - 2.5) * WALL_CELL_STEP,
        layer,
        rotationY: cz === 0 || cz === 5 ? 0 : Math.PI / 2,
      });
    }
  }
  return slots;
}

export const WALL_SLOTS: readonly WallSlot[] = buildWallSlots();

export function wallSlotPosition(index: number): [number, number, number] {
  const slot = WALL_SLOTS[Math.max(0, Math.min(WALL_SLOTS.length - 1, index))]!;
  return [slot.x, TABLE_SURFACE_Y + slot.layer * WALL_LAYER_OFFSET, slot.z];
}

export type GlobalSeatFrame = SquareSeatFrame;

export function seatFrame(rel: number): GlobalSeatFrame {
  return squareSeatFrame(rel);
}

export function localToWorld(frame: GlobalSeatFrame, radial: number, tangent: number): [number, number] {
  return squareLocalToWorld(frame, radial, tangent);
}

function seatAnchor(rel: number, radial: number, tangent: number, y: number): [number, number, number] {
  const [x, z] = localToWorld(seatFrame(rel), radial, tangent);
  return [x, y, z];
}

export function handAnchor(rel: number): [number, number, number] {
  return seatAnchor(rel, HAND_ROW_RADIAL, 0, TABLE_SURFACE_Y + 0.35 * TABLE_LAYOUT_SCALE);
}

export function meldAnchor(rel: number): [number, number, number] {
  return seatAnchor(rel, MELD_ROW_RADIAL, 0, TABLE_SURFACE_Y + 0.25 * TABLE_LAYOUT_SCALE);
}

export function bonusAnchor(rel: number): [number, number, number] {
  return seatAnchor(rel, BONUS_RADIAL, BONUS_TANGENT, TABLE_SURFACE_Y + 0.45 * TABLE_LAYOUT_SCALE);
}

export function discardSlotPosition(rel: number, discardIndex: number): [number, number, number] {
  const index = Math.max(0, discardIndex);
  const col = index % DISCARD_COLUMNS;
  const row = Math.floor(index / DISCARD_COLUMNS);
  const tangent = (col - (DISCARD_COLUMNS - 1) / 2) * DISCARD_COLUMN_STEP;
  const radial = DISCARD_START_RADIAL - row * DISCARD_ROW_STEP;
  return seatAnchor(rel, radial, tangent, TABLE_SURFACE_Y);
}

export type TableAnimationKind = "draw" | "replacement" | "discard" | "bonus" | "meld" | "claim";

export interface TableAnimation {
  id: string;
  seq: number;
  kind: TableAnimationKind;
  seat: Seat;
  tile?: TileKind;
  tiles?: TileKind[];
  faceDown: boolean;
  claimed?: boolean;
  start: [number, number, number];
  end: [number, number, number];
  durationMs: number;
  arc: number;
}

export interface SequenceState {
  handNumber: number;
  lastSeq: number;
  headRemoved: number;
  tailRemoved: number;
}

export interface SequenceInput {
  handNumber: number;
  wallRemaining: number;
  events: readonly GameEvent[];
  viewer: Seat;
  discardCounts: readonly [number, number, number];
}

export interface SequenceReconciliation {
  state: SequenceState;
  animations: TableAnimation[];
}

function maxSeq(events: readonly GameEvent[]): number {
  let max = 0;
  for (const event of events) if (event.seq > max) max = event.seq;
  return max;
}

function resetState(input: SequenceInput): SequenceState {
  const remaining = Math.max(0, Math.min(WALL_CAPACITY, input.wallRemaining));
  return {
    handNumber: input.handNumber,
    lastSeq: maxSeq(input.events),
    headRemoved: 0,
    tailRemoved: WALL_CAPACITY - remaining,
  };
}

function asSeat(value: unknown): Seat | undefined {
  return value === 0 || value === 1 || value === 2 ? value : undefined;
}

interface BuildResult {
  animations: TableAnimation[];
  headRemoved: number;
  tailRemoved: number;
}

function buildAnimations(events: readonly GameEvent[], input: SequenceInput, headStart: number, tailStart: number): BuildResult {
  const animations: TableAnimation[] = [];
  let headRemoved = headStart;
  let tailRemoved = tailStart;
  const discardIndexFor = (seat: Seat): number => Math.max(0, (input.discardCounts[seat] ?? 0) - 1);

  const push = (animation: Omit<TableAnimation, "id"> & { id?: string }) => {
    animations.push({ ...animation, id: animation.id ?? `seq-${animation.seq}-${animation.kind}` });
  };

  for (let i = 0; i < events.length; i++) {
    const event = events[i]!;
    const seat = event.seat ?? input.viewer;
    const rel = relativeSeat(input.viewer, seat);

    if (event.type === "TILE_DRAWN") {
      const slot = Math.min(WALL_CAPACITY - 1, headRemoved);
      headRemoved = Math.min(WALL_CAPACITY, headRemoved + 1);
      push({
        seq: event.seq,
        kind: "draw",
        seat,
        tile: event.tile,
        faceDown: !event.tile,
        start: wallSlotPosition(slot),
        end: handAnchor(rel),
        durationMs: 220,
        arc: WALL_ANIMATION_ARC,
      });
      continue;
    }

    if (event.type === "BONUS_REPLACED") {
      const slot = Math.max(0, WALL_CAPACITY - 1 - tailRemoved);
      tailRemoved = Math.min(WALL_CAPACITY - headRemoved, tailRemoved + 1);
      push({
        seq: event.seq,
        kind: "replacement",
        seat,
        tile: event.tile,
        faceDown: !event.tile,
        start: wallSlotPosition(slot),
        end: handAnchor(rel),
        durationMs: 220,
        arc: WALL_ANIMATION_ARC,
      });
      continue;
    }

    if (event.type === "BONUS_REVEALED") {
      if (event.tile) {
        push({
          seq: event.seq,
          kind: "bonus",
          seat,
          tile: event.tile,
          faceDown: false,
          start: handAnchor(rel),
          end: bonusAnchor(rel),
          durationMs: 260,
          arc: WALL_ANIMATION_ARC_SMALL,
        });
      }
      continue;
    }

    if (event.type === "TILE_DISCARDED") {
      if (event.tile) {
        push({
          seq: event.seq,
          kind: "discard",
          seat,
          tile: event.tile,
          faceDown: false,
          start: handAnchor(rel),
          end: discardSlotPosition(rel, discardIndexFor(seat)),
          durationMs: 300,
          arc: WALL_ANIMATION_ARC_SMALL,
        });
      }
      continue;
    }

    if (event.type === "CLAIM_RESOLVED") {
      const result = event.data?.result;
      const discarder = asSeat(event.data?.discarder);
      const tile = event.data?.tile as TileKind | undefined;
      if ((result === "PONG" || result === "CHOW" || result === "KONG") && discarder !== undefined && event.seat !== undefined) {
        const next = events[i + 1];
        const declaredType = result === "PONG" ? "PONG_DECLARED" : result === "CHOW" ? "CHOW_DECLARED" : "KONG_DECLARED";
        if (next && next.type === declaredType && next.seat === event.seat) {
          i += 1;
          const meldTile = next.tile ?? tile;
          if (meldTile) {
            const tiles: TileKind[] = result === "KONG"
              ? [meldTile, meldTile, meldTile, meldTile]
              : [meldTile, meldTile, meldTile];
            push({
              seq: event.seq,
              kind: "meld",
              seat: event.seat,
              tile: meldTile,
              tiles,
              faceDown: false,
              claimed: true,
              start: discardSlotPosition(relativeSeat(input.viewer, discarder), discardIndexFor(discarder)),
              end: meldAnchor(rel),
              durationMs: 380,
              arc: WALL_ANIMATION_ARC_SMALL,
            });
          }
          continue;
        }
      }
      if (result === "WIN" && discarder !== undefined && event.seat !== undefined && tile) {
        push({
          seq: event.seq,
          kind: "claim",
          seat: event.seat,
          tile,
          faceDown: false,
          claimed: true,
          start: discardSlotPosition(relativeSeat(input.viewer, discarder), discardIndexFor(discarder)),
          end: handAnchor(rel),
          durationMs: 320,
          arc: WALL_ANIMATION_ARC_MELD,
        });
      }
      continue;
    }

    if (event.type === "PONG_DECLARED" || event.type === "CHOW_DECLARED" || event.type === "KONG_DECLARED") {
      if (!event.tile) continue;
      const from = asSeat(event.data?.from);
      const tiles: TileKind[] = event.type === "KONG_DECLARED"
        ? [event.tile, event.tile, event.tile, event.tile]
        : [event.tile, event.tile, event.tile];
      push({
        seq: event.seq,
        kind: "meld",
        seat,
        tile: event.tile,
        tiles,
        faceDown: false,
        claimed: from !== undefined,
        start: from !== undefined
          ? discardSlotPosition(relativeSeat(input.viewer, from), discardIndexFor(from))
          : handAnchor(rel),
        end: meldAnchor(rel),
        durationMs: 360,
        arc: WALL_ANIMATION_ARC_MELD,
      });
    }
  }

  return { animations, headRemoved, tailRemoved };
}

/**
 * Reconcile authoritative events into a one-way animation queue. The first
 * snapshot, a new hand, or a sequence gap (reconnect) seeds the cursor without
 * replaying historical events.
 */
export function reconcileSequence(previous: SequenceState | null, input: SequenceInput): SequenceReconciliation {
  if (!previous || previous.handNumber !== input.handNumber) {
    return { state: resetState(input), animations: [] };
  }

  const incoming = input.events
    .filter((event) => event.seq > previous.lastSeq)
    .slice()
    .sort((a, b) => a.seq - b.seq);

  if (incoming.length === 0) {
    const visible = WALL_CAPACITY - previous.headRemoved - previous.tailRemoved;
    if (visible === Math.min(WALL_CAPACITY, Math.max(0, input.wallRemaining))) {
      return { state: previous, animations: [] };
    }
    const reset = resetState(input);
    return { state: { ...reset, lastSeq: Math.max(previous.lastSeq, reset.lastSeq) }, animations: [] };
  }

  if (incoming[0]!.seq !== previous.lastSeq + 1) {
    // Missed events while disconnected; rebuild from the latest snapshot only.
    const reset = resetState(input);
    return { state: reset, animations: [] };
  }

  const built = buildAnimations(incoming, input, previous.headRemoved, previous.tailRemoved);
  let { headRemoved, tailRemoved } = built;
  const desired = Math.max(0, Math.min(WALL_CAPACITY, input.wallRemaining));
  if (WALL_CAPACITY - headRemoved - tailRemoved !== desired) {
    tailRemoved = Math.max(0, Math.min(WALL_CAPACITY - headRemoved, WALL_CAPACITY - desired - headRemoved));
    if (WALL_CAPACITY - headRemoved - tailRemoved !== desired) {
      headRemoved = Math.max(0, WALL_CAPACITY - desired - tailRemoved);
    }
  }

  return {
    state: {
      handNumber: input.handNumber,
      lastSeq: Math.max(previous.lastSeq, maxSeq(incoming)),
      headRemoved,
      tailRemoved,
    },
    animations: built.animations,
  };
}

/** Small helper used by tests to keep animation endpoints finite. */
export function isFinitePosition(position: [number, number, number]): boolean {
  return position.every((value) => Number.isFinite(value));
}
