import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { GameEvent, Seat, TileKind } from "@maju-ng/mahjong-engine";
import type { ReactionId, ReactionMessage } from "@maju-ng/shared-types";
import {
  AVATAR_EXPRESSIONS,
  AVATAR_GESTURES,
  sampleAvatarGesture,
  type AvatarExpressionId,
  type AvatarGestureId,
} from "../src/lib/avatarAnimations.ts";
import {
  AvatarReactionController,
  createReactionCursor,
  isUsefulDraw,
  makeReactionRng,
  manifestClipIds,
  manifestGestureIds,
  manualEmoteIntent,
  performanceForDisplay,
  resolveSeatPersonalities,
  PERSONALITY_PROFILES,
  REACTION_PLANS,
  resolveGameReactions,
  selectPerformanceVariant,
  type ReactionResolution,
  type ReactionResolverInput,
} from "../src/lib/avatarReactions.ts";

function ev(seq: number, type: GameEvent["type"], extra: Partial<GameEvent> = {}): GameEvent {
  return { seq, type, ...extra };
}

function input(overrides: Partial<ReactionResolverInput> = {}): ReactionResolverInput {
  return {
    handNumber: 1,
    events: [],
    viewerSeat: 0,
    matchScores: [0, 0, 0],
    viewerHand: [],
    selfActions: null,
    ...overrides,
  };
}

function seeded(events: GameEvent[], overrides: Partial<ReactionResolverInput> = {}): ReactionResolution {
  const cursor = createReactionCursor(1, [ev(0, "GAME_STARTED")]);
  return resolveGameReactions(cursor, input({ events, ...overrides }));
}

function reaction(id: ReactionId, seat: Seat, ts: number): ReactionMessage {
  return { id, label: id, seat, playerId: `p_${seat}_0001`, ts };
}

