import type { RoundWind, Ruleset } from "@maju-ng/rulesets";
import type { TileKind } from "./tiles";

export type Seat = 0 | 1 | 2;
export type MeldType = "CHOW" | "PONG" | "KONG";

export interface Meld {
  id: string;
  type: MeldType;
  /** Physical tiles in the meld; Fei placeholders appear as "FEI". */
  tiles: TileKind[];
  /** Number of Fei slots currently used in this meld. */
  feiSlots: number;
  /** Natural tile represented by Fei slots (pong/chow). */
  representKind?: TileKind;
  concealed: boolean;
  added?: boolean;
  claimed?: boolean;
  from?: Seat;
}

export interface PlayerState {
  seat: Seat;
  hand: TileKind[];
  melds: Meld[];
  /** Exposed bonus tiles (flowers, seasons, animals, faces, offered Fei). */
  bonuses: TileKind[];
  offeredFei: TileKind[];
  discards: TileKind[];
  connected: boolean;
}

export interface PongOption {
  feiSlots: number;
  /** Tiles consumed from the claimer's hand (discard supplies one natural tile). */
  fromHand: TileKind[];
}

export interface ChowOption {
  sequenceStart: number;
  /** Ordered three tiles of the sequence; the missing rank is represented by FEI. */
  tiles: TileKind[];
  feiSlots: number;
  representKind?: TileKind;
  /** Tiles consumed from the claimer's hand. */
  fromHand: TileKind[];
}

export interface ClaimOption {
  seat: Seat;
  canWin: boolean;
  winPreview?: WinPreview;
  pong: PongOption[];
  kong: boolean;
  chow: ChowOption[];
}

export type ClaimResponse =
  | { type: "PASS" }
  | { type: "WIN" }
  | { type: "PONG"; feiSlots: number }
  | { type: "KONG" }
  | { type: "CHOW"; sequenceStart: number; feiSlots: number; representKind?: TileKind };

export interface ClaimWindow {
  discarder: Seat;
  tile: TileKind;
  firstDiscardOfHand: boolean;
  options: Partial<Record<Seat, ClaimOption>>;
  eligibleSeats: Seat[];
  responses: Partial<Record<Seat, ClaimResponse>>;
}

export interface RobberyWindow {
  declarer: Seat;
  tile: TileKind;
  meldIndex: number;
  eligibleSeats: Seat[];
  canWin: Partial<Record<Seat, boolean>>;
  responses: Partial<Record<Seat, { type: "WIN" | "PASS" }>>;
}

export interface DrawFlags {
  /** Winning tile arrived as a bonus replacement (flower/bonus replacement win +1). */
  bonusReplacement: boolean;
  /** Winning tile arrived as a Kong replacement (kong replacement win +1). */
  kongReplacement: boolean;
  /** Consecutive Kong replacement draws since the last discard/claim. */
  kongChain: number;
  /** A Kong replacement revealed a bonus and this draw is its replacement. */
  bonusAfterKong: boolean;
  /** Self-draw on the final drawable wall tile (Moon Grab). */
  lastTileDraw: boolean;
  /** Won by robbing an added Kong. */
  robAddedKong: boolean;
}

export interface FanItem {
  code: string;
  label: string;
  fan: number;
}

export interface WinPreview {
  rawFan: number;
  paidFan: number;
  fanItems: FanItem[];
  bombs: string[];
  winningHand?: TileKind[];
}

export type SettlementReason = "WIN" | "KONG" | "IMMEDIATE_BOMB" | "DANGEROUS_BOMB_DISCARD";

export interface Settlement {
  from: Seat;
  to: Seat;
  amount: number;
  reason: SettlementReason;
  detail?: string;
}

export type RoundOutcome = "WIN" | "DRAW";

export interface RoundResult {
  outcome: RoundOutcome;
  winnerSeat?: Seat;
  loserSeat?: Seat;
  source?: "SELF_DRAW" | "DISCARD" | "IMMEDIATE";
  rawFan?: number;
  paidFan?: number;
  fanItems: FanItem[];
  bombs: string[];
  winningHand?: TileKind[];
  settlementStartIndex: number;
}

export type GamePhase = "AWAITING_DISCARD" | "CLAIM_WINDOW" | "ROBBERY_WINDOW" | "ROUND_COMPLETED";

export interface LastDiscard {
  seat: Seat;
  tile: TileKind;
  firstDiscardOfHand: boolean;
}

export type GameEventType =
  | "GAME_CREATED"
  | "GAME_STARTED"
  | "TILE_DRAWN"
  | "TILE_DISCARDED"
  | "BONUS_REVEALED"
  | "BONUS_REPLACED"
  | "FEI_OFFERED"
  | "FEI_RAISED"
  | "CLAIM_WINDOW_OPENED"
  | "CLAIM_RESOLVED"
  | "CHOW_DECLARED"
  | "PONG_DECLARED"
  | "KONG_DECLARED"
  | "ROBBERY_WINDOW_OPENED"
  | "WIN_DECLARED"
  | "BOMB_DECLARED"
  | "PAYMENT_SETTLED"
  | "ROUND_COMPLETED"
  | "DEALER_ROTATED"
  | "MATCH_COMPLETED"
  | "PLAYER_JOINED"
  | "PLAYER_READY";

