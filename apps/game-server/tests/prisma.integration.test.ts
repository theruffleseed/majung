import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import type { HandRecord, MatchRecord } from "../src/persistence.ts";
import { NoopPersistence, PrismaPersistence, createPersistenceFromEnv } from "../src/persistence.ts";

/**
 * Optional database integration check. Run against a migrated PostgreSQL
 * database (or a Postgres wire-compatible server) with:
 *
 *   RUN_PRISMA_TESTS=1 DATABASE_URL=postgresql://... \
 *     pnpm --filter @maju-ng/game-server test
 *
 * Skipped in the normal test run because ordinary development uses the
 * in-memory server and the Prisma engine is platform-specific.
 */
const enabled = process.env.RUN_PRISMA_TESTS === "1" && Boolean(process.env.DATABASE_URL);

const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`.toUpperCase();
const roomCode = `T${stamp.slice(-5)}`;
const playerIds = [`prisma_${stamp}_a`, `prisma_${stamp}_b`, `prisma_${stamp}_c`];

function handRecord(): HandRecord {
  const finishedAt = new Date();
  return {
    roomCode,
    rulesetId: "my-3p-kl",
    rulesetVersion: "1.0.0",
    seed: `seed-${stamp}`,
    handNumber: 1,
    roundWind: "E",
    dealerSeat: 0,
    outcome: "WIN",
    winnerSeat: 0,
    loserSeat: 1,
    source: "DISCARD",
    rawFan: 6,
    paidFan: 6,
    fanItems: [{ code: "ALL_TRIPLETS", label: "All Triplets", fan: 3 }],
    settlements: [{ from: 1, to: 0, amount: 12, reason: "WIN" }],
    matchScores: [12, -12, 0],
    matchComplete: false,
    players: playerIds.map((playerId, seat) => ({
      seat: seat as 0 | 1 | 2,
      playerId,
      name: `Player ${seat + 1}`,
    })),
    finishedAt,
  };
}

function matchRecord(): MatchRecord {
  return {
    roomCode,
    rulesetId: "my-3p-kl",
    rulesetVersion: "1.0.0",
    seed: `match-${stamp}`,
    firstDealerSeat: 0,
    matchScores: [12, -12, 0],
    winnerSeat: 0,
    playerCount: 3,
    players: playerIds.map((playerId, seat) => ({
      seat: seat as 0 | 1 | 2,
      playerId,
      name: `Player ${seat + 1}`,
      finalScore: [12, -12, 0][seat],
      handsWon: seat === 0 ? 1 : 0,
    })),
    finishedAt: new Date(),
  };
}

describe("Prisma persistence integration", { skip: enabled ? false : "RUN_PRISMA_TESTS and DATABASE_URL are not set" }, () => {
  let db: any;
  let persistence: PrismaPersistence;

  after(async () => {
    if (!db) return;
    await db.matchRecord.deleteMany({ where: { roomCode } }).catch(() => {});
    await db.hand.deleteMany({ where: { roomCode } }).catch(() => {});
    await db.roomRecord.deleteMany({ where: { code: roomCode } }).catch(() => {});
    await db.guestSession.deleteMany({ where: { playerId: { in: playerIds } } }).catch(() => {});
    await persistence?.close?.();
  });

  async function waitForRow<T>(read: () => Promise<T | null>, label: string): Promise<T> {
    const started = Date.now();
    while (Date.now() - started < 8000) {
      const row = await read();
      if (row) return row;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`Timed out waiting for ${label}`);
  }

  it("writes room, guest, hand and match rows and reads them back", async () => {
    const { PrismaClient } = await import("@prisma/client");
    db = new PrismaClient();
    persistence = new PrismaPersistence(db);

    persistence.roomCreated?.({
      code: roomCode,
      rulesetId: "my-3p-kl",
      rulesetVersion: "1.0.0",
      createdAt: new Date(),
    });
    persistence.playerSeen?.({ playerId: playerIds[0], name: "Player 1", seenAt: new Date() });
    persistence.recordHand(handRecord());
    persistence.recordMatch(matchRecord());

    const room: any = await waitForRow(
      () => db.roomRecord.findUnique({ where: { code: roomCode } }),
      "room row",
    );
    assert.equal(room.rulesetId, "my-3p-kl");

    const guest: any = await waitForRow(
      () => db.guestSession.findUnique({ where: { playerId: playerIds[0] } }),
      "guest row",
    );
    assert.equal(guest.name, "Player 1");

    const hand: any = await waitForRow(
      () => db.hand.findFirst({ where: { roomCode }, include: { players: true } }),
      "hand row",
    );
    assert.equal(hand.outcome, "WIN");
    assert.equal(hand.winnerSeat, 0);
    assert.equal(hand.players.length, 3);
    assert.equal(hand.paidFan, 6);
    assert.equal(hand.fanItems[0].code, "ALL_TRIPLETS");
    assert.equal(hand.settlements[0].amount, 12);

    const match: any = await waitForRow(
      () => db.matchRecord.findFirst({ where: { roomCode }, include: { players: true } }),
      "match row",
    );
    assert.equal(match.winnerSeat, 0);
    assert.equal(match.players.length, 3);
    assert.equal(match.players.find((player: any) => player.seat === 0).finalScore, 12);

    // recordHand increments guest hand counters asynchronously.
    const updated: any = await waitForRow(
      async () => {
        const row = await db.guestSession.findUnique({ where: { playerId: playerIds[0] } });
        return row && row.handsPlayed >= 1 ? row : null;
      },
      "guest hand counter",
    );
    assert.equal(updated.handsPlayed, 1);
    assert.equal(updated.handsWon, 1);
  });

  it("selects PrismaPersistence from DATABASE_URL and falls back to no-op without it", async () => {
    const active = await createPersistenceFromEnv({ DATABASE_URL: process.env.DATABASE_URL });
    assert.ok(active instanceof PrismaPersistence);
    await active.close?.();

    const memory = await createPersistenceFromEnv({});
    assert.ok(memory instanceof NoopPersistence);
    await memory.close?.();
  });
});
