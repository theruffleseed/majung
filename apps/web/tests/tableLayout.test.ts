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
  MELD_GROUP_GAP,
  MELD_TILE_STEP,
  HAND_TILE_HEIGHT,
  TILE_DEPTH,
  TILE_WIDTH,
  meldPlacements,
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
  assert.ok(MELD_ROW_RADIAL > OPPONENT_HAND_RADIAL);
  assert.equal(DISCARD_COLUMNS, 8);
});

test("realistic two-layer tile has one canonical size and flush wall stacks", async () => {
  const layout = await import("../src/lib/tableLayout.ts");
  const {
    TILE_WIDTH,
    TILE_DEPTH,
    TILE_THICKNESS,
    TILE_BACK_THICKNESS,
    TILE_FACE_THICKNESS,
    TILE_BEVEL_RADIUS,
    WALL_LAYER_OFFSET,
    WALL_TILE_WIDTH,
    WALL_TILE_DEPTH,
    WALL_TILE_HEIGHT,
    HAND_TILE_WIDTH,
    HAND_TILE_DEPTH,
    HAND_TILE_HEIGHT,
    OPPONENT_HAND_TILE_WIDTH,
    OPPONENT_HAND_TILE_DEPTH,
    OPPONENT_HAND_TILE_HEIGHT,
    MELD_TILE_WIDTH,
    MELD_TILE_DEPTH,
    MELD_TILE_HEIGHT,
    DISCARD_TILE_WIDTH,
    DISCARD_TILE_DEPTH,
    DISCARD_START_RADIAL,
  } = layout;
  // Human-scale, chunky mahjong proportions (~1 : 1.36 : 0.42).
  assert.ok(TILE_WIDTH > 0.1 && TILE_WIDTH < 0.15);
  assert.ok(TILE_DEPTH / TILE_WIDTH > 1.25 && TILE_DEPTH / TILE_WIDTH < 1.45);
  assert.ok(TILE_THICKNESS / TILE_WIDTH > 0.36 && TILE_THICKNESS / TILE_WIDTH < 0.48);
  // Green back is the thicker layer; ivory face is the thinner front layer.
  assert.ok(TILE_BACK_THICKNESS > TILE_FACE_THICKNESS);
  assert.ok(Math.abs(TILE_BACK_THICKNESS + TILE_FACE_THICKNESS - TILE_THICKNESS) < 1e-12);
  assert.ok(TILE_BEVEL_RADIUS > 0 && TILE_BEVEL_RADIUS < TILE_FACE_THICKNESS);
  // Every zone uses the same physical tile size.
  assert.deepEqual(
    [WALL_TILE_WIDTH, HAND_TILE_WIDTH, OPPONENT_HAND_TILE_WIDTH, MELD_TILE_WIDTH, DISCARD_TILE_WIDTH],
    [TILE_WIDTH, TILE_WIDTH, TILE_WIDTH, TILE_WIDTH, TILE_WIDTH],
  );
  assert.deepEqual(
    [WALL_TILE_DEPTH, HAND_TILE_DEPTH, OPPONENT_HAND_TILE_DEPTH, MELD_TILE_DEPTH, DISCARD_TILE_DEPTH],
    [TILE_DEPTH, TILE_DEPTH, TILE_DEPTH, TILE_DEPTH, TILE_DEPTH],
  );
  assert.deepEqual(
    [WALL_TILE_HEIGHT, HAND_TILE_HEIGHT, OPPONENT_HAND_TILE_HEIGHT, MELD_TILE_HEIGHT],
    [TILE_THICKNESS, TILE_THICKNESS, TILE_THICKNESS, TILE_THICKNESS],
  );
  // Second wall layer rests directly on the first with no floating gap.
  assert.ok(WALL_LAYER_OFFSET >= TILE_THICKNESS);
  assert.ok(WALL_LAYER_OFFSET - TILE_THICKNESS < 0.002);
  // 14 upright hand tiles and 13 opponent backs stay inside the table side.
  const handRow = rowPlacements(14, seatFrame(0), HAND_ROW_RADIAL, HAND_TILE_WIDTH);
  const handHalfSpan = Math.max(...handRow.map((p) => Math.abs(p.x))) + TILE_WIDTH / 2;
  assert.ok(handHalfSpan <= TABLE_HALF, "14-tile hand fits the side");
  // Upright tiles need radial clearance for thickness around the row.
  const handOuter = HAND_ROW_RADIAL + TILE_THICKNESS / 2;
  assert.ok(handOuter <= TABLE_HALF, "upright hand stays on the table");
  // Discard grid remains inside the table and clear of the wall ring.
  assert.ok(DISCARD_START_RADIAL + TILE_DEPTH / 2 < HAND_ROW_RADIAL - TILE_THICKNESS / 2);
});