export interface GameEvent {
  seq: number;
  type: GameEventType;
  /** Seats named in the event. */
  seat?: Seat;
  from?: Seat;
  to?: Seat;
  tile?: TileKind;
  amount?: number;
  data?: Record<string, unknown>;
}

export interface GameState {
  engineVersion: string;
  ruleset: Ruleset;
  rulesetHash: string;
  seed: string;
  handNumber: number;
  roundWind: RoundWind;
  dealerSeat: Seat;
  roundStartDealer: Seat;
  matchScores: [number, number, number];
  matchComplete: boolean;
  wall: TileKind[];
  /** Index of the next normal draw from the head of the wall. */
  wallHead: number;
  /** Index of the next tail replacement draw (inclusive). */
  wallTail: number;
  players: [PlayerState, PlayerState, PlayerState];
  turnSeat: Seat;
  phase: GamePhase;
  drawFlags: DrawFlags;
  claimWindow?: ClaimWindow;
  robberyWindow?: RobberyWindow;
  lastDiscard?: LastDiscard;
  discardsMade: number;
  forbiddenDiscardKinds?: TileKind[];
  settlements: Settlement[];
  result?: RoundResult;
  events: GameEvent[];
}

export type GameAction =
  | { type: "DISCARD"; seat: Seat; tile: TileKind }
  | { type: "OFFER_FEI"; seat: Seat }
  | { type: "KONG"; seat: Seat; tile: TileKind; mode: "concealed" | "added" }
  | { type: "WIN"; seat: Seat }
  | { type: "CLAIM_RESPONSE"; seat: Seat; response: ClaimResponse }
  | { type: "ROBBERY_RESPONSE"; seat: Seat; response: { type: "WIN" | "PASS" } }
  | { type: "FORCE_PASS"; seat: Seat };

export interface ActionSuccess {
  ok: true;
  state: GameState;
  events: GameEvent[];
}

export interface ActionFailure {
  ok: false;
  error: string;
  code: ActionErrorCode;
  state: GameState;
}

export type ActionResult = ActionSuccess | ActionFailure;

export type ActionErrorCode =
  | "WRONG_PHASE"
  | "NOT_YOUR_TURN"
  | "NOT_ELIGIBLE"
  | "INVALID_TILE"
  | "ILLEGAL_ACTION"
  | "INVALID_CLAIM"
  | "ALREADY_RESPONDED"
  | "WIN_TOO_SMALL"
  | "UNKNOWN_ACTION";

export interface SelfActions {
  canWin: boolean;
  winPreview?: WinPreview;
  canOfferFei: boolean;
  concealedKongs: TileKind[];
  addedKongs: TileKind[];
  /** Tiles the player is barred from discarding this turn (optional house rule). */
  forbiddenDiscards: TileKind[];
  mustDiscard: boolean;
}

export interface PlayerView {
  seat: Seat;
  hand: TileKind[];
  handCount: number;
  melds: Meld[];
  bonuses: TileKind[];
  offeredFei: TileKind[];
  discards: TileKind[];
  connected: boolean;
  seatWind: "E" | "S" | "W";
  seatNumber: 1 | 2 | 3;
  isDealer: boolean;
  /** Own bonus-only flower/season scoring preview. */
  flowerFan: number;
}

export interface PublicPlayerView {
  seat: Seat;
  handCount: number;
  melds: Meld[];
  bonuses: TileKind[];
  offeredFei: TileKind[];
  discards: TileKind[];
  connected: boolean;
  seatWind: "E" | "S" | "W";
  seatNumber: 1 | 2 | 3;
  isDealer: boolean;
}

export interface ClientGameState {
  rulesetId: string;
  rulesetVersion: string;
  rulesetHash: string;
  handNumber: number;
  roundWind: RoundWind;
  dealerSeat: Seat;
  matchScores: [number, number, number];
  matchComplete: boolean;
  wallRemaining: number;
  turnSeat: Seat;
  phase: GamePhase;
  lastDiscard?: LastDiscard;
  claimWindow?: {
    discarder: Seat;
    tile: TileKind;
    eligibleSeats: Seat[];
    respondedSeats: Seat[];
  };
  robberyWindow?: {
    declarer: Seat;
    tile: TileKind;
    eligibleSeats: Seat[];
  };
  players: Array<PlayerView | PublicPlayerView>;
  viewerSeat: Seat;
  selfActions?: SelfActions;
  claimOption?: ClaimOption;
  robberyCanWin?: boolean;
  settlements: Settlement[];
  result?: RoundResult;
  recentEvents: GameEvent[];
  turnDeadlineMs?: number;
}
