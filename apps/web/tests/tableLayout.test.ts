import assert from "node:assert/strict";
import test from "node:test";
import { TABLE_SURFACE_Y } from "../src/lib/hand3d.ts";
import {
  AVATAR_CHEST_HEIGHT,
  AVATAR_DISTANCE,
  AVATAR_SCALE,
  AVATAR_SIDE_OFFSET,
  CHAIR_CUSHION_TOP,
  CHAIR_SEAT_HEIGHT,
  DISCARD_COLUMNS,
  DISCARD_TILE_DEPTH,
  DISCARD_TILE_WIDTH,
  HAND_ROW_RADIAL,
  HAND_TILE_DEPTH,
  HAND_TILE_WIDTH,
  MELD_ROW_RADIAL,
  OPPONENT_HAND_RADIAL,
  OPPONENT_HAND_TILE_WIDTH,
  SEATED_HANDS_FORWARD,
  SEATED_HANDS_Y,
  SEATED_HEAD_Y,
  SEATED_PELVIS_Y,
  TABLE_HALF,
  TABLE_SIDE,
  rowPlacements,
  seatFrame,
} from "../src/lib/tableLayout.ts";
import {
  discardSlotPosition,
  handAnchor,
  meldAnchor,
  bonusAnchor,
} from "../src/lib/tableSequence.ts";

test("square table has three cardinal occupied sides and one empty side", () => {
  assert.equal(TABLE_SIDE, TABLE_HALF * 2);
  assert.deepEqual(seatFrame(0).u, [0, 1]);
  assert.deepEqual(seatFrame(1).u, [1, 0]);
  assert.deepEqual(seatFrame(2).u, [-1, 0]);
  assert.equal(seatFrame(0).angle, 0);
  assert.equal(seatFrame(1).angle, Math.PI / 2);
  assert.equal(seatFrame(2).angle, -Math.PI / 2);
  // No occupied seat points toward the empty top (-Z) side.
  assert.equal([0, 1, 2].some((rel) => seatFrame(rel).u[1] < 0), false);
  // Every occupied side is one of the three distinct sides.
  const sides = new Set([0, 1, 2].map((rel) => `${seatFrame(rel).u[0]}:${seatFrame(rel).u[1]}`));
  assert.equal(sides.size, 3);
});

test("seated avatars and chairs have human-scale proportions around the table", () => {
  assert.ok(TABLE_SURFACE_Y > 0.6, "tabletop is raised off the floor");
  assert.ok(TABLE_SURFACE_Y < SEATED_HEAD_Y * AVATAR_SCALE, "seated head rises above tabletop");
  assert.ok(SEATED_HANDS_Y * AVATAR_SCALE >= TABLE_SURFACE_Y - 0.08, "hands rest near the tabletop");
  assert.ok(SEATED_PELVIS_Y * AVATAR_SCALE > CHAIR_CUSHION_TOP, "pelvis sits above chair cushion");
  assert.ok(CHAIR_CUSHION_TOP > CHAIR_SEAT_HEIGHT, "cushion sits on chair seat");
  assert.ok(AVATAR_CHEST_HEIGHT * AVATAR_SCALE > TABLE_SURFACE_Y, "chest stays above the tabletop");
  // Avatar root is just outside the table edge, with hands reaching inside the table footprint.
  assert.ok(AVATAR_DISTANCE > TABLE_HALF);
  assert.equal(AVATAR_DISTANCE, TABLE_HALF + AVATAR_SIDE_OFFSET);
  assert.ok(AVATAR_SIDE_OFFSET > 0 && AVATAR_SIDE_OFFSET < 0.2, "seated close to the table edge");
  assert.ok(AVATAR_DISTANCE - SEATED_HANDS_FORWARD * AVATAR_SCALE < TABLE_HALF, "hands reach onto tabletop");
  assert.ok(AVATAR_DISTANCE - SEATED_HANDS_FORWARD * AVATAR_SCALE > TABLE_HALF * 0.7, "hands stay near table edge");
  // Seated head height is comparable to the square table side, not a giant platform.
  assert.ok((SEATED_HEAD_Y * AVATAR_SCALE) / TABLE_SIDE > 0.5);
});

test("hand rows, discard piles, melds and bonuses fit on the square table sides", () => {
  const handRow = rowPlacements(14, seatFrame(0), HAND_ROW_RADIAL, HAND_TILE_WIDTH);
  assert.equal(handRow.length, 14);
  assert.ok(handRow.every((p) => Math.abs(p.z - HAND_ROW_RADIAL) < 1e-9));
  assert.ok(handRow.every((p) => Math.abs(p.x) + HAND_TILE_WIDTH / 2 <= TABLE_HALF));
  for (const rel of [1, 2] as const) {
    const backs = rowPlacements(13, seatFrame(rel), OPPONENT_HAND_RADIAL, OPPONENT_HAND_TILE_WIDTH);
    assert.ok(backs.every((p) => Math.abs(p.z) + OPPONENT_HAND_TILE_WIDTH / 2 <= TABLE_HALF + 0.05));
    assert.ok(backs.every((p) => Math.abs(p.x) <= TABLE_HALF));
  }
  for (const rel of [0, 1, 2] as const) {
    const hand = handAnchor(rel);
    const meld = meldAnchor(rel);
    const bonus = bonusAnchor(rel);
    const maxDiscard = 16;
    for (let i = 0; i < maxDiscard; i++) {
      const slot = discardSlotPosition(rel, i);
      assert.ok(Number.isFinite(slot[0]) && Number.isFinite(slot[2]));
      assert.ok(Math.abs(slot[0]) + DISCARD_TILE_DEPTH / 2 <= TABLE_HALF + 0.05);
      assert.ok(Math.abs(slot[2]) + DISCARD_TILE_WIDTH / 2 <= TABLE_HALF + 0.05);
    }
    for (const point of [hand, meld, bonus]) {
      assert.ok(Math.abs(point[0]) <= TABLE_HALF && Math.abs(point[2]) <= TABLE_HALF, "anchor on table");
    }
  }
  assert.ok(MELD_ROW_RADIAL < OPPONENT_HAND_RADIAL);
  assert.equal(DISCARD_COLUMNS, 8);
});