test("rounded tile geometry is beveled, correctly sized and cached", async () => {
  const { getRoundedBoxGeometry, getTilePlaneGeometry } = await import("../src/lib/tileGeometry.ts");
  const { TILE_WIDTH, TILE_DEPTH, TILE_BACK_THICKNESS, TILE_FACE_THICKNESS, TILE_BEVEL_RADIUS } = await import("../src/lib/tableLayout.ts");
  const green = getRoundedBoxGeometry(TILE_WIDTH, TILE_BACK_THICKNESS, TILE_DEPTH, TILE_BEVEL_RADIUS, 1);
  const ivory = getRoundedBoxGeometry(TILE_WIDTH, TILE_FACE_THICKNESS, TILE_DEPTH, TILE_BEVEL_RADIUS, 1);
  assert.equal(green, getRoundedBoxGeometry(TILE_WIDTH, TILE_BACK_THICKNESS, TILE_DEPTH, TILE_BEVEL_RADIUS, 1));
  assert.notEqual(green, ivory);
  green.computeBoundingBox();
  const box = green.boundingBox!;
  assert.ok(Math.abs(box.max.x - box.min.x - TILE_WIDTH) < 1e-5);
  assert.ok(Math.abs(box.max.y - box.min.y - TILE_BACK_THICKNESS) < 1e-5);
  assert.ok(Math.abs(box.max.z - box.min.z - TILE_DEPTH) < 1e-5);
  // Rounded/beveled box has many more vertices than a sharp 24-vertex box.
  assert.ok(green.attributes.position.count > 24);
  const plane = getTilePlaneGeometry(0.1, 0.14);
  assert.equal(plane, getTilePlaneGeometry(0.1, 0.14));
  assert.ok(plane.attributes.position.count === 4);
});


test("hand rows sit inboard of the seated avatars and clear of discards and melds", () => {
  assert.ok(HAND_ROW_RADIAL <= TABLE_HALF - 0.2, "local hand moved towards table centre");
  assert.equal(OPPONENT_HAND_RADIAL, HAND_ROW_RADIAL);
  const handInner = HAND_ROW_RADIAL - HAND_TILE_HEIGHT / 2;
  const handOuter = HAND_ROW_RADIAL + HAND_TILE_HEIGHT / 2;
  assert.ok(handInner > 0.77, "hand clears the outer discard row");
  assert.ok(handOuter < 0.85, "hand stays clear of seated hands near the table edge");
  assert.ok(MELD_ROW_RADIAL - TILE_DEPTH / 2 > handOuter, "meld shelf sits outside the hand row");
  assert.ok(MELD_ROW_RADIAL + TILE_DEPTH / 2 <= TABLE_HALF, "meld shelf fits inside the table");
  // 13 opponent backs keep clear of the corner meld shelf on the adjacent side.
  const backs = rowPlacements(13, seatFrame(1), OPPONENT_HAND_RADIAL, TILE_WIDTH);
  const maxTangent = Math.max(...backs.map((p) => Math.abs(p.z))) + TILE_WIDTH / 2;
  assert.ok(maxTangent < MELD_ROW_RADIAL - TILE_DEPTH / 2, "opponent row stops short of adjacent corner melds");
});

test("chow and kong groups anchor at each player's own lower-right corner", () => {
  for (const rel of [0, 1, 2] as const) {
    const frame = seatFrame(rel);
    const melds = [
      { type: "CHOW", tiles: ["3d", "4d", "5d"] },
      { type: "KONG", tiles: ["E", "E", "E", "E"] },
      { type: "PONG", tiles: ["1d", "1d", "1d"] },
    ] as const;
    const placed = meldPlacements(melds, frame);
    assert.equal(placed.length, 10);
    const corner = placed.filter((entry) => entry.meld.type !== "PONG");
    const pongs = placed.filter((entry) => entry.meld.type === "PONG");
    assert.ok(corner.length === 7 && pongs.length === 3);
    // The rightmost chow/kong tile sits at the positive-tangent (player's right) table edge.
    const rightmost = Math.max(...corner.map((entry) => entry.tangent));
    assert.ok(Math.abs(rightmost + TILE_WIDTH / 2 - (TABLE_HALF - 0.02)) < 1e-6);
    assert.ok(corner.every((entry) => entry.tangent > 0), "chow/kong groups live in the lower-right corner");
    // Pongs remain on the player's side, to the left of corner melds without overlap.
    const cornerLeft = Math.min(...corner.map((entry) => entry.tangent)) - TILE_WIDTH / 2;
    const pongRight = Math.max(...pongs.map((entry) => entry.tangent)) + TILE_WIDTH / 2;
    assert.ok(pongRight <= cornerLeft - MELD_GROUP_GAP + 1e-6);
    assert.ok(pongs.every((entry) => Math.abs(entry.radial - MELD_ROW_RADIAL) < 1e-9));
    // All tiles remain on the table surface.
    assert.ok(placed.every((entry) => Math.abs(entry.tangent) + TILE_WIDTH / 2 <= TABLE_HALF));
    assert.ok(placed.every((entry) => entry.radial + TILE_DEPTH / 2 <= TABLE_HALF));
    assert.ok(placed.every((entry) => entry.rotationY === frame.angle));
  }
});

test("pongs stay centred per-seat and four kongs still fit the edge shelf", () => {
  const frame = seatFrame(0);
  const pongs = [
    { type: "PONG", tiles: ["1d", "1d", "1d"] },
    { type: "PONG", tiles: ["2d", "2d", "2d"] },
  ] as const;
  const placedPongs = meldPlacements(pongs, frame);
  const tangents = placedPongs.map((entry) => entry.tangent);
  assert.ok(Math.abs(Math.min(...tangents) + Math.max(...tangents)) < 1e-6, "pongs centred on the seat");
  const kongs = [0, 1, 2, 3].map(() => ({ type: "KONG" as const, tiles: ["E", "E", "E", "E"] }));
  const placedKongs = meldPlacements(kongs, frame);
  assert.equal(placedKongs.length, 16);
  assert.ok(placedKongs.every((entry) => Math.abs(entry.tangent) + TILE_WIDTH / 2 <= TABLE_HALF));
  assert.ok(Math.max(...placedKongs.map((entry) => entry.tangent)) > 0.85, "right-anchored at the corner");
  assert.ok(MELD_TILE_STEP < TILE_WIDTH, "dense shelf tiles overlap slightly instead of overflowing");
});