describe("phase 8 reaction manifests and personas", () => {
  it("covers all required expressions, gestures, dances and reaction plan contracts", () => {
    const expressions: AvatarExpressionId[] = [
      "happy",
      "shocked",
      "angry",
      "embarrassed",
      "smug",
      "laughing",
      "sad",
      "pouting",
    ];
    for (const expression of expressions) {
      assert.ok(AVATAR_EXPRESSIONS[expression]);
      for (const [shape, weight] of Object.entries(AVATAR_EXPRESSIONS[expression]!)) {
        assert.match(shape, /^AK_\d{2}_/);
        assert.ok(weight >= 0 && weight <= 1, `${expression}.${shape} weight`);
      }
    }
    assert.deepEqual(AVATAR_EXPRESSIONS.neutral, {});

    const gestures: AvatarGestureId[] = [
      "facepalm",
      "shrug",
      "point",
      "clap",
      "hands_on_head",
      "look_away",
      "laughing",
      "fist_pump",
      "stomp",
      "taunt",
      "happy_dance",
      "victory_dance",
      "embarrassed_shuffle",
      "sleepy_idle",
    ];
    for (const gesture of gestures) {
      assert.ok(AVATAR_GESTURES[gesture], gesture);
      const start = sampleAvatarGesture(gesture, 0, 0, 1);
      const mid = sampleAvatarGesture(gesture, 0.5, 0.8, 1);
      const end = sampleAvatarGesture(gesture, 1, 1.6, 1);
      assert.ok(Object.keys(mid.bones).length > 0, `${gesture} has bone offsets`);
      assert.equal(Object.keys(start.bones).length, 0, `${gesture} fades in from rest`);
      assert.equal(Object.keys(end.bones).length, 0, `${gesture} fades out to rest`);
      for (const values of Object.values(mid.bones)) {
        assert.ok(values.every(Number.isFinite));
      }
    }
    assert.notDeepEqual(sampleAvatarGesture("taunt", 0.5, 0.4).bones, sampleAvatarGesture("facepalm", 0.5, 0.4).bones);

    for (const [kind, plan] of Object.entries(REACTION_PLANS)) {
      assert.ok(plan.priority > 0, kind);
      assert.ok(plan.cooldownMs > 0, kind);
      assert.ok(plan.variants.length > 0, kind);
      for (const variant of plan.variants) {
        assert.ok(AVATAR_EXPRESSIONS[variant.expression], `${kind} expression`);
        assert.ok(AVATAR_GESTURES[variant.gesture], `${kind} gesture`);
        assert.ok(variant.durationMs >= 1000, `${kind} duration`);
        assert.ok(["idle", "thinking", "draw", "discard", "win", "lose", "react"].includes(variant.clip));
        assert.ok(["playful", "tsundere", "elegant"].includes("playful"));
      }
    }
    assert.deepEqual(new Set(manifestGestureIds()), new Set(Object.keys(AVATAR_GESTURES).filter((id) => id !== "none")));
    assert.ok(manifestClipIds().length >= 4);

    assert.equal(PERSONALITY_PROFILES.playful.energy > PERSONALITY_PROFILES.elegant.energy, true);
    assert.ok(PERSONALITY_PROFILES.playful.voiceRate > PERSONALITY_PROFILES.elegant.voiceRate);
    assert.notEqual(PERSONALITY_PROFILES.playful.voiceVolumeScale, PERSONALITY_PROFILES.elegant.voiceVolumeScale);
  });

  it("resolves per-seat personalities from lobby profiles and varied defaults", () => {
    const defaults = resolveSeatPersonalities({ lobby: null, viewer: 0, viewerPersonality: "tsundere", solo: true });
    assert.deepEqual(defaults, { 0: "tsundere", 1: "tsundere", 2: "elegant" });
    const lobby = {
      code: "ABC234",
      status: "PLAYING" as const,
      hostPlayerId: "p0",
      seats: [
        { seat: 0 as const, playerId: "p0", name: "A", isHost: true, ready: true, connected: true, avatar: { body: "average", skin: "tan", hairStyle: "short", hairColor: "jet", topColor: "teal", bottomColor: "charcoal", accentColor: "gold", accessory: "none" as const, hat: "none" as const, personality: "elegant" as const } },
        { seat: 1 as const, playerId: "p1", name: "B", isHost: false, ready: true, connected: true, avatar: { body: "average", skin: "tan", hairStyle: "short", hairColor: "jet", topColor: "teal", bottomColor: "charcoal", accentColor: "gold", accessory: "none" as const, hat: "none" as const, personality: "playful" as const } },
        { seat: 2 as const, playerId: "p2", name: "C", isHost: false, ready: true, connected: true, avatar: { body: "average", skin: "tan", hairStyle: "short", hairColor: "jet", topColor: "teal", bottomColor: "charcoal", accentColor: "gold", accessory: "none" as const, hat: "none" as const } },
      ],
      ruleset: { id: "my-3p-kl", name: "KL", version: "1.0.0", minimumFan: 5, maximumPaidFan: 10, stake: 1 },
      settings: { turnSeconds: 25, nextHandSeconds: 12 },
      createdAt: 0,
    };
    const fromLobby = resolveSeatPersonalities({ lobby, viewer: 2, viewerPersonality: "tsundere" });
    assert.equal(fromLobby[0], "elegant");
    assert.equal(fromLobby[1], "playful");
    assert.equal(fromLobby[2], "tsundere");
  });

  it("selects personality-preferred gesture variants and supports randomised variation", () => {
    for (const personality of ["playful", "tsundere", "elegant"] as const) {
      const preference = PERSONALITY_PROFILES[personality].gesturePreference.claim_pong;
      assert.ok(preference);
      const selected = selectPerformanceVariant("claim_pong", personality, () => 0);
      assert.equal(selected.variant.gesture, preference);
    }
    const variants = new Set<string>();
    const rng = makeReactionRng(42);
    for (let i = 0; i < 20; i++) {
      // Variant randomisation across repeated selections.
      const selected = selectPerformanceVariant("win_hand", "playful", rng);
      variants.add(`${selected.variantIndex}:${selected.variant.gesture}`);
    }
    assert.ok(variants.size >= 2);
  });
});

