import assert from "node:assert/strict";
import test from "node:test";
import {
  arcPlacements,
  HAND_DISCARD_RADIUS,
  HAND_DRAG_THRESHOLD_PX,
  handInteractionReducer,
  initialHandInteraction,
  reconcileVisualHand,
  type VisualTile,
} from "../src/lib/hand3d.ts";

function idFactory() {
  let n = 0;
  return () => `tile-${++n}`;
}

test("visual hand IDs stay attached to tiles across rerenders, sorts, draws and removals", () => {
  const makeId = idFactory();
  const initial = reconcileVisualHand([], ["1d", "2d", "2d", "5d"], makeId);
  assert.deepEqual(initial, [
    { id: "tile-1", tile: "1d" },
    { id: "tile-2", tile: "2d" },
    { id: "tile-3", tile: "2d" },
    { id: "tile-4", tile: "5d" },
  ]);

  // Re-rendering or sorting by kind preserves the IDs attached to each kind.
  const rerendered = reconcileVisualHand(initial, ["1d", "2d", "2d", "5d"], makeId);
  assert.deepEqual(rerendered, initial);
  const reordered = reconcileVisualHand(initial, ["5d", "1d", "2d", "2d"], makeId);
  assert.deepEqual(reordered, [
    { id: "tile-4", tile: "5d" },
    { id: "tile-1", tile: "1d" },
    { id: "tile-2", tile: "2d" },
    { id: "tile-3", tile: "2d" },
  ]);

  // Drawing an identical copy keeps existing copies stable and mints one new ID.
  const drawn = reconcileVisualHand(initial, ["1d", "2d", "2d", "2d", "5d"], makeId);
  assert.deepEqual(drawn, [
    { id: "tile-1", tile: "1d" },
    { id: "tile-2", tile: "2d" },
    { id: "tile-3", tile: "2d" },
    { id: "tile-5", tile: "2d" },
    { id: "tile-4", tile: "5d" },
  ]);
  assert.equal(new Set(drawn.map((entry) => entry.id)).size, drawn.length);

  // Removing one identical copy is deterministic and reuses the remaining ID.
  const removed = reconcileVisualHand(initial, ["1d", "2d", "5d"], makeId);
  assert.deepEqual(removed, [
    { id: "tile-1", tile: "1d" },
    { id: "tile-2", tile: "2d" },
    { id: "tile-4", tile: "5d" },
  ]);

  // Reconnecting and restoring the same hand does not change existing IDs.
  const restored = reconcileVisualHand(initial, ["1d", "2d", "2d", "5d"], idFactory());
  assert.deepEqual(restored, initial);
});

test("a fresh hand resets visual identity", () => {
  const makeId = idFactory();
  const previous: VisualTile[] = reconcileVisualHand([], ["1d", "2d"], makeId);
  assert.deepEqual(previous, [
    { id: "tile-1", tile: "1d" },
    { id: "tile-2", tile: "2d" },
  ]);
  const nextHand = reconcileVisualHand([], ["1d", "2d"], makeId);
  assert.deepEqual(nextHand, [
    { id: "tile-3", tile: "1d" },
    { id: "tile-4", tile: "2d" },
  ]);
  assert.notDeepEqual(nextHand, previous);
});

test("hand interaction state machine handles tap, drag, target, pending, rejection and cancellation", () => {
  let state = initialHandInteraction();

  // Forbidden/disabled tiles cannot be selected.
  state = handInteractionReducer(state, { type: "TAP", tileId: "a", allowed: false });
  assert.equal(state.phase, "idle");

  state = handInteractionReducer(state, { type: "TAP", tileId: "a", allowed: true });
  assert.deepEqual(state, { phase: "selected", tileId: "a", dragDistance: 0, overTarget: false });

  // Selecting a different tile replaces the selection.
  state = handInteractionReducer(state, { type: "TAP", tileId: "b", allowed: true });
  assert.equal(state.tileId, "b");

  // Tapping the same tile again requests discard (pending).
  state = handInteractionReducer(state, { type: "TAP", tileId: "b", allowed: true });
  assert.equal(state.phase, "pending");
  assert.equal(state.tileId, "b");

  // Pending blocks duplicate taps/drags; rejection restores the selected state.
  state = handInteractionReducer(state, { type: "TAP", tileId: "a", allowed: true });
  assert.equal(state.phase, "pending");
  state = handInteractionReducer(state, { type: "DRAG_START", tileId: "a", allowed: true });
  assert.equal(state.phase, "pending");
  state = handInteractionReducer(state, { type: "REJECT" });
  assert.deepEqual(state, { phase: "selected", tileId: "b", dragDistance: 0, overTarget: false });
  assert.equal(state.phase, "selected");

  state = handInteractionReducer(state, { type: "ACCEPT" });
  assert.equal(state.phase, "idle");

  // Drag start, move, and release.
  state = handInteractionReducer(state, { type: "DRAG_START", tileId: "c", allowed: false });
  assert.equal(state.phase, "idle");
  state = handInteractionReducer(state, { type: "DRAG_START", tileId: "c", allowed: true });
  assert.equal(state.phase, "dragging");
  state = handInteractionReducer(state, { type: "DRAG_MOVE", dragDistance: 4, overTarget: true });
  assert.equal(state.phase, "dragging");
  state = handInteractionReducer(state, { type: "DRAG_END" });
  assert.deepEqual(state, { phase: "selected", tileId: "c", dragDistance: 0, overTarget: false });

  // Releasing outside the discard zone returns to selected without submitting.
  state = handInteractionReducer(state, { type: "DRAG_START", tileId: "c", allowed: true });
  state = handInteractionReducer(state, {
    type: "DRAG_MOVE",
    dragDistance: HAND_DRAG_THRESHOLD_PX + 4,
    overTarget: false,
  });
  state = handInteractionReducer(state, { type: "DRAG_END" });
  assert.equal(state.phase, "selected");

  // Dropping inside the target after a real drag submits.
  state = handInteractionReducer(state, { type: "DRAG_START", tileId: "c", allowed: true });
  state = handInteractionReducer(state, {
    type: "DRAG_MOVE",
    dragDistance: HAND_DRAG_THRESHOLD_PX + 4,
    overTarget: true,
  });
  state = handInteractionReducer(state, { type: "DRAG_END" });
  assert.equal(state.phase, "pending");

  // Cancel/reject restores to selected; reset clears everything.
  state = handInteractionReducer(state, { type: "CANCEL" });
  assert.equal(state.phase, "selected");
  state = handInteractionReducer(state, { type: "RESET" });
  assert.deepEqual(state, initialHandInteraction());
});

test("hand arc layout keeps tiles on the table around each seat and faces inward", () => {
  assert.deepEqual(arcPlacements(0, 0, 3.12, 0.43), []);
  assert.deepEqual(arcPlacements(1, 0, 3.12, 0.43), [{ x: 0, z: 3.12, rotationY: 0 }]);

  const row = arcPlacements(13, 0, 3.12, 0.43);
  assert.equal(row.length, 13);
  for (const placement of row) {
    assert.ok(Math.abs(Math.hypot(placement.x, placement.z) - 3.12) < 1e-9);
    assert.ok(placement.z > 0);
  }
  assert.ok(row[0]!.x < 0 && row[12]!.x > 0);
  assert.ok(row[0]!.rotationY < 0 && row[12]!.rotationY > 0);
  assert.ok(HAND_DISCARD_RADIUS < 3.12);
});
