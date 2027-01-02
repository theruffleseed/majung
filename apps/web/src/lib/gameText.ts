import type {
  ClaimOption,
  ClientGameState,
  GameSnapshot,
  LobbyView,
  LobbySeat,
  Seat,
  TileKind,
  WinPreview,
} from "@maju-ng/shared-types";
import type { FanItem, RoundResult, Settlement } from "@maju-ng/mahjong-engine";
import { MY_3P_KL_V1 } from "@maju-ng/rulesets";
import { sortTiles } from "@maju-ng/mahjong-engine";
import { tileName } from "@maju-ng/ui";

export type RelativeSeat = 0 | 1 | 2;

/** 0 = viewer (bottom), 1 = next player (right), 2 = previous player (left). */
export function relativeSeat(viewer: Seat, seat: Seat): RelativeSeat {
  return (((seat - viewer + 3) % 3) as RelativeSeat);
}

export function seatName(lobby: LobbyView | null, seat: Seat): string {
  const member = lobby?.seats?.[seat];
  return member?.name ?? `Seat ${seat + 1}`;
}

export function seatMember(lobby: LobbyView | null, seat: Seat): LobbySeat | null {
  return lobby?.seats?.[seat] ?? null;
}

export function formatScore(score: number): string {
  return score > 0 ? `+${score}` : String(score);
}

export function windLabel(wind: string): string {
  switch (wind) {
    case "E":
      return "East";
    case "S":
      return "South";
    case "W":
      return "West";
    case "N":
      return "North";
    default:
      return wind;
  }
}

export function sourceLabel(result: RoundResult | undefined, names: (seat: Seat) => string): string {
  if (!result) return "";
  if (result.outcome === "DRAW") return "No one won this hand";
  switch (result.source) {
    case "SELF_DRAW":
      return "Self draw";
    case "DISCARD":
      return result.loserSeat !== undefined ? `Won on ${names(result.loserSeat)}'s discard` : "Won on a discard";
    case "IMMEDIATE":
      return "Won at the deal";
    default:
      return result.winnerSeat !== undefined ? `${names(result.winnerSeat)} won` : "Win";
  }
}

export function outcomeTitle(result: RoundResult | undefined, names: (seat: Seat) => string, viewer: Seat): string {
  if (!result) return "";
  if (result.outcome === "DRAW") return "Draw";
  if (result.winnerSeat === viewer) return "You win";
  return `${result.winnerSeat !== undefined ? names(result.winnerSeat) : "Someone"} wins`;
}

export function settlementReasonLabel(reason: Settlement["reason"]): string {
  switch (reason) {
    case "WIN":
      return "Win payment";
    case "KONG":
      return "Kong payment";
    case "IMMEDIATE_BOMB":
      return "Immediate bomb";
    case "DANGEROUS_BOMB_DISCARD":
      return "Bomb discard";
    default:
      return reason;
  }
}

export function handSettlements(state: ClientGameState): Settlement[] {
  const start = state.result?.settlementStartIndex ?? 0;
  return state.settlements.slice(start);
}

export function sortedHand(state: ClientGameState, viewer: Seat): TileKind[] {
  const own = state.players[viewer];
  if (!own || !("hand" in own)) return [];
  return sortTiles(own.hand);
}

/**
 * Fan rows for a win. The engine already includes Bomb entries in `fanItems`;
 * only add fallback rows for any bomb code that is missing from that list.
 */
export function fanEntries(
  fanItems: FanItem[],
  bombs: string[],
  bombFan: number = MY_3P_KL_V1.scoring.bombFan,
): FanItem[] {
  const present = new Set(fanItems.map((item) => item.code));
  const missing = bombs
    .filter((code) => !present.has(code))
    .map((code) => ({ code, label: `Bomb · ${code}`, fan: bombFan }));
  return [...fanItems, ...missing];
}

export function previewLines(preview: WinPreview | undefined, bombFan = MY_3P_KL_V1.scoring.bombFan): string[] {
  if (!preview) return [];
  return fanEntries(preview.fanItems, preview.bombs, bombFan).map((item) => `${item.label} +${item.fan}`);
}

