import assert from "node:assert/strict";
import test from "node:test";
import type { GameEvent, Seat, TileKind } from "@maju-ng/mahjong-engine";
import {
  discardSlotPosition,
  handAnchor,
  isFinitePosition,
  meldAnchor,
  reconcileSequence,
  seatFrame,
  WALL_CAPACITY,
  WALL_SLOTS,
  wallSlotPosition,
  type SequenceState,
} from "../src/lib/tableSequence.ts";
import { relativeSeat } from "../src/lib/gameText.ts";

const viewer: Seat = 0;

function input(overrides: Partial<Parameters<typeof reconcileSequence>[1]> = {}) {
  return {
    handNumber: 1,
    wallRemaining: 36,
    events: [] as GameEvent[],
    viewer,
    discardCounts: [0, 0, 0] as [number, number, number],
    ...overrides,
  };
}

function event(seq: number, type: GameEvent["type"], extra: Partial<GameEvent> = {}): GameEvent {
  return { seq, type, ...extra };
}

test("wall layout is explicit, stable and keeps head/tail replacement positions distinct", () => {
  assert.equal(WALL_SLOTS.length, WALL_CAPACITY);
  assert.equal(WALL_SLOTS.length, 40);
  assert.equal(new Set(WALL_SLOTS.map((slot) => `${slot.x}:${slot.z}:${slot.layer}`)).size, 40);
  assert.ok(WALL_SLOTS.every((slot) => slot.index === WALL_SLOTS.indexOf(slot)));
  assert.notDeepEqual(wallSlotPosition(0), wallSlotPosition(WALL_CAPACITY - 1));
  assert.ok(isFinitePosition(wallSlotPosition(0)));
  assert.ok(isFinitePosition(wallSlotPosition(WALL_CAPACITY - 1)));
  assert.ok(isFinitePosition(handAnchor(0)));
  assert.ok(isFinitePosition(meldAnchor(1)));
  assert.ok(isFinitePosition(discardSlotPosition(2, 7)));
  assert.equal(seatFrame(0).angle, 0);
});

test("initial snapshot and new hand seed the cursor without replaying events", () => {
  const initial = reconcileSequence(null, input({ wallRemaining: 36, events: [event(10, "GAME_STARTED")] }));
  assert.deepEqual(initial.animations, []);
  assert.equal(initial.state.lastSeq, 10);
  assert.equal(initial.state.headRemoved, 0);
  assert.equal(initial.state.tailRemoved, 4);

  const newHand = reconcileSequence(initial.state, input({ handNumber: 2, wallRemaining: 35, events: [event(11, "TILE_DRAWN", { seat: 1 })] }));
  assert.deepEqual(newHand.animations, []);
  assert.equal(newHand.state.handNumber, 2);
  assert.equal(newHand.state.lastSeq, 11);
  assert.equal(newHand.state.tailRemoved, 5);
});

test("draws come from the wall head and replacements from the tail in event order", () => {
  const initial = reconcileSequence(null, input({ wallRemaining: 36, events: [event(10, "GAME_STARTED")] }));
  const next = reconcileSequence(initial.state, input({
    wallRemaining: 34,
    events: [
      event(10, "GAME_STARTED"),
      event(11, "TILE_DRAWN", { seat: 0, tile: "2d", data: { source: "WALL" } }),
      event(12, "BONUS_REVEALED", { seat: 0, tile: "1f" as TileKind }),
      event(13, "BONUS_REPLACED", { seat: 0, data: { source: "BONUS", hidden: true } }),
    ],
  }));
  assert.deepEqual(next.animations.map((a) => a.kind), ["draw", "bonus", "replacement"]);
  assert.deepEqual(next.animations.map((a) => a.seq), [11, 12, 13]);
  assert.equal(next.animations[0]!.faceDown, false);
  assert.deepEqual(next.animations[0]!.start, wallSlotPosition(0));
  assert.equal(next.animations[2]!.faceDown, true);
  assert.deepEqual(next.animations[2]!.start, wallSlotPosition(WALL_CAPACITY - 1 - 4));
  assert.deepEqual(next.state.headRemoved, 1);
  assert.deepEqual(next.state.tailRemoved, 5);
  assert.equal(next.state.lastSeq, 13);
});

