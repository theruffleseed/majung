import type {
  ClaimOption,
  ClaimResponse,
  ClientGameState,
  Seat,
  SelfActions,
  TileKind,
} from "@maju-ng/mahjong-engine";

export type {
  ClaimOption,
  ClaimResponse,
  ClientGameState,
  Seat,
  SelfActions,
  TileKind,
  WinPreview,
} from "@maju-ng/mahjong-engine";

export const PROTOCOL_VERSION = 1;
export const ROOM_NAME = "majung";
export const ROOM_CODE_LENGTH = 6;
/** Ambiguous characters (0/O, 1/I) are left out of room codes. */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const MAX_PLAYERS = 3;
export const NAME_MAX_LENGTH = 16;
export const CHAT_MAX_LENGTH = 100;
export const DEFAULT_TURN_SECONDS = 25;
export const DEFAULT_NEXT_HAND_SECONDS = 12;
export const TURN_SECOND_OPTIONS = [15, 25, 40] as const;

export type AvatarPersonality = "playful" | "tsundere" | "elegant";

export interface AvatarAppearanceConfig {
  preset: string;
  skinTone: string;
  undertone: "warm" | "neutral" | "cool";
  eyeColor: string;
  lipColor: string;
}

export interface AvatarBodyParams {
  height: number;
  build: number;
  shoulders: number;
  waist: number;
  hips: number;
  arms: number;
  legs: number;
  thigh: number;
  calf: number;
  chestVolume: number;
  chestWidth: number;
  chestProjection: number;
}

export interface AvatarHairConfig {
  style: string;
  color: string;
  highlights: string;
}

export interface AvatarOutfitConfig {
  category: string;
  top: string;
  bottom: string;
  topColor: string;
  bottomColor: string;
  accentColor: string;
  secondaryColor: string;
}

export interface AvatarConfig {
  /** Normalised character config schema version (Phase 9 v2). */
  version?: number;
  /** Mesh model id from @maju-ng/avatar-system (self-hosted realistic preset). */
  model?: string;
  /** Expressive personality profile used for reactions and voice delivery. */
  personality?: AvatarPersonality;
  /** Legacy flat styling metadata retained and kept in sync for profile compatibility. */
  body: string;
  skin: string;
  hairStyle: string;
  hairColor: string;
  topColor: string;
  bottomColor: string;
  accentColor: string;
  accessory: "none" | "glasses" | "headband" | "earrings";
  hat: "none" | "songkok" | "cap" | "kain";
  appearance?: AvatarAppearanceConfig;
  bodyParams?: AvatarBodyParams;
  hair?: AvatarHairConfig;
  outfit?: AvatarOutfitConfig;
  accessories?: string[];
}

export interface RoomSettings {
  turnSeconds: number;
  nextHandSeconds: number;
}

export interface LobbySeat {
  seat: Seat;
  playerId: string;
  name: string;
  avatar: AvatarConfig;
  isHost: boolean;
  ready: boolean;
  connected: boolean;
}

export type RoomStatus = "LOBBY" | "PLAYING" | "FINISHED";

export interface LobbyView {
  code: string;
  status: RoomStatus;
  hostPlayerId: string;
  seats: Array<LobbySeat | null>;
  ruleset: {
    id: string;
    name: string;
    version: string;
    minimumFan: number;
    maximumPaidFan: number;
    stake: number;
  };
  settings: RoomSettings;
  createdAt: number;
}

/** The viewer's own actionable choices, already scoped to their seat by the server. */
export interface ViewerChoices {
  seat: Seat;
  selfActions?: SelfActions;
  claimOption?: ClaimOption;
  robberyCanWin?: boolean;
}

export interface GameSnapshot {
  /** Sanitized authoritative view produced by the engine for this seat only. */
  game: ClientGameState;
  choices: ViewerChoices;
  serverNow: number;
  turnDeadlineAt?: number;
  resultDeadlineAt?: number;
  paused: boolean;
}

export type ClientGameAction =
  | { type: "DISCARD"; tile: TileKind }
  | { type: "OFFER_FEI" }
  | { type: "KONG"; tile: TileKind; mode: "concealed" | "added" }
  | { type: "WIN" }
  | { type: "CLAIM_RESPONSE"; response: ClaimResponse }
  | { type: "ROBBERY_RESPONSE"; response: { type: "WIN" | "PASS" } };

export const CLAIM_WINDOW_SECONDS = 12;
export const ROBBERY_WINDOW_SECONDS = 10;
export const NEXT_HAND_MIN_SECONDS = 5;
export const NEXT_HAND_MAX_SECONDS = 120;

