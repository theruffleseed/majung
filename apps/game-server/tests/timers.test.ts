import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { matchMaker } from "@colyseus/core";
import { Client } from "@colyseus/sdk";
import { DEFAULT_AVATAR } from "@maju-ng/avatar-system";
import {
  PROTOCOL_VERSION,
  ROOM_NAME,
  type Seat,
  type TileKind,
} from "@maju-ng/shared-types";
import { getSelfActions, sortTiles } from "@maju-ng/mahjong-engine";
import { createGameServer, type GameServerHandle } from "../src/app";
import { NoopPersistence } from "../src/persistence";

/**
 * Timed integration tests. Room timers are scaled to 3% so real timeout paths
 * (auto-discard, auto-win, claim/robbery expiry, next-hand deadline) complete
 * in milliseconds instead of tens of seconds.
 */
const SCALE = 0.03;
const TURN_SECONDS = 10; // 300ms scaled
const CLAIM_MS = 12_000 * SCALE; // 360ms
const ROBBERY_MS = 10_000 * SCALE; // 300ms
const NEXT_HAND_SECONDS = 30; // 900ms scaled

interface TestClient {
  name: string;
  playerId: string;
  sdk: Client;
  room: any;
  welcome?: any;
  lobby?: any;
  snapshot?: any;
  errors: any[];
  chats: any[];
  reactions: any[];
}

let handle: GameServerHandle;
let url = "";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitFor<T>(check: () => T | null | undefined | false, label: string, timeoutMs = 5000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      let value: T | null | undefined | false;
      try {
        value = check();
      } catch (error) {
        reject(error);
        return;
      }
      if (value) {
        resolve(value as T);
        return;
      }
      if (Date.now() - started > timeoutMs) {
        reject(new Error(`Timed out waiting for: ${label}`));
        return;
      }
      setTimeout(tick, 5);
    };
    tick();
  });
}

function attach(client: TestClient): void {
  client.room.onMessage("welcome", (body: any) => {
    client.welcome = body;
  });
  client.room.onMessage("lobby", (body: any) => {
    client.lobby = body.room;
  });
  client.room.onMessage("snapshot", (body: any) => {
    client.snapshot = body.snapshot;
  });
  client.room.onMessage("chat", (body: any) => {
    client.chats.push(body.message);
  });
  client.room.onMessage("reaction", (body: any) => {
    client.reactions.push(body.reaction);
  });
  client.room.onMessage("error", (body: any) => {
    client.errors.push(body);
  });
}

function makeClient(name: string, index: number): TestClient {
  return {
    name,
    playerId: `timers_${name.toLowerCase()}_${index}`,
    sdk: new Client(url),
    room: null,
    errors: [],
    chats: [],
    reactions: [],
  };
}

function joinOptions(client: TestClient) {
  return {
    playerId: client.playerId,
    name: client.name,
    avatar: DEFAULT_AVATAR,
    protocolVersion: PROTOCOL_VERSION,
  };
}

async function openRoom(): Promise<{ code: string; host: TestClient; others: TestClient[]; room: any }> {
  const host = makeClient("Host", 1);
  host.room = await host.sdk.create(ROOM_NAME, joinOptions(host));
  attach(host);
  host.room.send("sync", {});
  await waitFor(() => host.welcome, "host welcome");
  const code: string = host.room.roomId ?? host.welcome.room.code;

  const others: TestClient[] = [];
  for (const [index, name] of ["Bala", "Chandran"].entries()) {
    const client = makeClient(name, index + 2);
    client.room = await client.sdk.joinById(code, joinOptions(client));
    attach(client);
    client.room.send("sync", {});
    await waitFor(() => client.welcome, `${name} welcome`);
    others.push(client);
  }

  host.room.send("settings", { settings: { turnSeconds: TURN_SECONDS, nextHandSeconds: NEXT_HAND_SECONDS } });
  await waitFor(
    () => (host.lobby?.settings.turnSeconds === TURN_SECONDS && host.lobby?.settings.nextHandSeconds === NEXT_HAND_SECONDS ? true : null),
    "settings applied",
  );
  for (const client of others) client.room.send("ready", { ready: true });
  await waitFor(
    () => {
      const seats = host.lobby?.seats ?? [];
      return seats.length === 3 && seats.every((seat: any) => seat && (seat.isHost || seat.ready)) ? true : null;
    },
    "all ready",
  );
  host.room.send("start-match", {});
  await waitFor(() => host.snapshot?.game.phase === "AWAITING_DISCARD", "match started");
  await waitFor(() => others.every((client) => client.snapshot?.game?.phase === "AWAITING_DISCARD"), "others started");

  const room: any = matchMaker.getLocalRoomById(code);
  assert.ok(room, "room instance is available in the local matchmaker");
  return { code, host, others, room };
}

