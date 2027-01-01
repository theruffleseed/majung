import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  NoopPersistence,
  PrismaPersistence,
  createPersistenceFromEnv,
  type HandRecord,
  type MatchRecord,
} from "../src/persistence";

interface Call {
  model: string;
  op: string;
  args: any;
}

function mockDb() {
  const calls: Call[] = [];
  const record = (model: string) => ({
    create: (args: any) => {
      calls.push({ model, op: "create", args });
      return Promise.resolve({ id: `${model}-1` });
    },
    upsert: (args: any) => {
      calls.push({ model, op: "upsert", args });
      return Promise.resolve({});
    },
  });
  return {
    calls,
    db: {
      roomRecord: record("roomRecord"),
      guestSession: record("guestSession"),
      hand: record("hand"),
      matchRecord: record("matchRecord"),
    },
  };
}

const hand: HandRecord = {
  roomCode: "ABC234",
  rulesetId: "my-3p-kl",
  rulesetVersion: "1.0.0",
  seed: "deadbeef",
  handNumber: 3,
  roundWind: "E",
  dealerSeat: 0,
  outcome: "WIN",
  winnerSeat: 0,
  loserSeat: 2,
  source: "DISCARD",
  rawFan: 6,
  paidFan: 6,
  fanItems: [{ code: "ALL_TRIPLETS", label: "All Triplets", fan: 4 }],
  settlements: [{ from: 2, to: 0, amount: 12, reason: "WIN" }],
  matchScores: [12, -4, -8],
  matchComplete: false,
  players: [
    { seat: 0, playerId: "player-0001", name: "Aisyah" },
    { seat: 1, playerId: "player-0002", name: "Baljit" },
    { seat: 2, playerId: "player-0003", name: "Chong" },
  ],
  finishedAt: new Date("2026-12-01T10:00:00Z"),
};

const match: MatchRecord = {
  roomCode: "ABC234",
  rulesetId: "my-3p-kl",
  rulesetVersion: "1.0.0",
  seed: "deadbeef",
  firstDealerSeat: 0,
  matchScores: [40, -10, -30],
  winnerSeat: 0,
  playerCount: 3,
  players: [
    { seat: 0, playerId: "player-0001", name: "Aisyah", finalScore: 40, handsWon: 2 },
    { seat: 1, playerId: "player-0002", name: "Baljit", finalScore: -10, handsWon: 1 },
    { seat: 2, playerId: "player-0003", name: "Chong", finalScore: -30, handsWon: 0 },
  ],
  finishedAt: new Date("2026-12-01T10:30:00Z"),
};

async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 10));
}

describe("persistence", () => {
  it("NoopPersistence accepts every record and closes cleanly", async () => {
    const noop = new NoopPersistence();
    noop.roomCreated?.({ code: "ABC234", rulesetId: "my-3p-kl", rulesetVersion: "1.0.0", createdAt: new Date() });
    noop.playerSeen?.({ playerId: "player-0001", name: "Aisyah", seenAt: new Date() });
    noop.recordHand(hand);
    noop.recordMatch(match);
    await noop.close?.();
  });

  it("writes rooms and guest visits with upserts", async () => {
    const { calls, db } = mockDb();
    const persistence = new PrismaPersistence(db);
    persistence.roomCreated?.({
      code: "ABC234",
      rulesetId: "my-3p-kl",
      rulesetVersion: "1.0.0",
      createdAt: new Date("2026-12-01T09:00:00Z"),
    });
    persistence.playerSeen?.({ playerId: "player-0001", name: "Aisyah", seenAt: new Date() });
    await flush();
    const room = calls.find((c) => c.model === "roomRecord");
    assert.equal(room?.op, "upsert");
    assert.equal(room?.args.where.code, "ABC234");
    assert.equal(room?.args.create.rulesetId, "my-3p-kl");
    const guest = calls.find((c) => c.model === "guestSession");
    assert.equal(guest?.op, "upsert");
    assert.equal(guest?.args.where.playerId, "player-0001");
  });

  it("records a hand with nested players and updates guest tallies", async () => {
    const { calls, db } = mockDb();
    const persistence = new PrismaPersistence(db);
    persistence.recordHand(hand);
    await flush();

    const handCall = calls.find((c) => c.model === "hand");
    assert.ok(handCall);
    assert.equal(handCall.args.data.outcome, "WIN");
    assert.equal(handCall.args.data.players.create.length, 3);
    assert.equal(handCall.args.data.fanItems[0].code, "ALL_TRIPLETS");
    assert.equal(handCall.args.data.seed, "deadbeef");

    const guestCalls = calls.filter((c) => c.model === "guestSession");
    assert.equal(guestCalls.length, 3);
    const winner = guestCalls.find((c) => c.args.where.playerId === "player-0001");
    const loser = guestCalls.find((c) => c.args.where.playerId === "player-0002");
    assert.equal(winner?.args.update.handsWon.increment, 1);
    assert.equal(winner?.args.update.handsPlayed.increment, 1);
    assert.equal(loser?.args.update.handsWon, undefined);
    assert.equal(loser?.args.update.handsPlayed.increment, 1);
  });

  it("records a match with final scores", async () => {
    const { calls, db } = mockDb();
    const persistence = new PrismaPersistence(db);
    persistence.recordMatch(match);
    await flush();
    const call = calls.find((c) => c.model === "matchRecord");
    assert.ok(call);
    assert.equal(call.args.data.players.create.length, 3);
    assert.equal(call.args.data.players.create[0].finalScore, 40);
    assert.equal(call.args.data.winnerSeat, 0);
  });

  it("swallows database errors instead of throwing", async () => {
    const { db } = mockDb();
    const failing = { ...db, hand: { create: () => Promise.reject(new Error("db down")) } };
    const persistence = new PrismaPersistence(failing);
    const original = console.error;
    let logged = "";
    console.error = (...args: unknown[]) => {
      logged += args.map(String).join(" ");
    };
    try {
      persistence.recordHand(hand);
      await flush();
    } finally {
      console.error = original;
    }
    assert.match(logged, /recordHand failed/);
  });

  it("falls back to NoopPersistence without DATABASE_URL or a generated client", async () => {
    const noDb = await createPersistenceFromEnv({});
    assert.ok(noDb instanceof NoopPersistence);
    const noClient = await createPersistenceFromEnv({ DATABASE_URL: "postgres://localhost/majung" });
    assert.ok(noClient instanceof NoopPersistence);
  });
});