export type ClientMessage =
  | { type: "sync" }
  | { type: "profile"; name: string; avatar: AvatarConfig }
  | { type: "ready"; ready: boolean }
  | { type: "settings"; settings: Partial<RoomSettings> }
  | { type: "start-match" }
  | { type: "action"; action: ClientGameAction; requestId?: string }
  | { type: "next-hand" }
  | { type: "rematch" }
  | { type: "chat"; kind: "quick" | "text"; text?: string; quickId?: string }
  | { type: "reaction"; id: ReactionId }
  | { type: "ping"; t: number };

export type ServerMessage =
  | {
      type: "welcome";
      protocolVersion: number;
      playerId: string;
      seat: Seat;
      isHost: boolean;
      resumeKey: string;
      room: LobbyView;
      snapshot?: GameSnapshot;
    }
  | { type: "lobby"; room: LobbyView }
  | { type: "snapshot"; snapshot: GameSnapshot }
  | { type: "chat"; message: ChatMessage }
  | { type: "reaction"; reaction: ReactionMessage }
  | { type: "error"; code: ProtocolErrorCode; message: string; requestId?: string }
  | { type: "pong"; t: number; serverNow: number };

/** Wire helpers: each Colyseus channel is named after `type` and carries the rest of the message. */
export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type ClientMessageType = ClientMessage["type"];
export type ServerMessageType = ServerMessage["type"];
export type ClientMessageOf<T extends ClientMessageType> = Extract<ClientMessage, { type: T }>;
export type ServerMessageOf<T extends ServerMessageType> = Extract<ServerMessage, { type: T }>;
export type ClientMessageBody<T extends ClientMessageType> = Omit<ClientMessageOf<T>, "type">;
export type ServerMessageBody<T extends ServerMessageType> = Omit<ServerMessageOf<T>, "type">;
/** Channel names used with `room.send` / `room.onMessage`. */
export type ClientChannel = ClientMessageType;
export type ServerChannel = ServerMessageType;

export type ProtocolErrorCode =
  | "PROTOCOL_MISMATCH"
  | "AUTH_FAILED"
  | "SEAT_IN_USE"
  | "ROOM_FULL"
  | "ROOM_NOT_FOUND"
  | "BAD_REQUEST"
  | "NOT_HOST"
  | "NOT_IN_LOBBY"
  | "NOT_ENOUGH_PLAYERS"
  | "PLAYERS_NOT_READY"
  | "ALREADY_STARTED"
  | "NOT_PLAYING"
  | "WRONG_PHASE"
  | "NOT_YOUR_TURN"
  | "INVALID_ACTION"
  | "RATE_LIMITED"
  | "STALE_RESUME"
  | "INTERNAL";

export const QUICK_CHAT = [
  { id: "nice", text: "Nice one" },
  { id: "close", text: "So close" },
  { id: "huat", text: "Huat ah!" },
  { id: "sorry", text: "Sorry" },
  { id: "think", text: "Give me a second" },
  { id: "gg", text: "Good game" },
] as const;

export type QuickChatId = (typeof QUICK_CHAT)[number]["id"];

export const REACTIONS = [
  { id: "huat", label: "Huat!", tone: "gold" },
  { id: "nice", label: "Nice!", tone: "green" },
  { id: "oops", label: "Oops", tone: "red" },
  { id: "sakit", label: "Sakit!", tone: "orange" },
  { id: "gg", label: "GG", tone: "blue" },
  { id: "breathe", label: "Breathe", tone: "slate" },
] as const;

export type ReactionId = (typeof REACTIONS)[number]["id"];
export type ReactionTone = (typeof REACTIONS)[number]["tone"];

export interface ChatMessage {
  id: string;
  kind: "quick" | "text" | "system";
  playerId?: string;
  seat?: Seat;
  name?: string;
  text: string;
  ts: number;
}

export interface ReactionMessage {
  id: ReactionId;
  label: string;
  seat: Seat;
  playerId: string;
  ts: number;
}

export function sanitizeName(raw: unknown): string {
  if (typeof raw !== "string") return "Guest";
  // Strip control characters and collapse whitespace; keep letters in any script.
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX_LENGTH);
  return cleaned.length > 0 ? cleaned : "Guest";
}

export function sanitizeChatText(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CHAT_MAX_LENGTH);
  return cleaned.length > 0 ? cleaned : null;
}

export function isReactionId(value: unknown): value is ReactionId {
  return typeof value === "string" && REACTIONS.some((r) => r.id === value);
}

export function normalizeTurnSeconds(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_TURN_SECONDS;
  const allowed = TURN_SECOND_OPTIONS as readonly number[];
  if (allowed.includes(n)) return n;
  return Math.min(60, Math.max(10, Math.round(n)));
}