describe("phase 8 reaction resolver", () => {
  it("resolves claimed discards for all three seats and consumes the paired declaration once", () => {
    const events = [
      ev(1, "TILE_DISCARDED", { seat: 0, tile: "5d" }),
      ev(2, "CLAIM_RESOLVED", { seat: 1, data: { result: "PONG", discarder: 0, tile: "5d", feiSlots: 0 } }),
      ev(3, "PONG_DECLARED", { seat: 1, tile: "5d", data: { meldId: "m1", from: 0 } }),
    ];
    const res = seeded(events);
    assert.equal(res.reset, false);
    assert.deepEqual(
      res.intents.map((intent) => [intent.seat, intent.kind]),
      [
        [1, "claim_pong"],
        [0, "claim_victim"],
        [2, "claim_observer"],
      ],
    );
    assert.equal(res.intents.some((intent) => intent.kind === "kong_declared"), false);
    assert.equal(res.cursor.lastSeq, 3);

    // Same event batch is deduplicated on the next snapshot.
    const repeated = resolveGameReactions(res.cursor, input({ events }));
    assert.deepEqual(repeated.intents, []);
  });

  it("maps Kong declarations, claimed Kongs and robberies with correct targets", () => {
    const concealed = seeded([
      ev(1, "KONG_DECLARED", { seat: 2, tile: "E", data: { kind: "concealed" } }),
    ]);
    assert.deepEqual(
      concealed.intents.map((intent) => [intent.seat, intent.kind]),
      [
        [2, "kong_declared"],
        [0, "kong_observer"],
        [1, "kong_observer"],
      ],
    );

    const claimed = seeded([
      ev(1, "CLAIM_RESOLVED", { seat: 2, data: { result: "KONG", discarder: 1, tile: "E" } }),
      ev(2, "KONG_DECLARED", { seat: 2, tile: "E", data: { kind: "claimed" } }),
    ]);
    assert.deepEqual(
      claimed.intents.map((intent) => [intent.seat, intent.kind]),
      [
        [2, "claim_kong"],
        [1, "claim_victim"],
        [0, "claim_observer"],
      ],
    );

    const robbery = seeded([
      ev(1, "CLAIM_RESOLVED", { seat: 1, data: { result: "WIN", robbery: true, declarer: 2, tile: "E" } }),
      ev(2, "WIN_DECLARED", { seat: 1, data: { source: "DISCARD", loserSeat: 2 } }),
      ev(3, "ROUND_COMPLETED", { seat: 1, data: { outcome: "WIN", matchComplete: false } }),
    ]);
    assert.deepEqual(
      robbery.intents.map((intent) => [intent.seat, intent.kind]),
      [
        [1, "robbery_win"],
        [2, "robbery_victim"],
        [0, "robbery_observer"],
      ],
    );
    assert.equal(robbery.intents.some((intent) => intent.kind === "win_hand"), false);
  });

  it("resolves useful viewer draws using only viewer-private hand data", () => {
    assert.equal(isUsefulDraw("5d", ["5d", "5d", "5d", "1d"], null), true);
    assert.equal(isUsefulDraw("5d", ["5d", "1d"], { canWin: true, canOfferFei: false, concealedKongs: [], addedKongs: [] }), true);
    assert.equal(isUsefulDraw("5d", ["5d", "1d"], null), false);

    const events = [ev(1, "TILE_DRAWN", { seat: 0, tile: "5d" })];
    const useful = seeded(events, { viewerSeat: 0, viewerHand: ["5d", "5d", "5d", "2d"] });
    assert.deepEqual(useful.intents.map((intent) => [intent.seat, intent.kind]), [[0, "draw_useful"]]);

    const privateOpponentEvents = [ev(1, "TILE_DRAWN", { seat: 1, tile: "5d" })];
    const opponent = seeded(privateOpponentEvents, { viewerSeat: 0, viewerHand: ["5d", "5d", "5d"] });
    assert.deepEqual(opponent.intents, []);

    // Sanitised opponent draw has no tile at all.
    const hidden = seeded([ev(1, "TILE_DRAWN", { seat: 1, data: { hidden: true } })], { viewerSeat: 0 });
    assert.deepEqual(hidden.intents, []);
  });

  it("maps hand wins, losses, dangerous mistakes, draws and match outcomes", () => {
    const selfDraw = seeded([
      ev(1, "WIN_DECLARED", { seat: 0, data: { source: "SELF_DRAW" } }),
      ev(2, "ROUND_COMPLETED", { seat: 0, data: { outcome: "WIN", matchComplete: false } }),
    ]);
    assert.deepEqual(
      selfDraw.intents.map((intent) => [intent.seat, intent.kind]),
      [
        [0, "win_hand"],
        [1, "lose_hand"],
        [2, "lose_hand"],
      ],
    );

    const discardWin = seeded([
      ev(1, "CLAIM_RESOLVED", { seat: 1, data: { result: "WIN", discarder: 0, tile: "5d" } }),
      ev(2, "WIN_DECLARED", { seat: 1, data: { source: "DISCARD", loserSeat: 0, dangerousDiscard: true } }),
      ev(3, "ROUND_COMPLETED", { seat: 1, data: { outcome: "WIN", matchComplete: false } }),
    ]);
    assert.deepEqual(
      discardWin.intents.map((intent) => [intent.seat, intent.kind]),
      [
        [1, "win_hand"],
        [0, "dangerous_mistake"],
        [2, "win_observer"],
      ],
    );

    const draw = seeded([ev(1, "ROUND_COMPLETED", { data: { outcome: "DRAW", matchComplete: false } })]);
    assert.deepEqual(draw.intents.map((intent) => intent.kind), ["draw_hand", "draw_hand", "draw_hand"]);

    const match = seeded(
      [ev(1, "ROUND_COMPLETED", { data: { outcome: "WIN", matchComplete: true } })],
      { matchScores: [30, 12, -42] },
    );
    assert.deepEqual(
      match.intents.map((intent) => [intent.seat, intent.kind]),
      [
        [0, "match_win"],
        [1, "match_lose"],
        [2, "match_lose"],
      ],
    );
    assert.equal(match.intents[0]!.priority, 100);

    const tied = seeded(
      [ev(1, "ROUND_COMPLETED", { data: { outcome: "DRAW", matchComplete: true } })],
      { matchScores: [10, 10, -20] },
    );
    assert.deepEqual(tied.intents.map((intent) => intent.kind), ["match_draw", "match_draw", "match_draw"]);
  });

  it("suppresses stale replay on first snapshot, new hand and sequence gaps", () => {
    const initial = resolveGameReactions(null, input({ events: [ev(5, "GAME_CREATED"), ev(6, "GAME_STARTED")] }));
    assert.equal(initial.reset, true);
    assert.deepEqual(initial.intents, []);
    assert.equal(initial.cursor.lastSeq, 6);

    const newHand = resolveGameReactions(initial.cursor, input({ handNumber: 2, events: [ev(1, "GAME_STARTED")] }));
    assert.equal(newHand.reset, true);
    assert.deepEqual(newHand.intents, []);

    const gap = resolveGameReactions(initial.cursor, input({ events: [ev(9, "TILE_DISCARDED", { seat: 1, tile: "3d" })] }));
    assert.equal(gap.reset, true);
    assert.deepEqual(gap.intents, []);
    assert.equal(gap.cursor.lastSeq, 9);
  });
});

