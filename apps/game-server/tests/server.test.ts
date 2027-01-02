import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@colyseus/sdk";
import { DEFAULT_AVATAR } from "@maju-ng/avatar-system";
import {
  CLAIM_WINDOW_SECONDS,
  PROTOCOL_VERSION,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_NAME,
  type ClaimOption,
} from "@maju-ng/shared-types";
import { createGameServer, type GameServerHandle } from "../src/app";
import { normalizeRoomCode } from "../src/codes";
import type { HandRecord, MatchRecord, Persistence } from "../src/persistence";

class RecordingPersistence implements Persistence {
  hands: HandRecord[] = [];
  matches: MatchRecord[] = [];
  rooms: string[] = [];
  roomCreated(record: { code: string }): void {
    this.rooms.push(record.code);
  }
  playerSeen(): void {}
  recordHand(record: HandRecord): void {
    this.hands.push(record);
  }
  recordMatch(record: MatchRecord): void {
    this.matches.push(record);
  }
}

interface TestPlayer {
  name: string;
  playerId: string;
  sdk: Client;
  room: any;
  welcome?: any;
  lobby?: any;
  snapshot?: any;
  errors: Array<{ code: string; message: string; requestId?: string }>;
  chats: any[];
  reactions: any[];
  dropped: number;
  reconnected: number;
  lastHandledKey: string;
  onAny: () => void;
}

const players: TestPlayer[] = [];
let handle: GameServerHandle;
let url = "";
let roomCode = "";
let persistence: RecordingPersistence;

