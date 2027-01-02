import { randomBytes, timingSafeEqual } from "node:crypto";
import { Client, CloseCode, Delayed, Room, ServerError, matchMaker } from "@colyseus/core";
import { normalizeAvatarConfig } from "@maju-ng/avatar-system";
import { MY_3P_KL_V1 } from "@maju-ng/rulesets";
import {
  applyAction,
  countTiles,
  createGame,
  createNextHand,
  getSelfActions,
  isNatural,
  toClientState,
  type ActionErrorCode,
  type ClaimResponse,
  type GameAction,
  type GameState,
  type Seat,
  type TileKind,
} from "@maju-ng/mahjong-engine";
import {
  CLAIM_WINDOW_SECONDS,
  DEFAULT_NEXT_HAND_SECONDS,
  DEFAULT_TURN_SECONDS,
  NEXT_HAND_MAX_SECONDS,
  NEXT_HAND_MIN_SECONDS,
  PROTOCOL_VERSION,
  QUICK_CHAT,
  REACTIONS,
  ROBBERY_WINDOW_SECONDS,
  isReactionId,
  normalizeTurnSeconds,
  sanitizeChatText,
  sanitizeName,
  type AvatarConfig,
  type ChatMessage,
  type ClientMessageType,
  type GameSnapshot,
  type LobbySeat,
  type LobbyView,
  type ProtocolErrorCode,
  type ReactionId,
  type ReactionMessage,
  type ServerChannel,
  type ServerMessage,
  type ServerMessageBody,
  type RoomSettings,
  type RoomStatus,
  type ViewerChoices,
} from "@maju-ng/shared-types";
import { generateRoomCode, generateSecret } from "./codes";
import { MajungRoomState } from "./room-state";
import { NoopPersistence, type Persistence } from "./persistence";

/** Seconds a dropped connection is held for seamless Colyseus reconnection. */
export const RECONNECT_GRACE_SECONDS = 45;

const RATE_CAPACITY = 40;
const RATE_REFILL_PER_SECOND = 20;

const activeCodes = new Set<string>();
let defaultPersistence: Persistence = new NoopPersistence();

export function setDefaultPersistence(persistence: Persistence): void {
  defaultPersistence = persistence;
}

export function activeRoomCount(): number {
  return activeCodes.size;
}

function allocateRoomCode(): string {
  for (let attempt = 0; attempt < 200; attempt++) {
    const code = generateRoomCode();
    if (!activeCodes.has(code)) return code;
  }
  throw new Error("Could not allocate a free room code");
}

interface Member {
  seat: Seat;
  playerId: string;
  resumeKey: string;
  name: string;
  avatar: AvatarConfig;
  ready: boolean;
  connected: boolean;
  sessionId: string | null;
}

interface JoinAuth {
  playerId: string;
  seat: Seat;
  resumeKey: string;
  isNew: boolean;
  previousSessionId: string | null;
  name: unknown;
  avatar: unknown;
}

interface RateBucket {
  tokens: number;
  updated: number;
  chatTimes: number[];
  lastReaction: number;
}

type WireClient = { send(type: string, payload: unknown): void; sessionId: string; leave(code?: number): void; auth?: unknown };

function deliver<K extends ServerChannel>(client: Client, channel: K, body: ServerMessageBody<K>): void {
  (client as unknown as WireClient).send(channel, body);
}