export function describeClaim(option: ClaimOption): string {
  const parts: string[] = [];
  parts.push(option.canWin ? "Win" : "No win");
  parts.push(option.pong.length > 0 ? "Pong" : "no pong");
  parts.push(option.kong ? "Kong" : "no kong");
  parts.push(option.chow.length > 0 ? "Chow" : "no chow");
  return parts.join(", ");
}

/** Whole seconds left on a server deadline, or null when there is no deadline. */
export function deadlineSeconds(deadlineAt: number | undefined, now: number): number | null {
  if (deadlineAt === undefined) return null;
  return Math.max(0, Math.ceil((deadlineAt - now) / 1000));
}

function deadlineSuffix(deadlineAt: number | undefined, now: number): string {
  const seconds = deadlineSeconds(deadlineAt, now);
  if (seconds === null) return "";
  return seconds > 0 ? ` · ${seconds}s` : " · time up";
}

/** Short line shown above the table explaining what the viewer is waiting for. */
export function tableStatusLine(
  snapshot: GameSnapshot,
  lobby: LobbyView | null,
  viewer: Seat,
  now: number,
): string {
  const game = snapshot.game;
  const choices = snapshot.choices;
  const name = (seat: Seat) => seatName(lobby, seat);
  if (game.phase === "ROUND_COMPLETED") return "Hand finished";
  if (game.phase === "CLAIM_WINDOW" && game.claimWindow) {
    const suffix = deadlineSuffix(snapshot.turnDeadlineAt, now);
    if (choices.claimOption) return `Choose whether to claim the discard${suffix}`;
    const responded = game.claimWindow.respondedSeats.includes(viewer);
    if (responded) return `Waiting for the other players${suffix}`;
    if (game.claimWindow.eligibleSeats.includes(viewer)) return `Choose whether to claim the discard${suffix}`;
    return `Waiting for a claim on ${tileName(game.claimWindow.tile)}${suffix}`;
  }
  if (game.phase === "ROBBERY_WINDOW" && game.robberyWindow) {
    const suffix = deadlineSuffix(snapshot.turnDeadlineAt, now);
    if (choices.robberyCanWin !== undefined) return `You can rob the added Kong${suffix}`;
    return `Waiting for robbery responses${suffix}`;
  }
  if (game.turnSeat === viewer) {
    const remaining = deadlineSeconds(snapshot.turnDeadlineAt, now);
    return remaining !== null ? `Your turn, ${remaining}s` : "Your turn";
  }
  return `${name(game.turnSeat)}'s turn`;
}

export function nextHandLine(resultDeadlineAt: number | undefined, now: number): string {
  if (!resultDeadlineAt) return "";
  const seconds = Math.max(0, Math.ceil((resultDeadlineAt - now) / 1000));
  return `Next hand in ${seconds}s`;
}

export function matchWinner(scores: [number, number, number]): { seat: Seat; tied: boolean } {
  let top: Seat = 0;
  for (let seat = 1; seat < 3; seat++) {
    if (scores[seat] > scores[top]) top = seat as Seat;
  }
  const tied = ([0, 1, 2] as Seat[]).some((seat) => seat !== top && scores[seat] === scores[top]);
  return { seat: top, tied };
}

export function canHostStart(lobby: LobbyView | null): { ok: boolean; reason: string } {
  if (!lobby) return { ok: false, reason: "Not in a room" };
  const seated = lobby.seats.filter((s): s is LobbySeat => s !== null);
  if (seated.length < 3) {
    const missing = 3 - seated.length;
    return { ok: false, reason: missing === 1 ? "Waiting for 1 more player" : `Waiting for ${missing} more players` };
  }
  if (seated.some((s) => !s.connected)) return { ok: false, reason: "Waiting for a player to reconnect" };
  const notReady = seated.filter((s) => !s.isHost && !s.ready);
  if (notReady.length > 0) {
    return {
      ok: false,
      reason: notReady.length === 1 ? `Waiting for ${notReady[0].name} to ready up` : "Waiting for players to ready up",
    };
  }
  return { ok: true, reason: "" };
}

export function inviteText(code: string, url: string): string {
  return `Join my Maju-ng mahjong table. Room code ${code}. ${url}`;
}

export function joinUrl(code: string, origin: string): string {
  return `${origin.replace(/\/$/, "")}/join?code=${code}`;
}