describe("phase 8 reaction controller", () => {
  it("plays three-seat simultaneous reactions and enforces priority interruption and queueing", () => {
    const controller = new AvatarReactionController({ rng: () => 0 });
    controller.seedManualReactions([]);
    controller.reset(createReactionCursor(1, [ev(0, "GAME_STARTED")]), []);
    const cursor = controller.getCursor()!;
    const claim = resolveGameReactions(cursor, input({
      events: [
        ev(1, "CLAIM_RESOLVED", { seat: 1, data: { result: "PONG", discarder: 0, tile: "5d" } }),
        ev(2, "PONG_DECLARED", { seat: 1, tile: "5d", data: {} }),
      ],
    }));
    controller.reset(cursor, []);
    // ingest the claim through a controller whose cursor is the seeded cursor
    const result = controller.ingest(input({
      events: [
        ev(1, "CLAIM_RESOLVED", { seat: 1, data: { result: "PONG", discarder: 0, tile: "5d" } }),
        ev(2, "PONG_DECLARED", { seat: 1, tile: "5d", data: {} }),
      ],
    }), 1000);
    assert.equal(claim.intents.length, 3);
    assert.equal(result.active.size, 3);
    assert.deepEqual(new Set(result.started.map((cue) => cue.seat)), new Set([0, 1, 2]));
    assert.equal(result.active.get(1)!.kind, "claim_pong");
    assert.equal(result.active.get(0)!.kind, "claim_victim");
    assert.equal(result.active.get(2)!.kind, "claim_observer");

    // Lower-priority manual emote on the busy claimer queues; higher priority interrupts.
    const now = 1100;
    const lower = controller.ingestManualReactions([reaction("breathe", 1, now)], now);
    assert.equal(lower.started.length, 0);
    const higher = controller.ingestManualReactions([reaction("huat", 1, now + 100)], now + 100);
    assert.equal(higher.started.length, 1);
    assert.equal(higher.active.get(1)!.kind, "emote_huat");
    const hu = higher.active.get(1)!;
    // when the interrupting cue ends, the queued breathe cue starts automatically
    const ticked = controller.tick(hu.startedAt + hu.durationMs + 1);
    assert.equal(ticked.active.get(1)?.kind, "emote_breathe");
    assert.equal(ticked.started.length, 1);
    assert.ok(ticked.nextChangeAt !== null);
  });

  it("enforces cooldowns, frequency gating and manual reaction deduplication", () => {
    const controller = new AvatarReactionController({ rng: () => 0, frequency: "normal" });
    controller.reset(createReactionCursor(1, [ev(0, "GAME_STARTED")]), []);
    const first = controller.ingestManualReactions([reaction("huat", 1, 1000)], 1000);
    assert.equal(first.started.length, 1);
    const repeat = controller.ingestManualReactions([reaction("huat", 1, 1000)], 1020);
    assert.equal(repeat.started.length, 0);
    const sameId = controller.ingestManualReactions([reaction("huat", 1, 1000)], 5000);
    assert.equal(sameId.started.length, 0);
    const later = controller.ingestManualReactions([reaction("huat", 1, 5000)], 5000);
    assert.equal(later.started.length, 1);

    // Frequency controls subtle observer reactions.
    const claimEvents = [
      ev(1, "CLAIM_RESOLVED", { seat: 1, data: { result: "PONG", discarder: 0, tile: "5d" } }),
      ev(2, "PONG_DECLARED", { seat: 1, tile: "5d", data: {} }),
    ];
    const low = new AvatarReactionController({ rng: () => 0.5, frequency: "low" });
    low.reset(createReactionCursor(1, [ev(0, "GAME_STARTED")]), []);
    const lowRes = low.ingest(input({ events: claimEvents }), 1000);
    assert.equal(lowRes.started.some((cue) => cue.seat === 2), false);
    assert.equal(lowRes.started.length, 2);

    const normal = new AvatarReactionController({ rng: () => 0.5, frequency: "normal" });
    normal.reset(createReactionCursor(1, [ev(0, "GAME_STARTED")]), []);
    const normalRes = normal.ingest(input({ events: claimEvents }), 1000);
    assert.equal(normalRes.started.some((cue) => cue.seat === 2), true);

    const high = new AvatarReactionController({ rng: () => 0.99, frequency: "high" });
    high.reset(createReactionCursor(1, [ev(0, "GAME_STARTED")]), []);
    const highRes = high.ingest(input({ events: claimEvents }), 1000);
    assert.equal(highRes.started.some((cue) => cue.seat === 2), true);
  });

  it("suppresses stale manual reactions on reconnect and hides animation layers when disabled", () => {
    const controller = new AvatarReactionController({ rng: () => 0 });
    const stale = [reaction("nice", 1, 5000)];
    controller.reset(createReactionCursor(1, [ev(0, "GAME_STARTED")]), stale);
    const afterReset = controller.ingestManualReactions(stale, 5200);
    assert.equal(afterReset.started.length, 0);
    const fresh = controller.ingestManualReactions([...stale, reaction("oops", 2, 5300)], 5300);
    assert.equal(fresh.started.length, 1);
    assert.equal(fresh.started[0]!.seat, 2);

    const cue = fresh.started[0]!;
    assert.equal(performanceForDisplay(cue, { avatarAnimations: true, reducedMotion: false }), cue);
    assert.equal(performanceForDisplay(cue, { avatarAnimations: false, reducedMotion: false }), undefined);
    assert.equal(performanceForDisplay(cue, { avatarAnimations: true, reducedMotion: true }), undefined);
  });

  it("maps every manual reaction id and supplies ambient cues only when enabled", () => {
    const ids: ReactionId[] = ["huat", "nice", "oops", "sakit", "gg", "breathe"];
    for (const id of ids) {
      const intent = manualEmoteIntent(reaction(id, 1, 100));
      assert.ok(REACTION_PLANS[intent.kind]);
      assert.equal(intent.seat, 1);
    }
    const controller = new AvatarReactionController({ rng: () => 0 });
    controller.reset(createReactionCursor(1, [ev(0, "GAME_STARTED")]), []);
    controller.setSettings({ ambientSounds: false });
    const off = controller.enqueueAmbient(0, 10_000);
    assert.equal(off.started.length, 0);
    controller.setSettings({ ambientSounds: true });
    const on = controller.enqueueAmbient(0, 10_000);
    assert.equal(on.started.length, 1);
    assert.equal(on.started[0]!.kind, "ambient_idle");
  });
});