async function closeRoom(host: TestClient, others: TestClient[]): Promise<void> {
  for (const client of [host, ...others]) {
    try {
      await client.room?.leave(true);
    } catch {
      // already closed
    }
  }
}

function clearTimers(room: any): void {
  room.clearActionTimers?.();
  room.clearNextHandTimer?.();
}

function injectWinningHand(room: any): void {
  clearTimers(room);
  const state = room.game;
  state.phase = "AWAITING_DISCARD";
  state.turnSeat = 0;
  state.claimWindow = undefined;
  state.robberyWindow = undefined;
  state.lastDiscard = undefined;
  const winning: TileKind[] = ["1d", "2d", "3d", "4d", "5d", "6d", "7d", "8d", "9d", "1d", "2d", "3d", "E", "E"];
  const dealer = state.players[0];
  dealer.hand = sortTiles(winning);
  dealer.melds = [];
  dealer.bonuses = [];
  dealer.offeredFei = [];
  dealer.discards = [];
  state.discardsMade = 0;
  state.drawFlags = {
    bonusReplacement: false,
    kongReplacement: false,
    kongChain: 0,
    bonusAfterKong: false,
    lastTileDraw: false,
    robAddedKong: false,
  };
  room.afterGameChange();
}

function injectClaimWindow(room: any): void {
  clearTimers(room);
  const state = room.game;
  state.phase = "CLAIM_WINDOW";
  state.turnSeat = 0;
  state.robberyWindow = undefined;
  state.claimWindow = {
    discarder: 0 as Seat,
    tile: "5d" as TileKind,
    firstDiscardOfHand: false,
    options: {
      1: { seat: 1 as Seat, canWin: false, pong: [], kong: false, chow: [] },
    },
    eligibleSeats: [1 as Seat],
    responses: {},
  };
  room.afterGameChange();
}

function injectRobberyWindow(room: any): void {
  clearTimers(room);
  const state = room.game;
  state.phase = "ROBBERY_WINDOW";
  state.turnSeat = 0;
  state.claimWindow = undefined;
  state.lastDiscard = undefined;
  const tile: TileKind = "E";
  const declarer = state.players[0];
  // Avoid an unrealistic duplicate count: drop any existing Easts first.
  declarer.hand = declarer.hand.filter((kind: TileKind) => kind !== tile);
  while (declarer.hand.length < 13) declarer.hand.push("9d");
  declarer.hand = sortTiles([...declarer.hand, tile]);
  declarer.melds = [
    {
      id: "injected-pong",
      type: "PONG",
      tiles: [tile, tile, tile],
      feiSlots: 0,
      concealed: false,
      claimed: true,
      from: 1,
    },
  ];
  state.phase = "ROBBERY_WINDOW";
  state.robberyWindow = {
    declarer: 0 as Seat,
    tile,
    meldIndex: 0,
    eligibleSeats: [1 as Seat],
    canWin: { 1: false },
    responses: {},
  };
  room.afterGameChange();
}

