import { Client } from "@colyseus/sdk";
import { DEFAULT_AVATAR } from "@maju-ng/avatar-system";
import { PROTOCOL_VERSION, ROOM_NAME } from "@maju-ng/shared-types";
import { createGameServer } from "../src/app";

/**
 * Standalone concurrent-room soak runner.
 * Usage: pnpm --filter @maju-ng/game-server soak
 * Env: SOAK_ROOMS (default 4), SOAK_HANDS (default 2), SOAK_RECONNECT (default 1)
 */

const ROOMS = Math.max(1, Number(process.env.SOAK_ROOMS ?? 4));
const HANDS = Math.max(1, Number(process.env.SOAK_HANDS ?? 2));
const DO_RECONNECT = process.env.SOAK_RECONNECT !== "0";

interface Player {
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

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function waitUntil<T>(check: () => T | undefined | false | null, label: string, timeoutMs = 30_000): Promise<T> {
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
      if (value) return resolve(value as T);
      if (Date.now() - started > timeoutMs) return reject(new Error(`Timed out waiting for ${label}`));
      setTimeout(tick, 5);
    };
    tick();
  });
}

function attach(player: Player): void {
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
  room.onMessage("error", (body: any) => player.errors.push(body));
  room.onDrop(() => {
    player.dropped += 1;
  });
  room.onReconnect(() => {
    player.reconnected += 1;
    room.send("sync", {});
  });
}

function makePlayer(url: string, name: string, index: number): Player {
  return {
    name,
    playerId: `soakscript_${index}_${name}`,
    sdk: new Client(url),
    room: null,
    errors: [],
    dropped: 0,
    reconnected: 0,
    lastKey: "",
  };
}

function actOnSnapshot(player: Player): void {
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

async function main(): Promise<void> {
  if (typeof global.gc === "function") global.gc();
  const heapStart = process.memoryUsage().heapUsed;
  const startedAt = Date.now();
  const handle = createGameServer({ greet: false });
  await handle.server.listen(0, "127.0.0.1");
  const address = handle.transport.server!.address();
  if (!address || typeof address !== "object") throw new Error("no server address");
  const url = `http://127.0.0.1:${address.port}`;
  let handsCompleted = 0;
  let reconnects = 0;
  const allRooms: Player[][] = [];

  try {
    const rooms: Player[][] = await Promise.all(
      Array.from({ length: ROOMS }, async (_, roomIndex) => {
        const players = [0, 1, 2].map((seat) => makePlayer(url, `r${roomIndex}s${seat}`, roomIndex * 3 + seat));
        const host = players[0]!;
        host.room = await host.sdk.create(ROOM_NAME, {
          playerId: host.playerId,
          name: host.name,
          avatar: DEFAULT_AVATAR,
          protocolVersion: PROTOCOL_VERSION,
        });
        attach(host);
        host.room.send("sync", {});
        await waitUntil(() => host.welcome, `${host.name} welcome`);
        const code: string = host.room.roomId ?? host.welcome.room.code;
        for (const guest of players.slice(1)) {
          guest.room = await guest.sdk.joinById(code, {
            playerId: guest.playerId,
            name: guest.name,
            avatar: DEFAULT_AVATAR,
            protocolVersion: PROTOCOL_VERSION,
          });
          attach(guest);
          guest.room.send("sync", {});
          await waitUntil(() => guest.welcome, `${guest.name} welcome`);
          guest.room.send("ready", { ready: true });
        }
        await waitUntil(() => {
          const seats = host.lobby?.seats ?? [];
          return seats.length === 3 && seats.every((seat: any) => seat && (seat.isHost || seat.ready)) ? true : null;
        }, `${host.name} ready`);
        host.room.send("start-match", {});
        await waitUntil(
          () => players.every((p) => p.snapshot?.game?.phase === "AWAITING_DISCARD"),
          `${host.name} start`,
        );
        return players;
      }),
    );
    allRooms.push(...rooms);

    const playHand = (players: Player[], handNumber: number) =>
      waitUntil(
        () => {
          for (const player of players) {
            actOnSnapshot(player);
            if (player.errors.length > 0) throw new Error(`${player.name}: ${JSON.stringify(player.errors[0])}`);
          }
          return players.every((player) => player.snapshot?.game?.phase === "ROUND_COMPLETED") ? true : null;
        },
        `hand ${handNumber}`,
      );

    for (let hand = 1; hand <= HANDS; hand++) {
      if (hand > 1) {
        for (const players of rooms) {
          for (const player of players) {
            player.lastKey = "";
            player.room.send("next-hand", {});
          }
        }
        await waitUntil(
          () =>
            rooms.every((players) =>
              players.every(
                (player) =>
                  player.snapshot?.game?.handNumber === hand &&
                  player.snapshot.game.phase !== "ROUND_COMPLETED",
              ),
            )
              ? true
              : null,
          `hand ${hand} start`,
        );
      }
      await Promise.all(rooms.map((players) => playHand(players, hand)));
      handsCompleted += rooms.length;

      for (const players of rooms) {
        for (const player of players) {
          if (player.errors.length > 0) throw new Error(`${player.name}: ${JSON.stringify(player.errors[0])}`);
          if (player.snapshot.game.matchScores.reduce((a: number, b: number) => a + b, 0) !== 0) {
            throw new Error(`${player.name}: match scores are not zero-sum`);
          }
          const me = player.snapshot.choices.seat;
          for (const other of player.snapshot.game.players) {
            if (other.seat !== me && "hand" in other) throw new Error("private hand leak in soak");
          }
        }
      }

      if (hand === 1 && DO_RECONNECT && rooms[0]) {
        const target = rooms[0][1]!;
        target.room.reconnection.minUptime = 0;
        target.room.reconnection.minDelay = 20;
        target.room.reconnection.maxDelay = 60;
        const dropBefore = target.dropped;
        const reconnectBefore = target.reconnected;
        void target.room.leave(false);
        await waitUntil(() => target.dropped > dropBefore, "soak drop");
        await waitUntil(() => target.reconnected > reconnectBefore, "soak reconnect", 15_000);
        await waitUntil(() => target.welcome && target.snapshot, "soak resync");
        reconnects += 1;
      }
    }

    for (const players of rooms) {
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
    await waitUntil(
      async () => {
        const health: any = await fetch(`${url}/health`).then((response) => response.json());
        return health.rooms === 0 ? true : null;
      },
      "soak room cleanup",
      10_000,
    );
  } finally {
    await Promise.race([handle.server.gracefullyShutdown(false).catch(() => {}), delay(3000)]);
  }

  if (typeof global.gc === "function") global.gc();
  const heapEnd = process.memoryUsage().heapUsed;
  const elapsedMs = Date.now() - startedAt;
  console.log(
    JSON.stringify({
      rooms: ROOMS,
      clients: ROOMS * 3,
      handsPerRoom: HANDS,
      handsCompleted,
      reconnects,
      elapsedMs,
      handsPerSecond: Number((handsCompleted / (elapsedMs / 1000)).toFixed(2)),
      heapStartMb: Number((heapStart / 1024 / 1024).toFixed(2)),
      heapEndMb: Number((heapEnd / 1024 / 1024).toFixed(2)),
      heapDeltaMb: Number(((heapEnd - heapStart) / 1024 / 1024).toFixed(2)),
    }),
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