function waitUntil<T>(check: () => T | undefined | false | null, label: string, timeoutMs = 8000): Promise<T> {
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
        resolve(value);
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

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function attach(player: TestPlayer): void {
  const room = player.room;
  room.onMessage("welcome", (body: any) => {
    player.welcome = body;
    player.lobby = body.room;
    if (body.snapshot) player.snapshot = body.snapshot;
    player.onAny();
  });
  room.onMessage("lobby", (body: any) => {
    player.lobby = body.room;
    player.onAny();
  });
  room.onMessage("snapshot", (body: any) => {
    player.snapshot = body.snapshot;
    player.onAny();
  });
  room.onMessage("error", (body: any) => {
    player.errors.push(body);
    player.onAny();
  });
  room.onMessage("chat", (body: any) => {
    player.chats.push(body.message);
    player.onAny();
  });
  room.onMessage("reaction", (body: any) => {
    player.reactions.push(body.reaction);
    player.onAny();
  });
  room.onReconnect(() => {
    player.reconnected += 1;
    room.send("sync", {});
    player.onAny();
  });
  room.onDrop(() => {
    player.dropped += 1;
    player.onAny();
  });
  room.onLeave(() => {
    player.onAny();
  });
}

function makePlayer(name: string, playerId: string, sdk: Client, room: any): TestPlayer {
  const player: TestPlayer = {
    name,
    playerId,
    sdk,
    room,
    errors: [],
    chats: [],
    reactions: [],
    dropped: 0,
    reconnected: 0,
    lastHandledKey: "",
    onAny: () => {},
  };
  attach(player);
  players.push(player);
  return player;
}

function joinOptions(player: TestPlayer, extra: Record<string, unknown> = {}) {
  return {
    playerId: player.playerId,
    name: player.name,
    avatar: DEFAULT_AVATAR,
    protocolVersion: PROTOCOL_VERSION,
    ...extra,
  };
}

async function sync(player: TestPlayer): Promise<void> {
  player.room.send("sync", {});
  await waitUntil(() => player.welcome, `${player.name} welcome`);
}

async function createRoom(player: TestPlayer): Promise<void> {
  player.sdk = new Client(url);
  player.room = await player.sdk.create(ROOM_NAME, joinOptions(player));
  attach(player);
  await sync(player);
}

async function joinRoom(player: TestPlayer, code: string, extra: Record<string, unknown> = {}): Promise<void> {
  player.sdk = new Client(url);
  player.room = await player.sdk.joinById(code, joinOptions(player, extra));
  attach(player);
  await sync(player);
}

function playerBySeatList(): TestPlayer[] {
  return players.filter((p) => p.lobby !== undefined);
}

/** One deterministic bot step: win if possible, otherwise discard or answer claims. */
function actOnSnapshot(player: TestPlayer): void {
  const snapshot = player.snapshot;
  if (!snapshot) return;
  const game = snapshot.game;
  if (game.phase === "ROUND_COMPLETED") return;
  const me = snapshot.choices.seat;
  const lastEvent = game.recentEvents.length > 0 ? game.recentEvents[game.recentEvents.length - 1].seq : 0;
  const key = `${lastEvent}|${game.phase}|${game.turnSeat}|${JSON.stringify(snapshot.choices)}|${game.players[me].hand.length}|${game.wallRemaining}`;
  if (key === player.lastHandledKey) return;
  player.lastHandledKey = key;

  const send = (action: unknown) => player.room.send("action", { action });

  if (game.phase === "AWAITING_DISCARD" && game.turnSeat === me) {
    const self = snapshot.choices.selfActions;
    if (!self) return;
    if (self.canWin) {
      send({ type: "WIN" });
      return;
    }
    const hand: string[] = game.players[me].hand;
    const forbidden: string[] = self.forbiddenDiscards ?? [];
    const isBonusLike = (t: string) => t === "FEI" || /^[FSAP]\d$/.test(t);
    const tile =
      hand.find((t) => !forbidden.includes(t) && !isBonusLike(t)) ??
      hand.find((t) => !forbidden.includes(t));
    if (tile) send({ type: "DISCARD", tile });
    return;
  }

  if (game.phase === "CLAIM_WINDOW" && snapshot.choices.claimOption) {
    const option: ClaimOption = snapshot.choices.claimOption;
    const respond = (response: unknown) => send({ type: "CLAIM_RESPONSE", response });
    if (option.canWin) respond({ type: "WIN" });
    else if (option.pong.length > 0) respond({ type: "PONG", feiSlots: option.pong[0].feiSlots });
    else if (option.kong) respond({ type: "KONG" });
    else if (option.chow.length > 0) {
      const chow = option.chow[0];
      respond({
        type: "CHOW",
        sequenceStart: chow.sequenceStart,
        feiSlots: chow.feiSlots,
        representKind: chow.representKind,
      });
    } else respond({ type: "PASS" });
    return;
  }

  if (game.phase === "ROBBERY_WINDOW" && snapshot.choices.robberyCanWin !== undefined) {
    send({ type: "ROBBERY_RESPONSE", response: { type: snapshot.choices.robberyCanWin ? "WIN" : "PASS" } });
  }
}

function runBotsUntilRoundComplete(botPlayers: TestPlayer[]): Promise<void> {
  return waitUntil(
    () => {
      for (const p of botPlayers) {
        actOnSnapshot(p);
        if (p.errors.length > 0) {
          throw new Error(`${p.name} received an error: ${JSON.stringify(p.errors[p.errors.length - 1])}`);
        }
      }
      return botPlayers.every((p) => p.snapshot?.game?.phase === "ROUND_COMPLETED") ? true : null;
    },
    "round completion",
    30000,
  ).then(() => undefined);
}

describe("Maju-ng game server", () => {
  before(async () => {
    persistence = new RecordingPersistence();
    handle = createGameServer({ persistence, greet: false });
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

  it("normalises room codes", () => {
    const sample = "ABCDEFGH".slice(0, ROOM_CODE_LENGTH);
    // Codes never contain ambiguous characters; build a valid one from the alphabet.
    const code = ROOM_CODE_ALPHABET.slice(0, ROOM_CODE_LENGTH);
    assert.equal(normalizeRoomCode(` ${code.toLowerCase().slice(0, 3)}-${code.toLowerCase().slice(3)} `), code);
    assert.equal(normalizeRoomCode("short"), null);
    assert.equal(normalizeRoomCode("ABCDE0"), null);
    assert.equal(normalizeRoomCode(123456), null);
    assert.equal(sample.length, 6);
  });

  it("serves health and rejects unknown rooms", async () => {
    const health: any = await fetch(`${url}/health`).then((r) => r.json());
    assert.equal(health.ok, true);
    assert.equal(health.protocolVersion, PROTOCOL_VERSION);
    assert.equal(health.ruleset.id, "my-3p-kl");
    const missing = await fetch(`${url}/rooms/ZZZZZZ`);
    assert.equal(missing.status, 404);
    const bad = await fetch(`${url}/rooms/nope`);
    assert.equal(bad.status, 400);
  });

  const host: TestPlayer = {
    name: "Aisyah",
    playerId: "player-host-0001",
    sdk: undefined as unknown as Client,
    room: undefined,
    errors: [],
    chats: [],
    reactions: [],
    dropped: 0,
    reconnected: 0,
    lastHandledKey: "",
    onAny: () => {},
  };
  const bob: TestPlayer = {
    name: "Baljit",
    playerId: "player-bob-000002",
    sdk: undefined as unknown as Client,
    room: undefined,
    errors: [],
    chats: [],
    reactions: [],
    dropped: 0,
    reconnected: 0,
    lastHandledKey: "",
    onAny: () => {},
  };
  const charlie: TestPlayer = {
    name: "Chong",
    playerId: "player-charlie-003",
    sdk: undefined as unknown as Client,
    room: undefined,
    errors: [],
    chats: [],
    reactions: [],
    dropped: 0,
    reconnected: 0,
    lastHandledKey: "",
    onAny: () => {},
  };

  it("creates a room with a six-character code and reports it over HTTP", async () => {
    host.sdk = new Client(url);
    host.room = await host.sdk.create(ROOM_NAME, joinOptions(host));
    attach(host);
    players.push(host);
    roomCode = host.room.roomId;
    assert.equal(roomCode.length, ROOM_CODE_LENGTH);
    for (const ch of roomCode) assert.ok(ROOM_CODE_ALPHABET.includes(ch));
    await sync(host);
    assert.equal(host.welcome.seat, 0);
    assert.equal(host.welcome.isHost, true);
    assert.ok(host.welcome.resumeKey.length >= 16);
    assert.equal(host.lobby.code, roomCode);
    assert.equal(host.lobby.status, "LOBBY");
    assert.equal(host.lobby.ruleset.id, "my-3p-kl");
    assert.equal(host.lobby.seats[0].name, "Aisyah");

    const probe: any = await fetch(`${url}/rooms/${roomCode}`).then((r) => r.json());
    assert.equal(probe.exists, true);
    assert.equal(probe.status, "LOBBY");
    assert.equal(probe.occupied, 1);
    assert.deepEqual(persistence.rooms, [roomCode]);
  });

  it("rejects a join with a bad payload, fills three seats and refuses a fourth", async () => {
    const sdk = new Client(url);
    await assert.rejects(
      () => sdk.joinById(roomCode, { name: "Ghost", protocolVersion: PROTOCOL_VERSION }),
      /BAD_REQUEST|invalid|join/i,
    );

    bob.sdk = new Client(url);
    bob.room = await bob.sdk.joinById(roomCode, joinOptions(bob));
    attach(bob);
    players.push(bob);
    await sync(bob);
    assert.equal(bob.welcome.seat, 1);
    assert.equal(bob.welcome.isHost, false);

    charlie.sdk = new Client(url);
    charlie.room = await charlie.sdk.joinById(roomCode, joinOptions(charlie));
    attach(charlie);
    players.push(charlie);
    await sync(charlie);
    assert.equal(charlie.welcome.seat, 2);

    await waitUntil(() => host.lobby.seats.every((s: any) => s !== null), "all seats filled");
    assert.equal(host.lobby.seats[1].name, "Baljit");

    const fourth = new Client(url);
    await assert.rejects(
      () => fourth.joinById(roomCode, {
        playerId: "player-dave-000004",
        name: "Dave",
        avatar: DEFAULT_AVATAR,
        protocolVersion: PROTOCOL_VERSION,
      }),
    );
    const probe: any = await fetch(`${url}/rooms/${roomCode}`).then((r) => r.json());
    assert.equal(probe.occupied, 3);
  });

  it("enforces host-only controls and ready checks", async () => {
    bob.room.send("settings", { settings: { turnSeconds: 15 } });
    await waitUntil(() => bob.errors.some((e) => e.code === "NOT_HOST"), "NOT_HOST error");

    host.room.send("start-match", {});
    await waitUntil(() => host.errors.some((e) => e.code === "PLAYERS_NOT_READY"), "PLAYERS_NOT_READY error");

    bob.room.send("ready", { ready: true });
    await waitUntil(() => host.lobby.seats[1].ready === true, "bob ready broadcast");
    host.room.send("start-match", {});
    await waitUntil(() => host.errors.filter((e) => e.code === "PLAYERS_NOT_READY").length === 2, "second ready error");

    charlie.room.send("ready", { ready: true });
    await waitUntil(() => host.lobby.seats[2].ready === true, "charlie ready broadcast");

    host.room.send("profile", { name: "  Aisyah\t binti  Ali  ", avatar: { ...DEFAULT_AVATAR, outfit: { ...DEFAULT_AVATAR.outfit!, topColor: "coral" } } });
    await waitUntil(() => host.lobby.seats[0].name === "Aisyah binti Ali", "profile sanitised");
    assert.equal(host.lobby.seats[0].avatar.topColor, "coral");
  });

  it("starts the match and hides everyone else's tiles", async () => {
    host.lastHandledKey = "";
    host.room.send("start-match", {});
    await waitUntil(() => host.lobby.status === "PLAYING", "match started");
    await waitUntil(
      () => [host, bob, charlie].every((p) => p.snapshot?.game && !p.snapshot.game.matchComplete),
      "initial snapshots",
    );

    for (const player of [host, bob, charlie]) {
      const snapshot = player.snapshot;
      const seat = snapshot.choices.seat;
      assert.equal(snapshot.game.viewerSeat, seat);
      assert.equal(snapshot.game.phase, "AWAITING_DISCARD");
      for (const other of snapshot.game.players) {
        if (other.seat === seat) {
          assert.ok(Array.isArray(other.hand));
          assert.equal(other.hand.length, seat === 0 ? 14 : 13);
        } else {
          assert.equal("hand" in other, false);
          assert.equal(typeof other.handCount, "number");
        }
      }
      const serialized = JSON.stringify(snapshot);
      assert.equal(serialized.includes('"seed"'), false);
      assert.equal(serialized.includes("wallHead"), false);
    }
    assert.ok(host.snapshot.turnDeadlineAt > Date.now());
    assert.ok(host.snapshot.choices.selfActions);
    assert.equal(host.snapshot.game.turnSeat, 0);
  });

  it("rejects an out-of-turn action with the request id", async () => {
    bob.room.send("action", { action: { type: "DISCARD", tile: "1d" }, requestId: "req-bob-1" });
    const error = await waitUntil(
      () => bob.errors.find((e) => e.requestId === "req-bob-1"),
      "out of turn error",
    );
    assert.equal(error.code, "NOT_YOUR_TURN");
  });

  it("plays a full hand to settlement without leaking private data", async () => {
    for (const player of [host, bob, charlie]) {
      player.lastHandledKey = "";
      player.errors = [];
    }
    const botPlayers = [host, bob, charlie];
    await runBotsUntilRoundComplete(botPlayers);
    await waitUntil(() => persistence.hands.length === 1, "hand persisted");

    const record = persistence.hands[0];
    assert.equal(record.handNumber, 1);
    assert.equal(record.rulesetId, "my-3p-kl");
    assert.ok(record.outcome === "WIN" || record.outcome === "DRAW");
    assert.equal(record.players.length, 3);
    assert.equal(record.matchComplete, false);

    for (const player of botPlayers) {
      const snapshot = player.snapshot;
      assert.equal(snapshot.game.phase, "ROUND_COMPLETED");
      assert.ok(snapshot.game.result);
      const total = snapshot.game.matchScores.reduce((sum: number, x: number) => sum + x, 0);
      assert.equal(total, 0);
      assert.equal(snapshot.resultDeadlineAt > Date.now(), true);
      const serialized = JSON.stringify(snapshot);
      assert.equal(serialized.includes('"seed"'), false);
    }
    assert.equal(persistence.matches.length, 0);
  });

  it("starts the next hand when every connected player is ready", async () => {
    const before = host.snapshot.game.recentEvents.length;
    for (const player of [host, bob, charlie]) {
      player.room.send("next-hand", {});
    }
    await waitUntil(
      () => host.snapshot?.game?.handNumber === 2 && host.snapshot.game.phase !== "ROUND_COMPLETED",
      "hand 2 started",
    );
    assert.equal(host.snapshot.game.handNumber, 2);
    assert.ok(host.snapshot.game.phase === "AWAITING_DISCARD" || host.snapshot.game.phase === "CLAIM_WINDOW");
    assert.equal(charlie.snapshot.game.handNumber, 2);
    assert.ok(before >= 0);
    for (const player of [host, bob, charlie]) player.lastHandledKey = "";
  });

  it("relays quick and free-text chat and reactions", async () => {
    host.chats = [];
    bob.chats = [];
    bob.room.send("chat", { kind: "quick", quickId: "huat" });
    await waitUntil(() => host.chats.some((c) => c.text === "Huat ah!" && c.kind === "quick"), "quick chat");
    bob.room.send("chat", { kind: "text", text: "  good\u0000game  " });
    await waitUntil(() => host.chats.some((c) => c.kind === "text" && c.text === "good game"), "text chat sanitised");
    await delay(50);
    const before = host.chats.length;
    bob.room.send("chat", { kind: "text", text: "   " });
    await waitUntil(() => bob.errors.some((e) => e.code === "BAD_REQUEST"), "empty chat rejected");
    assert.equal(host.chats.length, before);

    host.reactions = [];
    bob.reactions = [];
    charlie.room.send("reaction", { id: "huat" });
    await waitUntil(() => host.reactions.some((r) => r.id === "huat" && r.seat === 2), "reaction relayed");
    charlie.room.send("reaction", { id: "nope" });
    await waitUntil(() => charlie.errors.some((e) => e.code === "BAD_REQUEST"), "unknown reaction rejected");
  });

  it("reconnects repeated dropped connections transparently", async () => {
    // The SDK refuses automatic reconnection until a room is five seconds old; bypass in tests.
    bob.room.reconnection.minUptime = 0;
    bob.room.reconnection.minDelay = 40;
    bob.room.reconnection.maxDelay = 80;
    const handNumber = bob.snapshot?.game.handNumber;

    for (let cycle = 0; cycle < 3; cycle++) {
      const beforeDropped = bob.dropped;
      const beforeReconnected = bob.reconnected;
      // leave(false) resolves only once the room has fully left, so do not await it here.
      void bob.room.leave(false);
      await waitUntil(() => bob.dropped > beforeDropped, `bob drop callback (cycle ${cycle + 1})`);
      await waitUntil(() => host.lobby.seats[1].connected === false, `host sees bob disconnected (cycle ${cycle + 1})`);
      await waitUntil(() => bob.reconnected > beforeReconnected, `bob reconnected (cycle ${cycle + 1})`, 12000);
      await waitUntil(() => host.lobby.seats[1].connected === true, `host sees bob reconnected (cycle ${cycle + 1})`);
      await waitUntil(() => bob.welcome && bob.snapshot, `bob resynced (cycle ${cycle + 1})`);
      assert.equal(bob.welcome.seat, 1);
      assert.equal(bob.snapshot.game.handNumber, handNumber);
      assert.equal(bob.lobby.seats[1].connected, true);
    }
  });

  it("resumes a seat with playerId and resumeKey after the grace window or a takeover", async () => {
    const resumeKey = charlie.welcome.resumeKey;
    // A connected seat cannot be hijacked with the right key.
    const duplicate = new Client(url);
    await assert.rejects(
      () => duplicate.joinById(roomCode, {
        playerId: bob.playerId,
        resumeKey: bob.welcome.resumeKey,
        name: "Duplicate",
        avatar: DEFAULT_AVATAR,
        protocolVersion: PROTOCOL_VERSION,
      }),
      /SEAT_IN_USE/,
    );

    // Drop charlie's socket, then take the seat over from a fresh client.
    void charlie.room.leave(false);
    await waitUntil(() => host.lobby.seats[2].connected === false, "host sees charlie disconnected");

    // Wrong key is refused even though the seat is free.
    const bad = new Client(url);
    await assert.rejects(
      () => bad.joinById(roomCode, {
        playerId: charlie.playerId,
        resumeKey: "wrong-resume-key-000000",
        name: "Impostor",
        avatar: DEFAULT_AVATAR,
        protocolVersion: PROTOCOL_VERSION,
      }),
      /AUTH_FAILED/,
    );

    const replacementSdk = new Client(url);
    const replacementRoom = await replacementSdk.joinById(roomCode, {
      playerId: charlie.playerId,
      resumeKey,
      name: "Chong Resumed",
      avatar: DEFAULT_AVATAR,
      protocolVersion: PROTOCOL_VERSION,
    });
    const replacement: TestPlayer = {
      name: "Chong Resumed",
      playerId: charlie.playerId,
      sdk: replacementSdk,
      room: replacementRoom,
      errors: [],
      chats: [],
      reactions: [],
      dropped: 0,
      reconnected: 0,
      lastHandledKey: "",
      onAny: () => {},
    };
    attach(replacement);
    replacementRoom.send("sync", {});
    await waitUntil(() => replacement.welcome, "replacement welcome");
    assert.equal(replacement.welcome.seat, 2);
    assert.equal(replacement.welcome.resumeKey, resumeKey);
    assert.equal(replacement.welcome.room.seats[2].name, "Chong Resumed");
    assert.ok(replacement.welcome.snapshot);
    await waitUntil(() => host.lobby.seats[2].connected === true, "host sees charlie connected again");
    await waitUntil(() => host.lobby.seats[2].name === "Chong Resumed", "profile applied on resume");
  });
});