describe("server timers and timeout recovery", () => {
  before(async () => {
    handle = createGameServer({
      persistence: new NoopPersistence(),
      greet: false,
      timerScale: SCALE,
    });
    await handle.server.listen(0, "127.0.0.1");
    const address = handle.transport.server!.address();
    assert.ok(address && typeof address === "object");
    url = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await Promise.race([handle.server.gracefullyShutdown(false).catch(() => {}), delay(3000)]);
  });

  it("auto-discards for an idle player when the turn timer expires", async () => {
    const { host, others, room } = await openRoom();
    try {
      await waitFor(
        () => {
          const events = host.snapshot?.game.recentEvents ?? [];
          return events.some((event: any) => event.type === "TILE_DISCARDED" && event.seat === 0) ? true : null;
        },
        "auto-discard event for seat 0",
      );
      // The server moved play on without any client action.
      const events = host.snapshot.game.recentEvents;
      assert.ok(events.some((event: any) => event.type === "TILE_DISCARDED" && event.seat === 0));
      assert.ok(room.game.turnSeat !== 0 || room.game.phase === "CLAIM_WINDOW");
      assert.ok(["AWAITING_DISCARD", "CLAIM_WINDOW"].includes(host.snapshot.game.phase));
    } finally {
      await closeRoom(host, others);
    }
  });

  it("auto-wins when the turn timer expires on a winning hand, then starts the next hand", async () => {
    const { host, others, room } = await openRoom();
    try {
      injectWinningHand(room);
      await waitFor(
        () => {
          const snapshot = host.snapshot;
          return snapshot?.game.phase === "ROUND_COMPLETED" && snapshot.game.result ? snapshot : null;
        },
        "auto-win result",
        3000,
      ).catch((error) => {
        console.log("DEBUG auto-win fail", {
          phase: room.game.phase,
          turn: room.game.turnSeat,
          hand: room.players?.[0]?.hand ?? room.game.players[0].hand,
          canWin: getSelfActions(room.game).canWin,
          timer: Boolean(room.turnTimer),
          scale: room.timingScale,
          status: room.status,
          snapshotPhase: host.snapshot?.game?.phase,
          snapshotTurn: host.snapshot?.game?.turnSeat,
          events: room.game.recentEvents.slice(-6).map((e: any) => `${e.type}:${e.seat ?? ""}`),
        });
        throw error;
      });
      const result = host.snapshot.game.result;
      assert.equal(result.outcome, "WIN");
      assert.equal(result.winnerSeat, 0);
      assert.equal(result.source, "SELF_DRAW");
      assert.ok(result.rawFan >= 5);
      assert.ok(result.fanItems.length > 0);

      // Nobody votes for the next hand: the next-hand deadline starts it.
      await waitFor(
        () => {
          const snapshot = host.snapshot;
          return snapshot?.game.handNumber === 2 && snapshot.game.phase === "AWAITING_DISCARD" ? snapshot : null;
        },
        "next-hand deadline auto start",
        4000,
      ).catch((error) => {
        console.log("DEBUG next-hand fail", {
          handNumber: room.game.handNumber,
          phase: room.game.phase,
          nextTimer: Boolean(room.nextHandTimer),
          resultDeadlineAt: room.resultDeadlineAt,
          scale: room.timingScale,
          snapshot: { hand: host.snapshot?.game?.handNumber, phase: host.snapshot?.game?.phase },
        });
        throw error;
      });
      assert.equal(others.every((client) => client.snapshot?.game?.handNumber === 2), true);
      assert.equal(room.status, "PLAYING");
    } finally {
      await closeRoom(host, others);
    }
  });

  it("force-passes an idle claim window when its timer expires", async () => {
    const { host, others, room } = await openRoom();
    try {
      const injectedAt = Date.now();
      injectClaimWindow(room);
      // Still waiting just after injection; the timer has not fired yet.
      await delay(40);
      assert.equal(host.snapshot?.game?.phase, "CLAIM_WINDOW");
      assert.equal(host.snapshot.game.claimWindow.respondedSeats.length, 0);

      await waitFor(
        () => {
          const events = host.snapshot?.game.recentEvents ?? [];
          const resolved = events.find(
            (event: any) => event.type === "CLAIM_RESOLVED" && event.data?.result === "PASS" && event.data?.discarder === 0,
          );
          return resolved && host.snapshot.game.phase !== "CLAIM_WINDOW" ? resolved : null;
        },
        "claim window timeout",
        3000,
      );
      const elapsed = Date.now() - injectedAt;
      assert.ok(elapsed >= CLAIM_MS * 0.8, `claim window resolved suspiciously early (${elapsed}ms)`);
      assert.ok(elapsed < CLAIM_MS * 4, `claim window took too long (${elapsed}ms)`);
      assert.equal(room.game.claimWindow, undefined);
      // The injected window was for discarder 0, so play advances to another seat.
      assert.ok(
        host.snapshot.game.recentEvents.some(
          (event: any) => event.type === "CLAIM_RESOLVED" && event.data?.result === "PASS" && event.data?.discarder === 0,
        ),
      );
      assert.notEqual(room.game.turnSeat, 0);
    } finally {
      await closeRoom(host, others);
    }
  });

  it("force-passes an idle robbery window and completes the added Kong", async () => {
    const { host, others, room } = await openRoom();
    try {
      injectRobberyWindow(room);
      await delay(40);
      assert.equal(host.snapshot?.game?.phase, "ROBBERY_WINDOW");
      assert.ok(host.snapshot.game.robberyWindow);

      await waitFor(
        () => {
          const events = host.snapshot?.game.recentEvents ?? [];
          const resolved = events.find(
            (event: any) => event.type === "CLAIM_RESOLVED" && event.data?.robbery === true && event.data?.result === "PASS",
          );
          return resolved && host.snapshot.game.phase !== "ROBBERY_WINDOW" ? resolved : null;
        },
        "robbery window timeout",
        3000,
      );
      assert.equal(room.game.robberyWindow, undefined);
      const kong = room.game.players[0].melds.find((meld: any) => meld.id === "injected-pong");
      assert.equal(kong.type, "KONG");
      assert.equal(kong.added, true);
      // The added Kong paid the declarer (2 from each opponent) and drew a replacement tile.
      const settlement = room.game.settlements.find(
        (entry: any) => entry.reason === "KONG" && entry.to === 0 && entry.amount === 2,
      );
      assert.ok(settlement, "added Kong payment recorded");
      const events = host.snapshot.game.recentEvents;
      assert.ok(events.some((event: any) => event.type === "BONUS_REPLACED" && event.seat === 0));
    } finally {
      await closeRoom(host, others);
    }
  });

});
