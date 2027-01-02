import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, describe, it } from "node:test";
import { Client } from "@colyseus/sdk";
import { DEFAULT_AVATAR } from "@maju-ng/avatar-system";
import { PROTOCOL_VERSION, type AvatarConfig, type ClaimOption } from "@maju-ng/shared-types";
import {
  createRoom,
  enterRoom,
  isInRoom,
  leaveRoom,
  sendAction,
  sendChat,
  sendNextHand,
  sendProfile,
  sendReaction,
  sendSettings,
  sendStartMatch,
} from "../src/lib/connection.ts";
import { canHostStart, fanEntries, handSettlements } from "../src/lib/gameText.ts";
import { clearSession, loadSession } from "../src/lib/storage.ts";
import { useGameStore } from "../src/lib/store.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");

const memory = new Map<string, string>();
const fakeStorage = {
  getItem: (key: string) => (memory.has(key) ? memory.get(key)! : null),
  setItem: (key: string, value: string) => {
    memory.set(key, String(value));
  },
  removeItem: (key: string) => {
    memory.delete(key);
  },
};

interface Bot {
  name: string;
  playerId: string;
  room: any;
  welcome: any;
  lobby: any;
  snapshot: any;
  errors: any[];
  chats: any[];
  reactions: any[];
  lastKey: string;
}

let server: ChildProcess | null = null;
let serverUrl = "";
let botRooms: Bot[] = [];

function delay(ms: number): Promise<void> {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
}

async function freePort(): Promise<number> {
  return new Promise((resolvePort, rejectPort) => {
    const probe = createServer();
    probe.once("error", rejectPort);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      if (!address || typeof address !== "object") {
        probe.close();
        rejectPort(new Error("No port"));
        return;
      }
      const { port } = address;
      probe.close(() => resolvePort(port));
    });
  });
}

