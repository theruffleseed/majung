/**
 * Optional persistence. The server runs fully in memory when DATABASE_URL is not
 * set; when it is set, completed hands and matches are written through Prisma.
 * Database failures are logged and never interrupt a live room.
 */
import type { FanItem, Seat, Settlement } from "@maju-ng/mahjong-engine";

export interface HandPlayerRecord {
  seat: Seat;
  playerId: string;
  name: string;
}

export interface HandRecord {
  roomCode: string;
  rulesetId: string;
  rulesetVersion: string;
  seed: string;
  handNumber: number;
  roundWind: string;
  dealerSeat: Seat;
  outcome: "WIN" | "DRAW";
  winnerSeat: Seat | null;
  loserSeat: Seat | null;
  source: string | null;
  rawFan: number | null;
  paidFan: number | null;
  fanItems: FanItem[];
  settlements: Settlement[];
  matchScores: [number, number, number];
  matchComplete: boolean;
  players: HandPlayerRecord[];
  finishedAt: Date;
}

export interface MatchPlayerRecord {
  seat: Seat;
  playerId: string;
  name: string;
  finalScore: number;
  handsWon: number;
}

export interface MatchRecord {
  roomCode: string;
  rulesetId: string;
  rulesetVersion: string;
  seed: string;
  firstDealerSeat: Seat;
  matchScores: [number, number, number];
  winnerSeat: Seat | null;
  playerCount: number;
  players: MatchPlayerRecord[];
  finishedAt: Date;
}

export interface PlayerSeenRecord {
  playerId: string;
  name: string;
  seenAt: Date;
}

export interface RoomRecord {
  code: string;
  rulesetId: string;
  rulesetVersion: string;
  createdAt: Date;
}

export interface Persistence {
  roomCreated?(record: RoomRecord): void;
  playerSeen?(record: PlayerSeenRecord): void;
  recordHand(record: HandRecord): void;
  recordMatch(record: MatchRecord): void;
  close?(): Promise<void>;
}

export class NoopPersistence implements Persistence {
  roomCreated(_record: RoomRecord): void {}
  playerSeen(_record: PlayerSeenRecord): void {}
  recordHand(_record: HandRecord): void {}
  recordMatch(_record: MatchRecord): void {}
  async close(): Promise<void> {}
}

function logError(scope: string, error: unknown): void {
  console.error(`[persistence] ${scope} failed:`, error instanceof Error ? error.message : error);
}

/**
 * Adapter over a generated Prisma client. The client is loaded lazily through a
 * computed module name so the server still type-checks and runs when the Prisma
 * client has not been generated (for example in a memory-only deployment).
 */
export class PrismaPersistence implements Persistence {
  private readonly db: any;

  constructor(db: any) {
    this.db = db;
  }

  roomCreated(record: RoomRecord): void {
    this.db.roomRecord
      .upsert({
        where: { code: record.code },
        create: {
          code: record.code,
          rulesetId: record.rulesetId,
          rulesetVersion: record.rulesetVersion,
          createdAt: record.createdAt,
        },
        update: {},
      })
      .catch((error: unknown) => logError("roomCreated", error));
  }

  playerSeen(record: PlayerSeenRecord): void {
    this.db.guestSession
      .upsert({
        where: { playerId: record.playerId },
        create: { playerId: record.playerId, name: record.name, lastSeenAt: record.seenAt },
        update: { name: record.name, lastSeenAt: record.seenAt },
      })
      .catch((error: unknown) => logError("playerSeen", error));
  }

  recordHand(record: HandRecord): void {
    const write = async () => {
      const hand = await this.db.hand.create({
        data: {
          roomCode: record.roomCode,
          rulesetId: record.rulesetId,
          rulesetVersion: record.rulesetVersion,
          seed: record.seed,
          handNumber: record.handNumber,
          roundWind: record.roundWind,
          dealerSeat: record.dealerSeat,
          outcome: record.outcome,
          winnerSeat: record.winnerSeat,
          loserSeat: record.loserSeat,
          source: record.source,
          rawFan: record.rawFan,
          paidFan: record.paidFan,
          fanItems: record.fanItems,
          settlements: record.settlements,
          matchScores: record.matchScores,
          matchComplete: record.matchComplete,
          finishedAt: record.finishedAt,
          players: {
            create: record.players.map((player) => ({
              seat: player.seat,
              playerId: player.playerId,
              name: player.name,
            })),
          },
        },
      });
      await Promise.all(
        record.players.map((player) =>
          this.db.guestSession.upsert({
            where: { playerId: player.playerId },
            create: {
              playerId: player.playerId,
              name: player.name,
              lastSeenAt: record.finishedAt,
              handsPlayed: 1,
              handsWon: record.winnerSeat === player.seat && record.outcome === "WIN" ? 1 : 0,
            },
            update: {
              name: player.name,
              lastSeenAt: record.finishedAt,
              handsPlayed: { increment: 1 },
              handsWon:
                record.winnerSeat === player.seat && record.outcome === "WIN" ? { increment: 1 } : undefined,
            },
          }),
        ),
      );
      return hand;
    };
    write().catch((error: unknown) => logError("recordHand", error));
  }

  recordMatch(record: MatchRecord): void {
    this.db.matchRecord
      .create({
        data: {
          roomCode: record.roomCode,
          rulesetId: record.rulesetId,
          rulesetVersion: record.rulesetVersion,
          seed: record.seed,
          firstDealerSeat: record.firstDealerSeat,
          matchScores: record.matchScores,
          winnerSeat: record.winnerSeat,
          finishedAt: record.finishedAt,
          players: {
            create: record.players.map((player) => ({
              seat: player.seat,
              playerId: player.playerId,
              name: player.name,
              finalScore: player.finalScore,
              handsWon: player.handsWon,
            })),
          },
        },
      })
      .catch((error: unknown) => logError("recordMatch", error));
  }

  async close(): Promise<void> {
    try {
      await this.db.$disconnect?.();
    } catch (error) {
      logError("close", error);
    }
  }
}

/**
 * Build persistence from the environment. Returns NoopPersistence unless both
 * DATABASE_URL is present and a generated Prisma client can be imported.
 */
export async function createPersistenceFromEnv(env: NodeJS.ProcessEnv = process.env): Promise<Persistence> {
  if (!env.DATABASE_URL) return new NoopPersistence();
  try {
    // Computed specifier: avoids a hard build-time dependency on a generated client.
    const moduleName = "@prisma/client";
    const mod: any = await import(moduleName);
    const PrismaClient = mod?.PrismaClient ?? mod?.default?.PrismaClient;
    if (!PrismaClient) throw new Error("PrismaClient export not found");
    const db = new PrismaClient();
    return new PrismaPersistence(db);
  } catch (error) {
    console.warn(
      "[persistence] DATABASE_URL is set but @prisma/client is unavailable; running in memory only:",
      error instanceof Error ? error.message : error,
    );
    return new NoopPersistence();
  }
}
