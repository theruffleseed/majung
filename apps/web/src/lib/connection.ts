"use client";

import { Client, type Room } from "@colyseus/sdk";
import { normalizeAvatarConfig } from "@maju-ng/avatar-system";
import {
  PROTOCOL_VERSION,
  ROOM_NAME,
  sanitizeName,
  type ClientGameAction,
  type ClientMessageBody,
  type ClientMessageType,
  type ReactionId,
  type RoomSettings,
  type Seat,
} from "@maju-ng/shared-types";
import { gameServerUrl } from "./api";
import {
  clearSession,
  loadPlayerId,
  loadSession,
  resetPlayerId,
  saveSession,
  type Profile,
} from "./storage";
import { useGameStore } from "./store";

export class ConnectError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConnectError";
  }
}

let client: Client | null = null;
let currentRoom: Room | null = null;
let connectAttempt = 0;

function getClient(): Client {
  if (!client) client = new Client(gameServerUrl());
  return client;
}

const KNOWN_CODES = [
  "PROTOCOL_MISMATCH",
  "AUTH_FAILED",
  "SEAT_IN_USE",
  "ROOM_FULL",
  "ROOM_NOT_FOUND",
  "BAD_REQUEST",
  "ALREADY_STARTED",
] as const;

export function errorCode(error: unknown): string {
  const text = error instanceof Error ? `${error.message} ${error.name}` : String(error ?? "");
  for (const code of KNOWN_CODES) {
    if (text.includes(code)) return code;
  }
  return "UNKNOWN";
}

function describeConnectCode(code: string): string {
  switch (code) {
    case "ROOM_FULL":
      return "This room is full.";
    case "ALREADY_STARTED":
      return "That match has already started.";
    case "ROOM_NOT_FOUND":
      return "Room not found. Check the code.";
    case "AUTH_FAILED":
      return "Could not rejoin that seat.";
    case "SEAT_IN_USE":
      return "This seat is already open in another tab or device.";
    case "BAD_REQUEST":
      return "The server rejected the join details.";
    case "PROTOCOL_MISMATCH":
      return "This app needs an update before it can join that room.";
    default:
      return "Could not reach the game server.";
  }
}

function resetRoomState(): void {
  useGameStore.setState({
    room: null,
    snapshot: null,
    seat: null,
    isHost: false,
    resumeKey: null,
    chats: [],
    reactions: [],
    lastError: null,
    clockOffset: 0,
  });
}

function rememberSession(room: Room, playerId: string, resumeKey: string, fallback: Profile): void {
  if (!resumeKey || resumeKey.length < 16) return;
  const code = room.roomId;
  const store = useGameStore.getState();
  const own = store.room?.seats.find((member) => member !== null && member.playerId === playerId) ?? null;
  const existing = loadSession(code);
  saveSession({
    roomCode: code,
    playerId,
    resumeKey,
    reconnectionToken: room.reconnectionToken || existing?.reconnectionToken,
    name: own?.name ?? store.profile.name ?? fallback.name,
    avatar: own?.avatar ?? store.profile.avatar ?? fallback.avatar,
    savedAt: Date.now(),
  });
}