async function startServer(): Promise<string> {
  const port = await freePort();
  const child = spawn(
    process.execPath,
    ["--import", "tsx", resolve(repoRoot, "apps/game-server/src/index.ts")],
    {
      cwd: repoRoot,
      env: {
        ...process.env,
        PORT: String(port),
        HOST: "127.0.0.1",
        NODE_ENV: "test",
        DATABASE_URL: "",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let log = "";
  child.stdout?.on("data", (chunk) => {
    log += String(chunk);
  });
  child.stderr?.on("data", (chunk) => {
    log += String(chunk);
  });
  const url = `http://127.0.0.1:${port}`;
  const started = Date.now();
  while (Date.now() - started < 20000) {
    if (child.exitCode !== null) throw new Error(`Game server exited early: ${log}`);
    try {
      const response = await fetch(`${url}/health`);
      if (response.ok) {
        server = child;
        return url;
      }
    } catch {
      // Not listening yet.
    }
    await delay(100);
  }
  child.kill("SIGKILL");
  throw new Error(`Game server did not start: ${log}`);
}

function waitFor<T>(check: () => T | null | undefined | false, label: string, timeoutMs = 15000): Promise<T> {
  return new Promise<T>((resolveWait, rejectWait) => {
    const started = Date.now();
    const tick = () => {
      let value: T | null | undefined | false;
      try {
        value = check();
      } catch (error) {
        rejectWait(error);
        return;
      }
      if (value) {
        resolveWait(value as T);
        return;
      }
      if (Date.now() - started > timeoutMs) {
        const state = useGameStore.getState();
        rejectWait(
          new Error(
            `Timed out waiting for: ${label}. Store status=${state.status} phase=${state.snapshot?.game.phase} hand=${state.snapshot?.game.handNumber} lastError=${JSON.stringify(state.lastError)}`,
          ),
        );
        return;
      }
      setTimeout(tick, 10);
    };
    tick();
  });
}

function actionKey(snapshot: any): string {
  const game = snapshot.game;
  const me = snapshot.choices.seat;
  const lastEvent = game.recentEvents.length > 0 ? game.recentEvents[game.recentEvents.length - 1].seq : 0;
  return `${lastEvent}|${game.phase}|${game.turnSeat}|${JSON.stringify(snapshot.choices)}|${game.players[me]?.hand?.length ?? 0}|${game.wallRemaining}`;
}

/** Mirrors the ActionBar's payload shapes so the web client contract is exercised. */
function chooseAction(snapshot: any): Record<string, unknown> | null {
  const game = snapshot.game;
  if (game.phase === "ROUND_COMPLETED") return null;
  const me = snapshot.choices.seat;

  if (game.phase === "AWAITING_DISCARD" && game.turnSeat === me) {
    const self = snapshot.choices.selfActions;
    if (!self) return null;
    if (self.canWin) return { type: "WIN" };
    const hand: string[] = game.players[me].hand;
    const forbidden: string[] = self.forbiddenDiscards ?? [];
    const isBonusLike = (tile: string) => tile === "FEI" || /^[FSAP]\d$/.test(tile);
    const tile =
      hand.find((kind) => !forbidden.includes(kind) && !isBonusLike(kind)) ??
      hand.find((kind) => !forbidden.includes(kind));
    return tile ? { type: "DISCARD", tile } : null;
  }

  if (game.phase === "CLAIM_WINDOW" && snapshot.choices.claimOption) {
    const option: ClaimOption = snapshot.choices.claimOption;
    const response =
      option.canWin
        ? { type: "WIN" }
        : option.pong.length > 0
          ? { type: "PONG", feiSlots: option.pong[0].feiSlots }
          : option.kong
            ? { type: "KONG" }
            : option.chow.length > 0
              ? {
                  type: "CHOW",
                  sequenceStart: option.chow[0].sequenceStart,
                  feiSlots: option.chow[0].feiSlots,
                  representKind: option.chow[0].representKind,
                }
              : { type: "PASS" };
    return { type: "CLAIM_RESPONSE", response };
  }

  if (game.phase === "ROBBERY_WINDOW" && snapshot.choices.robberyCanWin !== undefined) {
    return {
      type: "ROBBERY_RESPONSE",
      response: { type: snapshot.choices.robberyCanWin ? "WIN" : "PASS" },
    };
  }
  return null;
}

let hostLastKey = "";

function pumpHost(): void {
  const state = useGameStore.getState();
  const snapshot = state.snapshot;
  if (!snapshot || state.status !== "connected" || state.seat === null) return;
  if (snapshot.game.phase === "ROUND_COMPLETED") return;
  const key = actionKey(snapshot);
  if (key === hostLastKey) return;
  hostLastKey = key;
  const action = chooseAction(snapshot);
  if (!action) return;
  const ok = sendAction(action as Parameters<typeof sendAction>[0]);
  assert.equal(ok, true, "host connection is not open");
}

function attachBot(bot: Bot): void {
  bot.room.onMessage("welcome", (body: any) => {
    bot.welcome = body;
  });
  bot.room.onMessage("lobby", (body: any) => {
    bot.lobby = body.room;
  });
  bot.room.onMessage("snapshot", (body: any) => {
    bot.snapshot = body.snapshot;
    pumpBot(bot);
  });
  bot.room.onMessage("chat", (body: any) => {
    bot.chats.push(body.message);
  });
  bot.room.onMessage("reaction", (body: any) => {
    bot.reactions.push(body.reaction);
  });
  bot.room.onMessage("error", (body: any) => {
    bot.errors.push(body);
  });
}

function pumpBot(bot: Bot): void {
  const snapshot = bot.snapshot;
  if (!snapshot || snapshot.game.phase === "ROUND_COMPLETED") return;
  if (bot.errors.length > 0) return;
  const key = actionKey(snapshot);
  if (key === bot.lastKey) return;
  bot.lastKey = key;
  const action = chooseAction(snapshot);
  if (action) bot.room.send("action", { action });
}

async function joinBot(name: string, playerId: string): Promise<Bot> {
  const sdk = new Client(serverUrl);
  const room = await sdk.joinById(useGameStore.getState().room!.code, {
    playerId,
    name,
    avatar: DEFAULT_AVATAR,
    protocolVersion: PROTOCOL_VERSION,
  });
  const bot: Bot = {
    name,
    playerId,
    room,
    welcome: null,
    lobby: null,
    snapshot: null,
    errors: [],
    chats: [],
    reactions: [],
    lastKey: "",
  };
  attachBot(bot);
  room.send("sync", {});
  await waitFor(() => bot.welcome, `${name} welcome`);
  return bot;
}

describe("web client connection layer against the real game server", () => {
  before(async () => {
    (globalThis as Record<string, unknown>).window = { localStorage: fakeStorage };
    memory.clear();
    delete process.env.NEXT_PUBLIC_GAME_SERVER_URL;
    serverUrl = await startServer();
    process.env.NEXT_PUBLIC_GAME_SERVER_URL = serverUrl;
    useGameStore.getState().hydrate();
  });

  after(async () => {
    try {
      await leaveRoom();
    } catch {
      // ignore
    }
    for (const bot of botRooms) {
      try {
        await bot.room.leave(true);
      } catch {
        // ignore
      }
    }
    delete (globalThis as Record<string, unknown>).window;
    delete process.env.NEXT_PUBLIC_GAME_SERVER_URL;
    if (server) {
      const child = server;
      server = null;
      await new Promise<void>((resolveExit) => {
        const timer = setTimeout(() => {
          child.kill("SIGKILL");
          resolveExit();
        }, 3000);
        child.once("exit", () => {
          clearTimeout(timer);
          resolveExit();
        });
        child.kill("SIGTERM");
      });
    }
  });

  it("creates a room, updates profile and settings, starts a match, plays a hand, and resumes", async () => {
    const store = useGameStore.getState();
    store.setName("Host");
    const code = await createRoom(useGameStore.getState().profile);
    await waitFor(() => {
      const current = useGameStore.getState();
      return current.status === "connected" && current.room?.code === code ? current : null;
    }, "host welcome");
    assert.equal(isInRoom(code), true);

    let current = useGameStore.getState();
    assert.equal(current.seat, 0);
    assert.equal(current.isHost, true);
    assert.ok((current.resumeKey ?? "").length >= 16);
    const saved = loadSession(code);
    assert.ok(saved);
    assert.equal(saved?.playerId, current.playerId);
    assert.equal(saved?.resumeKey, current.resumeKey);

    const botA = await joinBot("Aisyah", "player_a_0001");
    const botB = await joinBot("Bala", "player_b_0001");
    botRooms = [botA, botB];

    await waitFor(() => {
      const room = useGameStore.getState().room;
      return room && room.seats.every((member) => member !== null) ? room : null;
    }, "all three seats");
    assert.match(canHostStart(useGameStore.getState().room).reason, /ready up/);

    // Same path as AvatarSheet: change the store, then push the profile.
    const changedAvatar: AvatarConfig = { ...DEFAULT_AVATAR, accessories: ["cap"] };
    useGameStore.getState().setAvatar(changedAvatar);
    assert.equal(sendProfile(useGameStore.getState().profile), true);
    await waitFor(
      () => (useGameStore.getState().room?.seats[0]?.avatar.hat === "cap" ? true : null),
      "profile update",
    );

    assert.equal(sendSettings({ turnSeconds: 15, nextHandSeconds: 5 }), true);
    await waitFor(
      () => {
        const settings = useGameStore.getState().room?.settings;
        return settings?.turnSeconds === 15 && settings?.nextHandSeconds === 5 ? settings : null;
      },
      "host settings",
    );

    botA.room.send("ready", { ready: true });
    botB.room.send("ready", { ready: true });
    await waitFor(() => {
      const room = useGameStore.getState().room;
      return room && canHostStart(room).ok ? room : null;
    }, "all ready");

    assert.equal(sendStartMatch(), true);
    await waitFor(() => {
      const snapshot = useGameStore.getState().snapshot;
      return snapshot && snapshot.game.phase === "AWAITING_DISCARD" ? snapshot : null;
    }, "match start");
    await waitFor(
      () => (botA.snapshot?.game.phase === "AWAITING_DISCARD" && botB.snapshot?.game.phase === "AWAITING_DISCARD" ? true : null),
      "bot snapshots",
    );

    current = useGameStore.getState();
    const first = current.snapshot!;
    assert.equal(first.game.dealerSeat, 0);
    assert.equal(first.game.turnSeat, 0);
    assert.equal(first.choices.seat, 0);
    assert.ok(first.choices.selfActions);
    assert.equal(first.game.handNumber, 1);
    const ownPlayer = first.game.players[0];
    assert.ok("hand" in ownPlayer);
    assert.equal(ownPlayer.hand.length, 14);
    assert.equal("hand" in first.game.players[1], false);
    assert.equal("hand" in first.game.players[2], false);
    const raw = JSON.stringify(first);
    assert.equal(raw.includes('"wall":'), false);
    assert.equal(raw.includes('"seed":'), false);
    assert.equal(raw.includes('"hand":'), true);
    assert.equal((first.game as any).seed, undefined);

    // Chat and reactions travel through the same channels the drawer uses.
    botA.room.send("chat", { kind: "quick", quickId: "nice" });
    botA.room.send("reaction", { id: "huat" });
    await waitFor(
      () => {
        const state = useGameStore.getState();
        const chat = state.chats.find((message) => message.kind === "quick" && message.name === "Aisyah");
        const reaction = state.reactions.find((entry) => entry.id === "huat" && entry.label === "Huat!");
        return chat && reaction ? true : null;
      },
      "chat and reaction",
    );
    assert.equal(sendChat("text", { text: "Good luck" }), true);
    await waitFor(
      () => (botA.chats.some((message) => message.kind === "text" && message.text === "Good luck") ? true : null),
      "host text chat reaches bots",
    );
    assert.equal(sendReaction("gg"), true);
    await waitFor(
      () => (botA.reactions.some((reaction) => reaction.id === "gg") ? true : null),
      "reaction broadcast",
    );

    // Drive the hand through the web connection layer and two SDK bots.
    hostLastKey = "";
    const unsubscribe = useGameStore.subscribe((state, previous) => {
      if (state.snapshot !== previous.snapshot) pumpHost();
    });
    pumpHost();
    try {
      await waitFor(
        () => {
          pumpHost();
          const state = useGameStore.getState();
          if (botA.errors.length > 0 || botB.errors.length > 0) {
            throw new Error(`Bot error: ${JSON.stringify([...botA.errors, ...botB.errors])}`);
          }
          if (state.lastError) {
            throw new Error(`Host server error: ${JSON.stringify(state.lastError)}`);
          }
          return state.snapshot?.game.phase === "ROUND_COMPLETED" ? state.snapshot : null;
        },
        "first hand result",
        30000,
      );
    } finally {
      unsubscribe();
    }

    const ended = useGameStore.getState().snapshot!;
    const result = ended.game.result;
    assert.ok(result);
    assert.equal(["WIN", "DRAW"].includes(result.outcome), true);
    if (result.outcome === "WIN") assert.equal(ended.game.settlements.length >= 1, true);
    assert.equal(handSettlements(ended.game).length, ended.game.settlements.length);
    assert.deepEqual(
      [
        ended.game.matchScores[0] + ended.game.matchScores[1] + ended.game.matchScores[2],
      ],
      [0],
    );
    // The engine already includes every Bomb row in fanItems; the display helper must not add
    // a second row for any bomb (duplicate non-bomb codes such as FLOWER_FOUR can be legitimate).
    const lines = fanEntries(result.fanItems, result.bombs, 10);
    assert.equal(lines.length, result.fanItems.length);
    for (const bomb of result.bombs) {
      assert.equal(lines.filter((line) => line.code === bomb).length, 1, `bomb ${bomb} appears once`);
    }
    assert.equal(ended.game.phase, "ROUND_COMPLETED");

    // Not yet match complete after one hand, so next-hand voting applies.
    assert.equal(ended.game.matchComplete, false);
    assert.equal(sendNextHand(), true);
    botA.room.send("next-hand", {});
    botB.room.send("next-hand", {});
    await waitFor(
      () => {
        const snapshot = useGameStore.getState().snapshot;
        return snapshot && snapshot.game.handNumber === 2 && snapshot.game.phase === "AWAITING_DISCARD"
          ? snapshot
          : null;
      },
      "next hand starts",
    );

    // Leave and come back through the saved session; the seat and snapshot resume.
    await leaveRoom();
    let afterLeave = useGameStore.getState();
    assert.equal(afterLeave.status, "idle");
    assert.equal(isInRoom(code), false);
    assert.ok(loadSession(code), "running-match session is kept for resume");
    const firstEnter = enterRoom(code, useGameStore.getState().profile);
    const secondEnter = enterRoom(code, useGameStore.getState().profile);
    assert.equal(firstEnter, secondEnter, "concurrent enters share one attempt");
    await firstEnter;
    await waitFor(() => {
      const state = useGameStore.getState();
      return state.status === "connected" && state.room?.code === code && state.snapshot ? state : null;
    }, "resume after leave");
    afterLeave = useGameStore.getState();
    assert.equal(afterLeave.seat, 0);
    assert.equal(afterLeave.snapshot?.game.handNumber, 2);

    await leaveRoom();
    clearSession(code);
  });
});
