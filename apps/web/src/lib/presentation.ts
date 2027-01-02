import type { AvatarClipId } from "@maju-ng/avatar-system";
import type { GamePhase, RoundResult, Settlement } from "@maju-ng/mahjong-engine";
import {
  CLAIM_WINDOW_SECONDS,
  DEFAULT_TURN_SECONDS,
  ROBBERY_WINDOW_SECONDS,
  type ReactionId,
  type ReactionMessage,
  type Seat,
} from "@maju-ng/shared-types";

/** How long a chat reaction keeps the reacting avatar in its reaction clip. */
export const REACTION_DISPLAY_MS = 2200;

/** Map a server-provided reaction to the closest self-hosted avatar clip. */
export function reactionClip(id: ReactionId | undefined): AvatarClipId {
  switch (id) {
    case "huat":
    case "nice":
      return "win";
    case "oops":
    case "sakit":
      return "lose";
    case "breathe":
      return "thinking";
    case "gg":
    default:
      return "react";
  }
}

/** Latest reaction for each seat that is still inside the display window. */
export function activeReactionsBySeat(
  reactions: ReactionMessage[],
  now: number,
): Map<Seat, ReactionId> {
  const active = new Map<Seat, { id: ReactionId; ts: number }>();
  for (const reaction of reactions) {
    if (now - reaction.ts > REACTION_DISPLAY_MS) continue;
    const previous = active.get(reaction.seat);
    if (!previous || reaction.ts >= previous.ts) {
      active.set(reaction.seat, { id: reaction.id, ts: reaction.ts });
    }
  }
  const result = new Map<Seat, ReactionId>();
  for (const [seat, entry] of active) result.set(seat, entry.id);
  return result;
}

export interface SeatAvatarClipInput {
  seat: Seat;
  phase: GamePhase;
  turnSeat: Seat;
  outcome?: RoundResult["outcome"];
  winnerSeat?: Seat;
  reaction?: ReactionId;
  reducedMotion?: boolean;
}

/**
 * Presentation-only avatar clip selection. Reactions briefly override the
 * turn/result pose, and reduced motion always settles on idle.
 */
export function avatarClipForSeat(input: SeatAvatarClipInput): AvatarClipId {
  if (input.reducedMotion) return "idle";
  if (input.reaction) return reactionClip(input.reaction);
  if (input.phase === "ROUND_COMPLETED") {
    if (input.outcome === "WIN" && input.winnerSeat !== undefined) {
      return input.seat === input.winnerSeat ? "win" : "lose";
    }
    return "idle";
  }
  if (input.phase === "AWAITING_DISCARD" && input.turnSeat === input.seat) return "thinking";
  return "idle";
}

/** Fraction of the current turn/claim/robbery window still remaining, clamped to 0..1. */
export function turnTimerFraction(input: {
  phase: GamePhase;
  deadlineAt: number | undefined;
  now: number;
  turnSeconds?: number;
}): number | null {
  if (input.deadlineAt === undefined) return null;
  let totalMs: number;
  switch (input.phase) {
    case "AWAITING_DISCARD":
      totalMs = (input.turnSeconds ?? DEFAULT_TURN_SECONDS) * 1000;
      break;
    case "CLAIM_WINDOW":
      totalMs = CLAIM_WINDOW_SECONDS * 1000;
      break;
    case "ROBBERY_WINDOW":
      totalMs = ROBBERY_WINDOW_SECONDS * 1000;
      break;
    default:
      return null;
  }
  if (totalMs <= 0) return null;
  return Math.min(1, Math.max(0, (input.deadlineAt - input.now) / totalMs));
}

/** Staggered animation delay for a result section; zero when motion is reduced. */
export function resultStageDelayMs(index: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  return Math.max(0, index) * 70;
}

/**
 * Net score change per seat for the settlements shown on the result panel.
 * Derived directly from authoritative settlements, never recomputed locally.
 */
export function settlementNetBySeat(settlements: Settlement[]): [number, number, number] {
  const net: [number, number, number] = [0, 0, 0];
  for (const settlement of settlements) {
    net[settlement.to] += settlement.amount;
    net[settlement.from] -= settlement.amount;
  }
  return net;
}