function attach(room: Room): void {
  currentRoom = room;
  // Keep auto-reconnect inside the server's reconnection grace window. Without this
  // the SDK gives up quickly or refuses to retry a drop during the first few seconds.
  room.reconnection.enabled = true;
  room.reconnection.minUptime = 0;
  room.reconnection.delay = 300;
  room.reconnection.minDelay = 300;
  room.reconnection.maxDelay = 3000;
  room.reconnection.maxRetries = 14;

  room.onMessage("welcome", (body: any) => {
    const now = Date.now();
    const store = useGameStore.getState();
    const snapshot = body.snapshot ?? null;
    useGameStore.setState({
      status: "connected",
      room: body.room,
      seat: body.seat,
      isHost: body.isHost,
      resumeKey: body.resumeKey,
      playerId: body.playerId,
      snapshot,
      clockOffset: snapshot ? snapshot.serverNow - now : 0,
      lastError: null,
    });
    rememberSession(room, body.playerId, body.resumeKey, store.profile);
  });

  room.onMessage("lobby", (body: any) => {
    const store = useGameStore.getState();
    const roomView = body.room;
    useGameStore.setState({ room: roomView });
    const own = roomView.seats?.find((member: any) => member && member.playerId === (store.playerId ?? "")) ?? null;
    const existing = loadSession(roomView.code);
    const resumeKey = store.resumeKey ?? existing?.resumeKey ?? "";
    if (own && resumeKey.length >= 16) {
      saveSession({
        roomCode: roomView.code,
        playerId: own.playerId,
        resumeKey,
        reconnectionToken: room.reconnectionToken || existing?.reconnectionToken,
        name: own.name,
        avatar: own.avatar,
        savedAt: Date.now(),
      });
    }
  });

  room.onMessage("snapshot", (body: any) => {
    const snapshot = body.snapshot;
    useGameStore.setState({
      snapshot,
      clockOffset: snapshot ? snapshot.serverNow - Date.now() : 0,
    });
  });

  room.onMessage("chat", (body: any) => {
    const message = body.message;
    const chats = [...useGameStore.getState().chats, message].slice(-120);
    useGameStore.setState({ chats });
  });

  room.onMessage("reaction", (body: any) => {
    const reaction = body.reaction;
    const reactions = [...useGameStore.getState().reactions, reaction].slice(-24);
    useGameStore.setState({ reactions });
  });

  room.onMessage("error", (body: any) => {
    useGameStore.setState({
      lastError: {
        code: body.code,
        message: typeof body.message === "string" && body.message.length > 0 ? body.message : "Something went wrong.",
        requestId: body.requestId,
        at: Date.now(),
      },
    });
  });

  room.onDrop(() => {
    if (currentRoom !== room) return;
    if (useGameStore.getState().status === "connected") {
      useGameStore.setState({ status: "reconnecting" });
    }
  });

  room.onReconnect(() => {
    if (currentRoom !== room) return;
    useGameStore.setState({ status: "connected" });
    room.send("sync", {});
  });

  room.onLeave(() => {
    if (currentRoom !== room) return;
    currentRoom = null;
    useGameStore.setState({ status: "disconnected" });
  });
}

async function closeCurrent(consented = true): Promise<void> {
  const room = currentRoom;
  currentRoom = null;
  if (!room) return;
  try {
    await room.leave(consented);
  } catch {
    // Already closed.
  }
}

function joinPayload(playerId: string, profile: Profile, resumeKey?: string) {
  return {
    playerId,
    name: sanitizeName(profile.name),
    avatar: normalizeAvatarConfig(profile.avatar),
    protocolVersion: PROTOCOL_VERSION,
    ...(resumeKey ? { resumeKey } : {}),
  };
}

export async function createRoom(profile: Profile): Promise<string> {
  const attempt = ++connectAttempt;
  await closeCurrent(true);
  resetRoomState();
  useGameStore.setState({ status: "connecting" });
  const playerId = useGameStore.getState().playerId || loadPlayerId();
  try {
    const room = await getClient().create(ROOM_NAME, joinPayload(playerId, profile));
    if (attempt !== connectAttempt) {
      await room.leave(true).catch(() => {});
      throw new ConnectError("Cancelled.");
    }
    attach(room);
    room.send("sync", {});
    return room.roomId;
  } catch (error) {
    if (attempt !== connectAttempt) throw error;
    useGameStore.setState({ status: "disconnected" });
    if (error instanceof ConnectError) throw error;
    throw new ConnectError(
      errorCode(error) === "UNKNOWN" ? "Could not reach the game server. Check your connection and try again." : describeConnectCode(errorCode(error)),
    );
  }
}

let inFlightEnter: { key: string; promise: Promise<void> } | null = null;

/**
 * Enter a room by code. Uses the saved seat (reconnection token, then playerId +
 * resumeKey) when one exists for this room, otherwise joins as a new guest seat.
 *
 * Repeated calls for the same room and profile share one in-flight attempt.
 * This prevents React StrictMode's double-invoked effects (or a double tap)
 * from racing two joins for the same seat.
 */
export function enterRoom(code: string, profile: Profile): Promise<void> {
  const key = `${code}|${profile.name}|${JSON.stringify(profile.avatar)}`;
  if (inFlightEnter && inFlightEnter.key === key) return inFlightEnter.promise;
  const promise = doEnterRoom(code, profile);
  inFlightEnter = { key, promise };
  const clear = () => {
    if (inFlightEnter?.promise === promise) inFlightEnter = null;
  };
  promise.then(clear, clear);
  return promise;
}