test("claimed discards animate to the discard area before the meld transition, without duplicate claims", () => {
  const initial: SequenceState = { handNumber: 1, lastSeq: 20, headRemoved: 0, tailRemoved: 10 };
  const events = [
    event(21, "TILE_DISCARDED", { seat: 0, tile: "5d", data: { firstDiscardOfHand: false } }),
    event(22, "CLAIM_RESOLVED", { seat: 1, data: { result: "PONG", discarder: 0, tile: "5d", feiSlots: 0 } }),
    event(23, "PONG_DECLARED", { seat: 1, tile: "5d", data: { meldId: "m1", from: 0, feiSlots: 0 } }),
  ];
  const next = reconcileSequence(initial, input({ wallRemaining: 30, events }));
  assert.deepEqual(next.animations.map((a) => a.kind), ["discard", "meld"]);
  assert.deepEqual(next.animations.map((a) => a.seq), [21, 22]);
  const discard = next.animations[0]!;
  const meld = next.animations[1]!;
  const discarderRel = relativeSeat(viewer, 0);
  const claimerRel = relativeSeat(viewer, 1);
  assert.deepEqual(discard.start, handAnchor(discarderRel));
  assert.deepEqual(discard.end, discardSlotPosition(discarderRel, 0));
  assert.equal(meld.claimed, true);
  assert.equal(meld.tiles?.length, 3);
  assert.deepEqual(meld.start, discard.end);
  assert.deepEqual(meld.end, meldAnchor(claimerRel));
  assert.equal(next.state.lastSeq, 23);
  // No duplicate claim is emitted for the consumed PONG_DECLARED event.
  assert.equal(next.animations.filter((a) => a.kind === "meld" || a.kind === "claim").length, 1);
});

test("concealed Kongs animate a four-tile meld from the hand; claim wins animate from the discard", () => {
  const initial: SequenceState = { handNumber: 1, lastSeq: 5, headRemoved: 0, tailRemoved: 10 };
  const sealed = reconcileSequence(initial, input({
    wallRemaining: 30,
    events: [event(6, "KONG_DECLARED", { seat: 2, tile: "E", data: { kind: "concealed", meldId: "m1" } })],
  }));
  assert.equal(sealed.animations.length, 1);
  assert.equal(sealed.animations[0]!.kind, "meld");
  assert.equal(sealed.animations[0]!.tiles?.length, 4);
  assert.deepEqual(sealed.animations[0]!.start, handAnchor(relativeSeat(viewer, 2)));

  const win = reconcileSequence(initial, input({
    wallRemaining: 30,
    events: [event(6, "CLAIM_RESOLVED", { seat: 2, data: { result: "WIN", discarder: 0, tile: "5d" } })],
  }));
  assert.equal(win.animations.length, 1);
  assert.equal(win.animations[0]!.kind, "claim");
  assert.deepEqual(win.animations[0]!.start, discardSlotPosition(relativeSeat(viewer, 0), 0));
  assert.deepEqual(win.animations[0]!.end, handAnchor(relativeSeat(viewer, 2)));
});

test("sequence gaps after reconnect suppress historical animation replay", () => {
  const previous: SequenceState = { handNumber: 1, lastSeq: 10, headRemoved: 2, tailRemoved: 4 };
  const reconnected = reconcileSequence(previous, input({
    wallRemaining: 30,
    events: [
      event(15, "TILE_DISCARDED", { seat: 1, tile: "3d" }),
      event(16, "TILE_DRAWN", { seat: 2, data: { source: "WALL", hidden: true } }),
    ],
  }));
  assert.deepEqual(reconnected.animations, []);
  assert.equal(reconnected.state.lastSeq, 16);
  assert.equal(reconnected.state.headRemoved, 0);
  assert.equal(reconnected.state.tailRemoved, 10);
});
