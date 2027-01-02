import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { Client } from "@colyseus/sdk";
import { DEFAULT_AVATAR } from "@maju-ng/avatar-system";
import { PROTOCOL_VERSION, ROOM_NAME } from "@maju-ng/shared-types";
import { createGameServer, type GameServerHandle } from "../src/app";

interface SoakPlayer {
  name: string;
  playerId: string;
  sdk: Client;
  room: any;
  welcome?: any;
  lobby?: any;
  snapshot?: any;
  errors: any[];
  dropped: number;
  reconnected: number;
  lastKey: string;
}

let handle: GameServerHandle;
let url = "";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitUntil<T>(
  check: () => T | undefined | false | null,
  label: string,
  timeoutMs = 30_000,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      let value: T | undefined | false | null;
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

function attach(player: SoakPlayer): void {
  const room = player.room;
  room.onMessage("welcome", (body: any) => {
    player.welcome = body;
    player.lobby = body.room;
    if (body.snapshot) player.snapshot = body.snapshot;
  });
  room.onMessage("lobby", (body: any) => {
    player.lobby = body.room;
  });
  room.onMessage("snapshot", (body: any) => {
    player.snapshot = body.snapshot;
  });
  room.onMessage("error", (body: any) => {
    player.errors.push(body);
  });
  room.onDrop(() => {
    player.dropped += 1;
  });
  room.onReconnect(() => {
    player.reconnected += 1;
    room.send("sync", {});
  });
}

function makePlayer(name: string, id: string): SoakPlayer {
  return {
    name,
    playerId: `soak_${id}`,
    sdk: new Client(url),
    room: null,
    errors: [],
    dropped: 0,
    reconnected: 0,
    lastKey: "",
  };
}

function joinOptions(player: SoakPlayer) {
  return {
    playerId: player.playerId,
    name: player.name,
    avatar: DEFAULT_AVATAR,
    protocolVersion: PROTOCOL_VERSION,
  };
}

function actOnSnapshot(player: SoakPlayer): void {
  const snapshot = player.snapshot;
  if (!snapshot) return;
  const game = snapshot.game;
  if (game.phase === "ROUND_COMPLETED") return;
  const me = snapshot.choices.seat;
  const lastEvent = game.recentEvents.length > 0 ? game.recentEvents[game.recentEvents.length - 1].seq : 0;
  const key = `${lastEvent}|${game.phase}|${game.turnSeat}|${JSON.stringify(snapshot.choices)}|${game.players[me].hand.length}|${game.wallRemaining}`;
  if (key === player.lastKey) return;
  player.lastKey = key;
  const send = (action: unknown) => player.room.send("action", { action });

  if (game.phase === "AWAITING_DISCARD" && game.turnSeat === me) {
    const self = snapshot.choices.selfActions;
    if (!self) return;
    if (self.canWin) return send({ type: "WIN" });
    const hand: string[] = game.players[me].hand;
    const forbidden: string[] = self.forbiddenDiscards ?? [];
    const tile =
      hand.find((t) => !forbidden.includes(t) && t !== "FEI" && !/^[FSAP]\d$/.test(t)) ??
      hand.find((t) => !forbidden.includes(t));
    if (tile) send({ type: "DISCARD", tile });
    return;
  }
  if (game.phase === "CLAIM_WINDOW" && snapshot.choices.claimOption) {
    const option = snapshot.choices.claimOption;
    if (option.canWin) return send({ type: "CLAIM_RESPONSE", response: { type: "WIN" } });
    if (option.kong) return send({ type: "CLAIM_RESPONSE", response: { type: "KONG" } });
    if (option.pong.length) {
      return send({ type: "CLAIM_RESPONSE", response: { type: "PONG", feiSlots: option.pong[0].feiSlots } });
    }
    if (option.chow.length) {
      const chow = option.chow[0];
      return send({
        type: "CLAIM_RESPONSE",
        response: {
          type: "CHOW",
          sequenceStart: chow.sequenceStart,
          feiSlots: chow.feiSlots,
          representKind: chow.representKind,
        },
      });
    }
    return send({ type: "CLAIM_RESPONSE", response: { type: "PASS" } });
  }
  if (game.phase === "ROBBERY_WINDOW" && snapshot.choices.robberyCanWin !== undefined) {
    send({ type: "ROBBERY_RESPONSE", response: { type: snapshot.choices.robberyCanWin ? "WIN" : "PASS" } });
  }
}

function assertSanitized(players: SoakPlayer[]): void {
  for (const player of players) {
    assert.equal(player.errors.length, 0, `${player.name} errors: ${JSON.stringify(player.errors)}`);
    const snapshot = player.snapshot;
    assert.ok(snapshot);
    const me = snapshot.choices.seat;
    for (const other of snapshot.game.players) {
      if (other.seat === me) assert.ok(Array.isArray(other.hand));
      else assert.equal("hand" in other, false);
    }
    const serialized = JSON.stringify(snapshot);
    assert.equal(serialized.includes('"seed"'), false);
    assert.equal(serialized.includes('"wallHead"'), false);
    assert.equal(serialized.includes('"wall"'), false);
  }
}

function playHand(players: SoakPlayer[], label: string): Promise<void> {
  return waitUntil(
    () => {
      for (const player of players) {
        actOnSnapshot(player);
        if (player.errors.length > 0) {
          throw new Error(`${player.name} error during ${label}: ${JSON.stringify(player.errors[player.errors.length - 1])}`);
        }
      }
      return players.every((player) => player.snapshot?.game?.phase === "ROUND_COMPLETED") ? true : null;
    },
    `${label} round completion`,
  ).then(() => undefined);
}

async function openRoom(roomIndex: number): Promise<{ players: SoakPlayer[]; code: string }> {
  const players = [
    makePlayer(`SoakHost${roomIndex}`, `host_${roomIndex}`),
    makePlayer(`SoakGuestA${roomIndex}`, `guest_a_${roomIndex}`),
    makePlayer(`SoakGuestB${roomIndex}`, `guest_b_${roomIndex}`),
  ];
  const host = players[0]!;
  host.room = await host.sdk.create(ROOM_NAME, joinOptions(host));
  attach(host);
  host.room.send("sync", {});
  await waitUntil(() => host.welcome, `${host.name} welcome`);
  const code: string = host.room.roomId ?? host.welcome.room.code;

  for (const guest of players.slice(1)) {
    guest.room = await guest.sdk.joinById(code, joinOptions(guest));
    attach(guest);
    guest.room.send("sync", {});
    await waitUntil(() => guest.welcome, `${guest.name} welcome`);
    guest.room.send("ready", { ready: true });
  }
  await waitUntil(
    () => {
      const seats = host.lobby?.seats ?? [];
      return seats.length === 3 && seats.every((seat: any) => seat && (seat.isHost || seat.ready)) ? true : null;
    },
    `${host.name} all ready`,
  );
  host.room.send("start-match", {});
  await waitUntil(
    () => players.every((player) => player.snapshot?.game?.phase === "AWAITING_DISCARD"),
    `${host.name} match start`,
  );
  return { players, code };
}

async function leaveAll(players: SoakPlayer[]): Promise<void> {
  await Promise.all(
    players.map(async (player) => {
      try {
        await player.room?.leave(true);
      } catch {
        // already left
      }
    }),
  );
}

describe("game server soak and concurrent load", () => {
  before(async () => {
    handle = createGameServer({ greet: false });
    await handle.server.listen(0, "127.0.0.1");
    const address = handle.transport.server!.address();
    assert.ok(address && typeof address === "object");
    url = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await Promise.race([
      handle.server.gracefullyShutdown(false).catch(() => {}),
      delay(3000),
    ]);
  });

  it("runs three concurrent three-player rooms through two hands, a reconnect and cleanup", async () => {
    const rooms = await Promise.all([openRoom(0), openRoom(1), openRoom(2)]);
    assert.equal(new Set(rooms.map((room) => room.code)).size, 3);

    // First hand in all rooms concurrently.
    await Promise.all(rooms.map((room, index) => playHand(room.players, `room ${index} hand 1`)));
    for (const room of rooms) {
      assertSanitized(room.players);
      for (const player of room.players) {
        assert.equal(player.snapshot.game.handNumber, 1);
        assert.equal(player.snapshot.game.matchScores.reduce((a: number, b: number) => a + b, 0), 0);
      }
    }

    // Transparent reconnect on a guest while the other rooms are active.
    const reconnectTarget = rooms[0]!.players[1]!;
    reconnectTarget.room.reconnection.minUptime = 0;
    reconnectTarget.room.reconnection.minDelay = 20;
    reconnectTarget.room.reconnection.maxDelay = 60;
    const beforeDropped = reconnectTarget.dropped;
    const beforeReconnected = reconnectTarget.reconnected;
    void reconnectTarget.room.leave(false);
    await waitUntil(() => reconnectTarget.dropped > beforeDropped, "guest drop");
    await waitUntil(() => reconnectTarget.reconnected > beforeReconnected, "guest auto reconnect", 12_000);
    await waitUntil(() => reconnectTarget.welcome && reconnectTarget.snapshot, "guest resynced");
    assertSanitized(rooms[0]!.players);

    // Second hand in all rooms concurrently.
    for (const room of rooms) {
      for (const player of room.players) {
        player.lastKey = "";
        player.room.send("next-hand", {});
      }
    }
    await waitUntil(
      () =>
        rooms.every((room) =>
          room.players.every(
            (player) =>
              player.snapshot?.game?.handNumber === 2 &&
              player.snapshot.game.phase !== "ROUND_COMPLETED",
          ),
        )
          ? true
          : null,
      "all rooms hand 2 started",
    );
    await Promise.all(rooms.map((room, index) => playHand(room.players, `room ${index} hand 2`)));
    for (const room of rooms) {
      assertSanitized(room.players);
      for (const player of room.players) {
        assert.equal(player.snapshot.game.handNumber, 2);
        assert.equal(player.snapshot.game.matchScores.reduce((a: number, b: number) => a + b, 0), 0);
      }
    }

    // All rooms clean up after every client leaves.
    for (const room of rooms) await leaveAll(room.players);
    await waitUntil(
      async () => {
        const health: any = await fetch(`${url}/health`).then((r) => r.json());
        return health.rooms === 0 ? true : null;
      },
      "all rooms disposed",
      10_000,
    );
  });
});