async function doEnterRoom(code: string, profile: Profile): Promise<void> {
  const attempt = ++connectAttempt;
  await closeCurrent(true);
  resetRoomState();
  useGameStore.setState({ status: "connecting" });
  const sdk = getClient();
  const session = loadSession(code);

  if (session) {
    if (session.reconnectionToken) {
      try {
        const room = await sdk.reconnect(session.reconnectionToken);
        if (attempt !== connectAttempt) {
          await room.leave(true).catch(() => {});
          throw new ConnectError("Cancelled.");
        }
        attach(room);
        room.send("sync", {});
        return;
      } catch (error) {
        if (error instanceof ConnectError) throw error;
        // Fall through to a seat resume with playerId + resumeKey.
      }
    }
    try {
      const resumedProfile: Profile = {
        name: profile.name || session.name,
        avatar: profile.avatar,
      };
      const room = await sdk.joinById(code, joinPayload(session.playerId, resumedProfile, session.resumeKey));
      if (attempt !== connectAttempt) {
        await room.leave(true).catch(() => {});
        throw new ConnectError("Cancelled.");
      }
      attach(room);
      room.send("sync", {});
      return;
    } catch (error) {
      if (error instanceof ConnectError) throw error;
      const failure = errorCode(error);
      if (failure === "SEAT_IN_USE") {
        useGameStore.setState({ status: "disconnected" });
        throw new ConnectError(describeConnectCode(failure));
      }
      if (failure === "ROOM_NOT_FOUND" || failure === "PROTOCOL_MISMATCH") {
        clearSession(code);
        useGameStore.setState({ status: "disconnected" });
        throw new ConnectError(describeConnectCode(failure));
      }
      // The saved seat is gone. In a running match there is no new seat to take.
      if (failure === "ALREADY_STARTED") {
        clearSession(code);
        useGameStore.setState({ status: "disconnected" });
        throw new ConnectError("That match has already started and your seat is no longer available.");
      }
      // AUTH_FAILED or BAD_REQUEST: the room may still be in the lobby; try a fresh seat.
      clearSession(code);
      if (failure === "BAD_REQUEST") {
        useGameStore.setState({ status: "disconnected" });
        throw new ConnectError(describeConnectCode(failure));
      }
    }
  }

  const playerId = session ? resetPlayerId() : useGameStore.getState().playerId || loadPlayerId();
  if (session) useGameStore.setState({ playerId });
  try {
    const room = await sdk.joinById(code, joinPayload(playerId, profile));
    if (attempt !== connectAttempt) {
      await room.leave(true).catch(() => {});
      throw new ConnectError("Cancelled.");
    }
    attach(room);
    room.send("sync", {});
  } catch (error) {
    if (error instanceof ConnectError) throw error;
    useGameStore.setState({ status: "disconnected" });
    const failure = errorCode(error);
    if (failure === "ROOM_NOT_FOUND") clearSession(code);
    throw new ConnectError(
      failure === "UNKNOWN" ? "Could not reach the game server. Check your connection and try again." : describeConnectCode(failure),
    );
  }
}

/** Called from the room page after a reload or an unexpected socket loss. */
export async function rejoinRoom(code: string, profile: Profile): Promise<void> {
  await enterRoom(code, profile);
}

export async function leaveRoom(): Promise<void> {
  const { room } = useGameStore.getState();
  const code = room?.code;
  if (code && room?.status === "LOBBY") clearSession(code);
  // Leaving a running or finished match keeps the saved seat so the player can come back.
  connectAttempt++;
  await closeCurrent(true);
  resetRoomState();
  useGameStore.setState({ status: "idle" });
}

export function send<K extends ClientMessageType>(type: K, body: ClientMessageBody<K>): boolean {
  const room = currentRoom;
  if (!room) return false;
  try {
    room.send(type, body);
    return true;
  } catch {
    return false;
  }
}

export function sendAction(action: ClientGameAction): boolean {
  const requestId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return send("action", { action, requestId });
}

export function sendProfile(profile: Profile): boolean {
  return send("profile", { name: sanitizeName(profile.name), avatar: normalizeAvatarConfig(profile.avatar) });
}

export function sendReady(ready: boolean): boolean {
  return send("ready", { ready });
}

export function sendSettings(settings: Partial<RoomSettings>): boolean {
  return send("settings", { settings });
}

export function sendStartMatch(): boolean {
  return send("start-match", {});
}

export function sendNextHand(): boolean {
  return send("next-hand", {});
}

export function sendRematch(): boolean {
  return send("rematch", {});
}

export function sendChat(kind: "quick" | "text", payload: { quickId?: string; text?: string }): boolean {
  return send("chat", { kind, ...payload });
}

export function sendReaction(id: ReactionId): boolean {
  return send("reaction", { id });
}

export function isInRoom(code: string): boolean {
  return currentRoom !== null && currentRoom.roomId === code;
}

export type { Seat };