function reject(code: ProtocolErrorCode): never {
  throw new ServerError(400, code);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function mapEngineError(code: ActionErrorCode): ProtocolErrorCode {
  switch (code) {
    case "WRONG_PHASE":
      return "WRONG_PHASE";
    case "NOT_YOUR_TURN":
      return "NOT_YOUR_TURN";
    default:
      return "INVALID_ACTION";
  }
}

function parseClaimResponse(raw: unknown): ClaimResponse | null {
  if (!isRecord(raw)) return null;
  if (raw.type === "PASS" || raw.type === "WIN" || raw.type === "KONG") {
    return { type: raw.type } as ClaimResponse;
  }
  if (raw.type === "PONG") {
    if (typeof raw.feiSlots !== "number" || !Number.isInteger(raw.feiSlots) || raw.feiSlots < 0 || raw.feiSlots > 2) {
      return null;
    }
    return { type: "PONG", feiSlots: raw.feiSlots };
  }
  if (raw.type === "CHOW") {
    if (
      typeof raw.sequenceStart !== "number" ||
      !Number.isInteger(raw.sequenceStart) ||
      raw.sequenceStart < 1 ||
      raw.sequenceStart > 7
    ) {
      return null;
    }
    if (raw.feiSlots !== 0 && raw.feiSlots !== 1) return null;
    if (raw.representKind !== undefined && typeof raw.representKind !== "string") return null;
    return {
      type: "CHOW",
      sequenceStart: raw.sequenceStart,
      feiSlots: raw.feiSlots,
      representKind: raw.representKind as TileKind | undefined,
    };
  }
  return null;
}

function parseClientAction(raw: unknown, seat: Seat): GameAction | null {
  if (!isRecord(raw)) return null;
  switch (raw.type) {
    case "DISCARD":
      if (typeof raw.tile !== "string") return null;
      return { type: "DISCARD", seat, tile: raw.tile as TileKind };
    case "OFFER_FEI":
      return { type: "OFFER_FEI", seat };
    case "WIN":
      return { type: "WIN", seat };
    case "KONG":
      if (typeof raw.tile !== "string") return null;
      if (raw.mode !== "concealed" && raw.mode !== "added") return null;
      return { type: "KONG", seat, tile: raw.tile as TileKind, mode: raw.mode };
    case "CLAIM_RESPONSE": {
      const response = parseClaimResponse(raw.response);
      if (!response) return null;
      return { type: "CLAIM_RESPONSE", seat, response };
    }
    case "ROBBERY_RESPONSE": {
      if (!isRecord(raw.response)) return null;
      if (raw.response.type !== "WIN" && raw.response.type !== "PASS") return null;
      return { type: "ROBBERY_RESPONSE", seat, response: { type: raw.response.type } };
    }
    default:
      return null;
  }
}

export class MahjongRoom extends Room {
  /**
   * Multiplier for server-side action timers. Production is always 1; timed
   * integration tests use a smaller value so timeout paths run in milliseconds.
   */
  timingScale = 1;

  /**
   * Colyseus locks a room once `clients + reservedSeats >= maxClients`. The room
   * seats three players; a fourth handshake slot keeps the matchmaker from
   * rejecting resume/duplicate joins with a generic "room is locked" error, so
   * `onAuth` can answer with ROOM_FULL, SEAT_IN_USE or AUTH_FAILED instead.
   */
  override maxClients = 4;
  override state = new MajungRoomState();

  code = "";
  status: RoomStatus = "LOBBY";
  members: Array<Member | null> = [null, null, null];
  hostPlayerId: string | null = null;
  settings: RoomSettings = { turnSeconds: DEFAULT_TURN_SECONDS, nextHandSeconds: DEFAULT_NEXT_HAND_SECONDS };
  game: GameState | null = null;
  createdAt = 0;

  private persistence: Persistence = defaultPersistence;
  private persistenceClaimed = false;
  private matchSeed = "";
  private handsWon: [number, number, number] = [0, 0, 0];
  private persistedHandKey: string | null = null;
  private nextHandVotes = new Set<string>();
  private rematchVotes = new Set<string>();

  private turnTimer?: Delayed;
  private claimTimer?: Delayed;
  private robberyTimer?: Delayed;
  private nextHandTimer?: Delayed;
  private turnDeadlineAt?: number;
  private resultDeadlineAt?: number;

  private pendingReconnections = new Map<string, ReturnType<Room["allowReconnection"]>>();
  private buckets = new Map<string, RateBucket>();
  private metadataSignature = "";

  override messages = {
    sync: (client: Client, _payload: unknown) => this.handleSync(client),
    profile: (client: Client, payload: unknown) => this.handleProfile(client, payload),
    ready: (client: Client, payload: unknown) => this.handleReady(client, payload),
    settings: (client: Client, payload: unknown) => this.handleSettings(client, payload),
    "start-match": (client: Client, _payload: unknown) => this.handleStartMatch(client),
    action: (client: Client, payload: unknown) => this.handleAction(client, payload),
    "next-hand": (client: Client, _payload: unknown) => this.handleNextHand(client),
    rematch: (client: Client, _payload: unknown) => this.handleRematch(client),
    chat: (client: Client, payload: unknown) => this.handleChat(client, payload),
    reaction: (client: Client, payload: unknown) => this.handleReaction(client, payload),
    ping: (client: Client, payload: unknown) => this.handlePing(client, payload),
  };

  override onCreate(): void {
    this.persistence = defaultPersistence;
    this.code = allocateRoomCode();
    // Colyseus uses roomId in join URLs; our six-character code is the roomId.
    this.roomId = this.code;
    activeCodes.add(this.code);
    this.createdAt = Date.now();
    this.status = "LOBBY";
    this.members = [null, null, null];
    this.hostPlayerId = null;
    this.settings = { turnSeconds: DEFAULT_TURN_SECONDS, nextHandSeconds: DEFAULT_NEXT_HAND_SECONDS };
    this.game = null;
    this.state.code = this.code;
    this.state.status = this.status;
    this.state.occupiedSeats = 0;
    this.state.connectedSeats = 0;
    this.refreshListing();
  }

  override onDispose(): void {
    activeCodes.delete(this.code);
    this.clearAllTimers();
    this.buckets.clear();
    this.pendingReconnections.clear();
  }

  // ---------------------------------------------------------------- auth & membership

  override onAuth(client: Client, options: unknown): JoinAuth {
    const opts = isRecord(options) ? options : {};
    if (opts.protocolVersion !== undefined && opts.protocolVersion !== PROTOCOL_VERSION) {
      reject("PROTOCOL_MISMATCH");
    }
    const playerId = opts.playerId;
    if (typeof playerId !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(playerId)) {
      reject("BAD_REQUEST");
    }
    const existing = this.members.find((m): m is Member => m !== null && m.playerId === playerId);
    if (existing) {
      const resumeKey = opts.resumeKey;
      if (typeof resumeKey !== "string" || !safeEqual(resumeKey, existing.resumeKey)) {
        reject("AUTH_FAILED");
      }
      if (existing.connected) {
        reject("SEAT_IN_USE");
      }
      return {
        playerId,
        seat: existing.seat,
        resumeKey: existing.resumeKey,
        isNew: false,
        previousSessionId: existing.sessionId,
        name: opts.name,
        avatar: opts.avatar,
      };
    }
    if (this.status !== "LOBBY") reject("ALREADY_STARTED");
    const freeSeat = this.members.findIndex((m) => m === null);
    if (freeSeat === -1) reject("ROOM_FULL");
    return {
      playerId,
      seat: freeSeat as Seat,
      resumeKey: generateSecret(),
      isNew: true,
      previousSessionId: null,
      name: opts.name,
      avatar: opts.avatar,
    };
  }

  override onJoin(client: Client, _options: unknown, auth: JoinAuth): void {
    const seat = auth.seat;
    if (auth.isNew) {
      if (this.members[seat] !== null) reject("ROOM_FULL");
      const member: Member = {
        seat,
        playerId: auth.playerId,
        resumeKey: auth.resumeKey,
        name: sanitizeName(auth.name),
        avatar: normalizeAvatarConfig(auth.avatar),
        ready: false,
        connected: true,
        sessionId: client.sessionId,
      };
      this.members[seat] = member;
      if (this.hostPlayerId === null) this.hostPlayerId = member.playerId;
      if (!this.persistenceClaimed) {
        this.persistenceClaimed = true;
        this.persistence.roomCreated?.({
          code: this.code,
          rulesetId: MY_3P_KL_V1.id,
          rulesetVersion: MY_3P_KL_V1.version,
          createdAt: new Date(this.createdAt),
        });
      }
      this.persistence.playerSeen?.({ playerId: member.playerId, name: member.name, seenAt: new Date() });
    } else {
      const existing = this.members[seat];
      if (!existing || existing.playerId !== auth.playerId) reject("AUTH_FAILED");
      const previousSessionId = existing.sessionId;
      // Rebind the seat to this connection first so late events from the old session are ignored.
      existing.sessionId = client.sessionId;
      existing.connected = true;
      if (typeof auth.name === "string") existing.name = sanitizeName(auth.name);
      if (auth.avatar !== undefined) existing.avatar = normalizeAvatarConfig(auth.avatar);
      if (previousSessionId) {
        const pending = this.pendingReconnections.get(previousSessionId);
        if (pending) {
          this.pendingReconnections.delete(previousSessionId);
          try {
            pending.reject(new ServerError(400, "resumed"));
          } catch {
            // already settled
          }
        }
        const oldClient = this.findClient(previousSessionId);
        if (oldClient) {
          // Old socket is still half-open; close it after the seat has been rebound.
          this.clock.setTimeout(() => {
            try {
              (oldClient as unknown as WireClient).leave(CloseCode.CONSENTED);
            } catch {
              // already gone
            }
          }, 0);
        }
      }
    }
    this.buckets.set(client.sessionId, {
      tokens: RATE_CAPACITY,
      updated: Date.now(),
      chatTimes: [],
      lastReaction: 0,
    });
    this.broadcastState();
  }

  override onDrop(client: Client): void {
    const found = this.memberForSession(client.sessionId);
    if (!found) return;
    found.member.connected = false;
    this.broadcastState();
    const sessionId = client.sessionId;
    const deferred = this.allowReconnection(client, RECONNECT_GRACE_SECONDS);
    this.pendingReconnections.set(sessionId, deferred);
    const cleanup = () => {
      if (this.pendingReconnections.get(sessionId) === deferred) this.pendingReconnections.delete(sessionId);
    };
    deferred.then(cleanup, cleanup);
  }

  override onReconnect(client: Client): void {
    const found = this.memberForSession(client.sessionId);
    if (!found) reject("SEAT_IN_USE");
    found.member.connected = true;
    this.broadcastState();
  }

  override onLeave(client: Client, _code?: number): void {
    const found = this.memberForSession(client.sessionId);
    if (!found) return;
    const { member, seat } = found;
    member.connected = false;
    member.sessionId = null;
    if (this.status === "LOBBY") {
      this.members[seat] = null;
      if (this.hostPlayerId === member.playerId) this.migrateHost(seat);
    } else if (this.hostPlayerId === member.playerId) {
      this.migrateHost(seat);
    }
    this.buckets.delete(client.sessionId);
    this.broadcastState();
  }

  // ---------------------------------------------------------------- helpers

  private findClient(sessionId: string | null): Client | null {
    if (!sessionId) return null;
    for (const client of this.clients as unknown as Client[]) {
      if (client.sessionId === sessionId) return client;
    }
    return null;
  }

  private memberForSession(sessionId: string): { member: Member; seat: Seat } | null {
    for (let seat = 0; seat < 3; seat++) {
      const member = this.members[seat];
      if (member && member.sessionId === sessionId) return { member, seat: seat as Seat };
    }
    return null;
  }

  private memberByPlayer(playerId: string): Member | null {
    return this.members.find((m): m is Member => m !== null && m.playerId === playerId) ?? null;
  }

  private hostMember(): Member | null {
    return this.hostPlayerId ? this.memberByPlayer(this.hostPlayerId) : null;
  }

  private migrateHost(fromSeat: Seat): void {
    const order: Seat[] = [((fromSeat + 1) % 3) as Seat, ((fromSeat + 2) % 3) as Seat, fromSeat];
    const present = order.map((s) => this.members[s]).filter((m): m is Member => m !== null);
    const next = present.find((m) => m.connected) ?? present[0] ?? null;
    this.hostPlayerId = next ? next.playerId : null;
  }

  private connectedMembers(): Member[] {
    return this.members.filter((m): m is Member => m !== null && m.connected);
  }

  private allow(client: Client, channel: ClientMessageType | "sync"): boolean {
    const now = Date.now();
    let bucket = this.buckets.get(client.sessionId);
    if (!bucket) {
      bucket = { tokens: RATE_CAPACITY, updated: now, chatTimes: [], lastReaction: 0 };
      this.buckets.set(client.sessionId, bucket);
    }
    const elapsed = Math.max(0, now - bucket.updated) / 1000;
    bucket.tokens = Math.min(RATE_CAPACITY, bucket.tokens + elapsed * RATE_REFILL_PER_SECOND);
    bucket.updated = now;
    if (channel === "chat") {
      bucket.chatTimes = bucket.chatTimes.filter((t) => now - t < 5000);
      if (bucket.chatTimes.length >= 4) return false;
      bucket.chatTimes.push(now);
    }
    if (channel === "reaction") {
      if (now - bucket.lastReaction < 500) return false;
      bucket.lastReaction = now;
    }
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  }

  private sendError(client: Client, code: ProtocolErrorCode, message: string, requestId?: string): void {
    deliver(client, "error", { code, message, requestId });
  }

  private lobbyView(): LobbyView {
    const seats: Array<LobbySeat | null> = [0, 1, 2].map((seat) => {
      const member = this.members[seat];
      if (!member) return null;
      return {
        seat: seat as Seat,
        playerId: member.playerId,
        name: member.name,
        avatar: member.avatar,
        isHost: member.playerId === this.hostPlayerId,
        ready: member.ready,
        connected: member.connected,
      };
    });
    return {
      code: this.code,
      status: this.status,
      hostPlayerId: this.hostPlayerId ?? "",
      seats,
      ruleset: {
        id: MY_3P_KL_V1.id,
        name: MY_3P_KL_V1.name,
        version: MY_3P_KL_V1.version,
        minimumFan: MY_3P_KL_V1.minimumFan,
        maximumPaidFan: MY_3P_KL_V1.maximumPaidFan,
        stake: MY_3P_KL_V1.stake,
      },
      settings: { ...this.settings },
      createdAt: this.createdAt,
    };
  }

  private snapshotFor(member: Member): GameSnapshot {
    const state = this.game;
    if (!state) throw new Error("No game in progress");
    const now = Date.now();
    const remaining = this.turnDeadlineAt !== undefined ? Math.max(0, this.turnDeadlineAt - now) : undefined;
    const view = toClientState(state, member.seat, { turnDeadlineMs: remaining });
    const choices: ViewerChoices = {
      seat: member.seat,
      selfActions: view.selfActions,
      claimOption: view.claimOption,
      robberyCanWin: view.robberyCanWin,
    };
    return {
      game: view,
      choices,
      serverNow: now,
      turnDeadlineAt: this.turnDeadlineAt,
      resultDeadlineAt: this.resultDeadlineAt,
      paused: false,
    };
  }

  private broadcastState(): void {
    this.broadcastLobby();
    this.broadcastSnapshots();
  }

  private broadcastLobby(): void {
    this.refreshListing();
    this.broadcast("lobby", { room: this.lobbyView() });
  }

  private broadcastSnapshots(): void {
    if (!this.game) return;
    for (const member of this.members) {
      if (!member || !member.connected) continue;
      const client = this.findClient(member.sessionId);
      if (!client) continue;
      deliver(client, "snapshot", { snapshot: this.snapshotFor(member) });
    }
  }

  private refreshListing(): void {
    const occupied = this.members.filter((m) => m !== null).length;
    const connected = this.members.filter((m) => m !== null && m.connected).length;
    this.state.status = this.status;
    this.state.occupiedSeats = occupied;
    this.state.connectedSeats = connected;
    const metadata = {
      code: this.code,
      status: this.status,
      occupied,
      connected,
      maxPlayers: 3,
      createdAt: this.createdAt,
    };
    const signature = JSON.stringify(metadata);
    if (signature !== this.metadataSignature) {
      this.metadataSignature = signature;
      this.setMetadata(metadata);
    }
  }

  private broadcastSystem(text: string): void {
    const message: ChatMessage = { id: generateSecret(8), kind: "system", text, ts: Date.now() };
    this.broadcast("chat", { message });
  }

  // ---------------------------------------------------------------- timers

  private clearActionTimers(): void {
    if (this.turnTimer) {
      this.turnTimer.clear();
      this.turnTimer = undefined;
    }
    if (this.claimTimer) {
      this.claimTimer.clear();
      this.claimTimer = undefined;
    }
    if (this.robberyTimer) {
      this.robberyTimer.clear();
      this.robberyTimer = undefined;
    }
    this.turnDeadlineAt = undefined;
  }

  private clearNextHandTimer(): void {
    if (this.nextHandTimer) {
      this.nextHandTimer.clear();
      this.nextHandTimer = undefined;
    }
    this.resultDeadlineAt = undefined;
  }

  private clearAllTimers(): void {
    this.clearActionTimers();
    this.clearNextHandTimer();
  }

  private scaledMs(ms: number): number {
    return Math.max(1, Math.round(ms * this.timingScale));
  }

  private scheduleTurnTimer(): void {
    const ms = this.scaledMs(this.settings.turnSeconds * 1000);
    this.turnDeadlineAt = Date.now() + ms;
    this.turnTimer = this.clock.setTimeout(() => {
      this.turnTimer = undefined;
      this.autoPlayTurn();
    }, ms);
  }

  private scheduleClaimTimer(): void {
    const ms = this.scaledMs(CLAIM_WINDOW_SECONDS * 1000);
    this.turnDeadlineAt = Date.now() + ms;
    this.claimTimer = this.clock.setTimeout(() => {
      this.claimTimer = undefined;
      this.timeoutClaimWindow();
    }, ms);
  }

  private scheduleRobberyTimer(): void {
    const ms = this.scaledMs(ROBBERY_WINDOW_SECONDS * 1000);
    this.turnDeadlineAt = Date.now() + ms;
    this.robberyTimer = this.clock.setTimeout(() => {
      this.robberyTimer = undefined;
      this.timeoutRobberyWindow();
    }, ms);
  }

  private handKey(state: GameState): string {
    return `${state.seed}#${state.handNumber}`;
  }

  private afterGameChange(): void {
    const state = this.game;
    if (!state) return;
    if (state.phase !== "AWAITING_DISCARD" && this.turnTimer) {
      this.turnTimer.clear();
      this.turnTimer = undefined;
      this.turnDeadlineAt = undefined;
    }
    if (state.phase !== "CLAIM_WINDOW" && this.claimTimer) {
      this.claimTimer.clear();
      this.claimTimer = undefined;
    }
    if (state.phase !== "ROBBERY_WINDOW" && this.robberyTimer) {
      this.robberyTimer.clear();
      this.robberyTimer = undefined;
    }

    if (state.phase === "ROUND_COMPLETED") {
      this.turnDeadlineAt = undefined;
      const key = this.handKey(state);
      if (this.persistedHandKey !== key) {
        this.persistedHandKey = key;
        this.onRoundCompleted(state);
      }
    } else {
      this.clearNextHandTimer();
      this.nextHandVotes.clear();
      if (state.phase === "AWAITING_DISCARD" && !this.turnTimer) this.scheduleTurnTimer();
      if (state.phase === "CLAIM_WINDOW" && !this.claimTimer) this.scheduleClaimTimer();
      if (state.phase === "ROBBERY_WINDOW" && !this.robberyTimer) this.scheduleRobberyTimer();
    }
    this.broadcastState();
  }

  private onRoundCompleted(state: GameState): void {
    const result = state.result;
    const players = [0, 1, 2].map((seat) => {
      const member = this.members[seat];
      return {
        seat: seat as Seat,
        playerId: member?.playerId ?? `seat-${seat}`,
        name: member?.name ?? `Seat ${seat + 1}`,
      };
    });
    const winnerSeat = result?.outcome === "WIN" && result.winnerSeat !== undefined ? result.winnerSeat : null;
    if (winnerSeat !== null) this.handsWon[winnerSeat] += 1;

    const settlements = result
      ? state.settlements.slice(result.settlementStartIndex)
      : [];
    const finishedAt = new Date();
    try {
      this.persistence.recordHand({
        roomCode: this.code,
        rulesetId: state.ruleset.id,
        rulesetVersion: state.ruleset.version,
        seed: state.seed,
        handNumber: state.handNumber,
        roundWind: state.roundWind,
        dealerSeat: state.dealerSeat,
        outcome: result?.outcome ?? "DRAW",
        winnerSeat,
        loserSeat: result?.outcome === "WIN" && result.loserSeat !== undefined ? result.loserSeat : null,
        source: result?.source ?? null,
        rawFan: result?.rawFan ?? null,
        paidFan: result?.paidFan ?? null,
        fanItems: result?.fanItems ?? [],
        settlements,
        matchScores: [...state.matchScores] as [number, number, number],
        matchComplete: state.matchComplete,
        players,
        finishedAt,
      });
    } catch (error) {
      console.error("[room] recordHand failed:", error);
    }

    if (state.matchComplete) {
      this.status = "FINISHED";
      this.clearNextHandTimer();
      this.nextHandVotes.clear();
      this.rematchVotes.clear();
      const scores = state.matchScores;
      let top = 0;
      for (let seat = 1; seat < 3; seat++) if (scores[seat] > scores[top]) top = seat;
      const tied = [0, 1, 2].filter((seat) => seat !== top && scores[seat] === scores[top]).length > 0;
      try {
        this.persistence.recordMatch({
          roomCode: this.code,
          rulesetId: state.ruleset.id,
          rulesetVersion: state.ruleset.version,
          seed: state.seed,
          firstDealerSeat: state.roundStartDealer,
          matchScores: [...scores] as [number, number, number],
          winnerSeat: tied ? null : (top as Seat),
          playerCount: players.length,
          players: players.map((player) => ({
            ...player,
            finalScore: scores[player.seat],
            handsWon: this.handsWon[player.seat],
          })),
          finishedAt,
        });
      } catch (error) {
        console.error("[room] recordMatch failed:", error);
      }
      return;
    }

    this.status = "PLAYING";
    const nextHandMs = this.scaledMs(this.settings.nextHandSeconds * 1000);
    this.resultDeadlineAt = Date.now() + nextHandMs;
    this.nextHandTimer = this.clock.setTimeout(() => {
      this.nextHandTimer = undefined;
      this.beginNextHand();
    }, nextHandMs);
  }

  private autoPlayTurn(): void {
    const state = this.game;
    if (!state || this.status !== "PLAYING" || state.phase !== "AWAITING_DISCARD") return;
    const seat = state.turnSeat;
    const member = this.members[seat];
    // Ignore a timer if nobody is seated.
    if (!member) return;
    const selfActions = getSelfActions(state);
    if (selfActions.canWin) {
      this.applyEngineAction({ type: "WIN", seat });
      return;
    }
    const hand = state.players[seat].hand;
    const forbidden = selfActions.forbiddenDiscards;
    const allowed = (tile: TileKind) => !forbidden.includes(tile);
    let candidates = hand.filter((tile) => isNatural(tile) && allowed(tile));
    if (candidates.length === 0) candidates = hand.filter((tile) => tile === "FEI" && allowed(tile));
    if (candidates.length === 0) candidates = hand.filter(allowed);
    if (candidates.length === 0) return;
    // Prefer shedding a tile that is least represented in hand; ties go to the last one in sorted order.
    let pick = candidates[0];
    let pickCount = countTiles(hand, pick);
    for (const tile of candidates) {
      const c = countTiles(hand, tile);
      if (c <= pickCount) {
        pick = tile;
        pickCount = c;
      }
    }
    this.applyEngineAction({ type: "DISCARD", seat, tile: pick });
  }

  private timeoutClaimWindow(): void {
    const state = this.game;
    if (!state || state.phase !== "CLAIM_WINDOW" || !state.claimWindow) return;
    let changed = false;
    for (let guard = 0; guard < 4; guard++) {
      const window = this.game?.claimWindow;
      if (!this.game || this.game.phase !== "CLAIM_WINDOW" || !window) break;
      const pending = window.eligibleSeats.find((seat) => !window.responses[seat]);
      if (pending === undefined) break;
      const result = applyAction(this.game, { type: "FORCE_PASS", seat: pending });
      if (!result.ok) break;
      this.game = result.state;
      changed = true;
    }
    if (changed) this.afterGameChange();
  }

  private timeoutRobberyWindow(): void {
    const state = this.game;
    if (!state || state.phase !== "ROBBERY_WINDOW" || !state.robberyWindow) return;
    let changed = false;
    for (let guard = 0; guard < 4; guard++) {
      const window = this.game?.robberyWindow;
      if (!this.game || this.game.phase !== "ROBBERY_WINDOW" || !window) break;
      const pending = window.eligibleSeats.find((seat) => !window.responses[seat]);
      if (pending === undefined) break;
      const result = applyAction(this.game, { type: "FORCE_PASS", seat: pending });
      if (!result.ok) break;
      this.game = result.state;
      changed = true;
    }
    if (changed) this.afterGameChange();
  }

  private applyEngineAction(action: GameAction): { ok: true } | { ok: false; code: ActionErrorCode; error: string } {
    if (!this.game) return { ok: false, code: "WRONG_PHASE", error: "No game in progress" };
    const result = applyAction(this.game, action);
    if (!result.ok) return { ok: false, code: result.code, error: result.error };
    this.game = result.state;
    this.afterGameChange();
    return { ok: true };
  }

  // ---------------------------------------------------------------- match lifecycle

  private startMatch(): void {
    this.matchSeed = randomBytes(16).toString("hex");
    this.handsWon = [0, 0, 0];
    this.persistedHandKey = null;
    this.nextHandVotes.clear();
    this.rematchVotes.clear();
    this.status = "PLAYING";
    this.game = createGame({ seed: this.matchSeed, dealerSeat: 0 });
    for (const member of this.members) if (member) member.ready = false;
    this.broadcastSystem("Match started. East seat opens.");
    this.afterGameChange();
  }

  private beginNextHand(): void {
    const state = this.game;
    if (!state || this.status !== "PLAYING") return;
    if (state.phase !== "ROUND_COMPLETED" || state.matchComplete) return;
    this.clearNextHandTimer();
    let next: GameState;
    try {
      next = createNextHand(state);
    } catch (error) {
      console.error("[room] createNextHand failed:", error);
      return;
    }
    this.game = next;
    this.nextHandVotes.clear();
    this.afterGameChange();
  }

  // ---------------------------------------------------------------- message handlers

  private handleSync(client: Client): void {
    const found = this.memberForSession(client.sessionId);
    if (!found) {
      this.sendError(client, "AUTH_FAILED", "Your seat is no longer available.");
      return;
    }
    const { member } = found;
    const snapshot = this.game ? this.snapshotFor(member) : undefined;
    deliver(client, "welcome", {
      protocolVersion: PROTOCOL_VERSION,
      playerId: member.playerId,
      seat: member.seat,
      isHost: member.playerId === this.hostPlayerId,
      resumeKey: member.resumeKey,
      room: this.lobbyView(),
      snapshot,
    });
  }

  private handlePing(client: Client, payload: unknown): void {
    const t = isRecord(payload) && typeof payload.t === "number" ? payload.t : 0;
    deliver(client, "pong", { t, serverNow: Date.now() });
  }

  private handleProfile(client: Client, payload: unknown): void {
    if (!this.allow(client, "profile")) {
      this.sendError(client, "RATE_LIMITED", "Too many requests.");
      return;
    }
    const found = this.memberForSession(client.sessionId);
    if (!found) return;
    if (!isRecord(payload)) {
      this.sendError(client, "BAD_REQUEST", "Invalid profile.");
      return;
    }
    found.member.name = sanitizeName(payload.name);
    found.member.avatar = normalizeAvatarConfig(payload.avatar);
    this.broadcastLobby();
  }

  private handleReady(client: Client, payload: unknown): void {
    if (!this.allow(client, "ready")) {
      this.sendError(client, "RATE_LIMITED", "Too many requests.");
      return;
    }
    const found = this.memberForSession(client.sessionId);
    if (!found) return;
    if (this.status !== "LOBBY") {
      this.sendError(client, "NOT_IN_LOBBY", "Ready can only be changed in the lobby.");
      return;
    }
    if (!isRecord(payload) || typeof payload.ready !== "boolean") {
      this.sendError(client, "BAD_REQUEST", "Invalid ready state.");
      return;
    }
    found.member.ready = payload.ready;
    this.broadcastLobby();
  }

  private handleSettings(client: Client, payload: unknown): void {
    if (!this.allow(client, "settings")) {
      this.sendError(client, "RATE_LIMITED", "Too many requests.");
      return;
    }
    const found = this.memberForSession(client.sessionId);
    if (!found) return;
    if (this.status !== "LOBBY") {
      this.sendError(client, "NOT_IN_LOBBY", "Settings can only be changed in the lobby.");
      return;
    }
    if (found.member.playerId !== this.hostPlayerId) {
      this.sendError(client, "NOT_HOST", "Only the host can change settings.");
      return;
    }
    if (!isRecord(payload) || !isRecord(payload.settings)) {
      this.sendError(client, "BAD_REQUEST", "Invalid settings.");
      return;
    }
    const next: RoomSettings = { ...this.settings };
    const raw = payload.settings;
    if (raw.turnSeconds !== undefined) next.turnSeconds = normalizeTurnSeconds(raw.turnSeconds);
    if (raw.nextHandSeconds !== undefined) {
      const n = Number(raw.nextHandSeconds);
      if (!Number.isFinite(n)) {
        this.sendError(client, "BAD_REQUEST", "Invalid next-hand delay.");
        return;
      }
      next.nextHandSeconds = Math.min(NEXT_HAND_MAX_SECONDS, Math.max(NEXT_HAND_MIN_SECONDS, Math.round(n)));
    }
    this.settings = next;
    this.broadcastLobby();
  }

  private handleStartMatch(client: Client): void {
    if (!this.allow(client, "start-match")) {
      this.sendError(client, "RATE_LIMITED", "Too many requests.");
      return;
    }
    const found = this.memberForSession(client.sessionId);
    if (!found) return;
    if (this.status !== "LOBBY") {
      this.sendError(client, "ALREADY_STARTED", "The match has already started.");
      return;
    }
    if (found.member.playerId !== this.hostPlayerId) {
      this.sendError(client, "NOT_HOST", "Only the host can start the match.");
      return;
    }
    const seated = this.members.filter((m): m is Member => m !== null);
    if (seated.length < 3) {
      this.sendError(client, "NOT_ENOUGH_PLAYERS", "Three players are needed to start.");
      return;
    }
    if (seated.some((m) => !m.connected)) {
      this.sendError(client, "PLAYERS_NOT_READY", "Wait for everyone to reconnect.");
      return;
    }
    if (seated.some((m) => m.playerId !== this.hostPlayerId && !m.ready)) {
      this.sendError(client, "PLAYERS_NOT_READY", "Everyone needs to be ready first.");
      return;
    }
    this.startMatch();
  }

  private handleAction(client: Client, payload: unknown): void {
    const requestId = isRecord(payload) && typeof payload.requestId === "string" ? payload.requestId : undefined;
    if (!this.allow(client, "action")) {
      this.sendError(client, "RATE_LIMITED", "Too many requests.", requestId);
      return;
    }
    const found = this.memberForSession(client.sessionId);
    if (!found) return;
    if (this.status !== "PLAYING" || !this.game) {
      this.sendError(client, "NOT_PLAYING", "No match is in progress.", requestId);
      return;
    }
    const action = isRecord(payload) ? parseClientAction(payload.action, found.member.seat) : null;
    if (!action) {
      this.sendError(client, "BAD_REQUEST", "Malformed action.", requestId);
      return;
    }
    const outcome = this.applyEngineAction(action);
    if (!outcome.ok) {
      this.sendError(client, mapEngineError(outcome.code), outcome.error, requestId);
    }
  }

  private handleNextHand(client: Client): void {
    if (!this.allow(client, "next-hand")) {
      this.sendError(client, "RATE_LIMITED", "Too many requests.");
      return;
    }
    const found = this.memberForSession(client.sessionId);
    if (!found) return;
    const state = this.game;
    if (this.status !== "PLAYING" || !state || state.phase !== "ROUND_COMPLETED" || state.matchComplete) {
      this.sendError(client, "WRONG_PHASE", "There is no next hand to start.");
      return;
    }
    if (this.nextHandVotes.has(found.member.playerId)) return;
    this.nextHandVotes.add(found.member.playerId);
    this.broadcastSystem(`${found.member.name} is ready for the next hand.`);
    const connected = this.connectedMembers();
    if (connected.length > 0 && connected.every((m) => this.nextHandVotes.has(m.playerId))) {
      this.beginNextHand();
    }
  }

  private handleRematch(client: Client): void {
    if (!this.allow(client, "rematch")) {
      this.sendError(client, "RATE_LIMITED", "Too many requests.");
      return;
    }
    const found = this.memberForSession(client.sessionId);
    if (!found) return;
    const state = this.game;
    if (this.status !== "FINISHED" || !state || !state.matchComplete) {
      this.sendError(client, "WRONG_PHASE", "The match is not finished.");
      return;
    }
    if (this.rematchVotes.has(found.member.playerId)) return;
    this.rematchVotes.add(found.member.playerId);
    this.broadcastSystem(`${found.member.name} wants a rematch.`);
    const connected = this.connectedMembers();
    if (connected.length > 0 && connected.every((m) => this.rematchVotes.has(m.playerId))) {
      this.startMatch();
    }
  }

  private handleChat(client: Client, payload: unknown): void {
    const found = this.memberForSession(client.sessionId);
    if (!found) return;
    if (!this.allow(client, "chat")) {
      this.sendError(client, "RATE_LIMITED", "Slow down on chat.");
      return;
    }
    if (!isRecord(payload)) {
      this.sendError(client, "BAD_REQUEST", "Invalid chat message.");
      return;
    }
    let kind: ChatMessage["kind"];
    let text: string | null = null;
    if (payload.kind === "quick") {
      const quick = QUICK_CHAT.find((q) => q.id === payload.quickId);
      if (!quick) {
        this.sendError(client, "BAD_REQUEST", "Unknown quick chat.");
        return;
      }
      kind = "quick";
      text = quick.text;
    } else if (payload.kind === "text") {
      text = sanitizeChatText(payload.text);
      if (!text) {
        this.sendError(client, "BAD_REQUEST", "Message is empty.");
        return;
      }
      kind = "text";
    } else {
      this.sendError(client, "BAD_REQUEST", "Invalid chat kind.");
      return;
    }
    const message: ChatMessage = {
      id: generateSecret(8),
      kind,
      playerId: found.member.playerId,
      seat: found.member.seat,
      name: found.member.name,
      text,
      ts: Date.now(),
    };
    this.broadcast("chat", { message });
  }

  private handleReaction(client: Client, payload: unknown): void {
    const found = this.memberForSession(client.sessionId);
    if (!found) return;
    const id: ReactionId | null = isRecord(payload) && isReactionId(payload.id) ? payload.id : null;
    if (!id) {
      this.sendError(client, "BAD_REQUEST", "Unknown reaction.");
      return;
    }
    if (!this.allow(client, "reaction")) {
      this.sendError(client, "RATE_LIMITED", "Slow down on reactions.");
      return;
    }
    const definition = REACTIONS.find((r) => r.id === id)!;
    const reaction: ReactionMessage = {
      id,
      label: definition.label,
      seat: found.member.seat,
      playerId: found.member.playerId,
      ts: Date.now(),
    };
    this.broadcast("reaction", { reaction });
  }
}

/** Used by the HTTP layer to describe a room without exposing its instance. */
export async function describeRoom(code: string): Promise<{
  exists: true;
  code: string;
  status: string;
  occupied: number;
  connected: number;
  maxPlayers: number;
  createdAt: number | null;
} | { exists: false }> {
  try {
    const room = await matchMaker.getRoomById(code);
    if (!room || room.roomId !== code) return { exists: false };
    const metadata = (room.metadata ?? {}) as Record<string, unknown>;
    return {
      exists: true,
      code,
      status: typeof metadata.status === "string" ? metadata.status : "LOBBY",
      occupied: typeof metadata.occupied === "number" ? metadata.occupied : 0,
      connected: typeof metadata.connected === "number" ? metadata.connected : 0,
      maxPlayers: 3,
      createdAt: typeof metadata.createdAt === "number" ? metadata.createdAt : null,
    };
  } catch {
    return { exists: false };
  }
}
