import type { AvatarClipId, AvatarPersonality } from "@maju-ng/avatar-system";
import type { GameEvent, Seat, SelfActions, TileKind } from "@maju-ng/mahjong-engine";
import type { LobbyView, ReactionId, ReactionMessage } from "@maju-ng/shared-types";
import type { ReactionFrequency } from "./storage";
import {
  AVATAR_GESTURES,
  type AvatarExpressionId,
  type AvatarGestureId,
} from "./avatarAnimations";
import {
  VOICE_PERSONALITY_PROFILES,
  type AvatarVoiceCueId,
} from "./avatarVoice";

export type AvatarReactionKind =
  | "claim_pong"
  | "claim_chow"
  | "claim_kong"
  | "claim_victim"
  | "claim_observer"
  | "kong_declared"
  | "kong_observer"
  | "robbery_win"
  | "robbery_victim"
  | "robbery_observer"
  | "draw_useful"
  | "win_hand"
  | "lose_hand"
  | "win_observer"
  | "dangerous_mistake"
  | "draw_hand"
  | "match_win"
  | "match_lose"
  | "match_draw"
  | "emote_huat"
  | "emote_nice"
  | "emote_oops"
  | "emote_sakit"
  | "emote_gg"
  | "emote_breathe"
  | "ambient_idle";

export interface PerformanceVariant {
  expression: AvatarExpressionId;
  gesture: AvatarGestureId;
  clip: AvatarClipId;
  durationMs: number;
  voiceCue?: AvatarVoiceCueId;
}

export interface ReactionPlan {
  priority: number;
  cooldownMs: number;
  /** Observer/subtle reactions are frequency-gated by the controller. */
  subtle?: boolean;
  variants: readonly PerformanceVariant[];
}

const v = (
  expression: AvatarExpressionId,
  gesture: AvatarGestureId,
  clip: AvatarClipId,
  durationMs: number,
  voiceCue?: AvatarVoiceCueId,
): PerformanceVariant => ({ expression, gesture, clip, durationMs, voiceCue });

/**
 * Central animation manifest: authoritative reaction intent → expression,
 * gesture/dance, base clip, duration and optional Mandarin voice cue.
 */
export const REACTION_PLANS: Readonly<Record<AvatarReactionKind, ReactionPlan>> = {
  claim_pong: {
    priority: 66,
    cooldownMs: 2400,
    variants: [
      v("smug", "taunt", "discard", 2300, "tease"),
      v("happy", "clap", "discard", 2100, "excited"),
      v("pouting", "look_away", "draw", 2100, "tease"),
    ],
  },
  claim_chow: {
    priority: 60,
    cooldownMs: 2300,
    variants: [
      v("smug", "taunt", "discard", 2200, "tease"),
      v("happy", "clap", "discard", 2000, "excited"),
      v("pouting", "look_away", "draw", 2000, "tease"),
    ],
  },
  claim_kong: {
    priority: 84,
    cooldownMs: 2700,
    variants: [
      v("laughing", "fist_pump", "win", 2500, "excited"),
      v("laughing", "taunt", "discard", 2500, "laugh"),
      v("happy", "clap", "discard", 2300, "excited"),
    ],
  },
  claim_victim: {
    priority: 76,
    cooldownMs: 2700,
    variants: [
      v("shocked", "facepalm", "lose", 2600, "surprise"),
      v("angry", "stomp", "thinking", 2400, "frustration"),
      v("pouting", "look_away", "draw", 2300, "frustration"),
    ],
  },
  claim_observer: {
    priority: 38,
    cooldownMs: 4200,
    subtle: true,
    variants: [
      v("smug", "shrug", "draw", 1600, "vocal"),
      v("happy", "look_away", "draw", 1500, "vocal"),
    ],
  },
  kong_declared: {
    priority: 84,
    cooldownMs: 2800,
    variants: [
      v("laughing", "taunt", "discard", 2500, "excited"),
      v("laughing", "fist_pump", "win", 2400, "laugh"),
      v("happy", "clap", "discard", 2300, "excited"),
    ],
  },
  kong_observer: {
    priority: 44,
    cooldownMs: 4200,
    subtle: true,
    variants: [
      v("shocked", "shrug", "draw", 1700, "surprise"),
      v("smug", "look_away", "draw", 1600, "vocal"),
    ],
  },
  robbery_win: {
    priority: 97,
    cooldownMs: 5000,
    variants: [
      v("laughing", "fist_pump", "win", 3400, "victory"),
      v("laughing", "victory_dance", "win", 3600, "victory"),
      v("smug", "point", "discard", 3000, "tease"),
    ],
  },
  robbery_victim: {
    priority: 97,
    cooldownMs: 5000,
    variants: [
      v("shocked", "hands_on_head", "lose", 3600, "surprise"),
      v("angry", "stomp", "thinking", 3200, "frustration"),
      v("sad", "facepalm", "lose", 3400, "defeat"),
    ],
  },
  robbery_observer: {
    priority: 58,
    cooldownMs: 4500,
    subtle: true,
    variants: [
      v("shocked", "shrug", "draw", 1900, "surprise"),
      v("smug", "look_away", "draw", 1800, "vocal"),
    ],
  },
  draw_useful: {
    priority: 36,
    cooldownMs: 4200,
    variants: [
      v("happy", "clap", "discard", 1600, "useful"),
      v("happy", "taunt", "draw", 1600, "useful"),
    ],
  },
  win_hand: {
    priority: 90,
    cooldownMs: 5000,
    variants: [
      v("laughing", "victory_dance", "win", 3400, "victory"),
      v("happy", "fist_pump", "win", 3000, "victory"),
      v("laughing", "happy_dance", "win", 3200, "laugh"),
      v("smug", "clap", "discard", 2800, "laugh"),
    ],
  },
  lose_hand: {
    priority: 84,
    cooldownMs: 4600,
    variants: [
      v("sad", "facepalm", "lose", 2800, "defeat"),
      v("pouting", "look_away", "draw", 2500, "frustration"),
      v("angry", "stomp", "thinking", 2600, "frustration"),
      v("embarrassed", "embarrassed_shuffle", "draw", 2700, "embarrassed"),
    ],
  },
  win_observer: {
    priority: 46,
    cooldownMs: 4200,
    subtle: true,
    variants: [
      v("shocked", "shrug", "draw", 1800, "vocal"),
      v("happy", "clap", "draw", 1700, "laugh"),
    ],
  },
  dangerous_mistake: {
    priority: 88,
    cooldownMs: 4500,
    variants: [
      v("shocked", "hands_on_head", "lose", 3000, "surprise"),
      v("embarrassed", "facepalm", "lose", 2800, "embarrassed"),
      v("angry", "stomp", "thinking", 2800, "frustration"),
    ],
  },
  draw_hand: {
    priority: 30,
    cooldownMs: 5000,
    subtle: true,
    variants: [
      v("sad", "shrug", "draw", 1800, "frustration"),
      v("neutral", "look_away", "draw", 1500, "vocal"),
    ],
  },
  match_win: {
    priority: 100,
    cooldownMs: 6000,
    variants: [
      v("laughing", "victory_dance", "win", 4600, "victory"),
      v("laughing", "happy_dance", "win", 4400, "laugh"),
      v("happy", "fist_pump", "win", 4000, "victory"),
      v("happy", "clap", "discard", 3600, "laugh"),
    ],
  },
  match_lose: {
    priority: 100,
    cooldownMs: 6000,
    variants: [
      v("sad", "facepalm", "lose", 4000, "defeat"),
      v("pouting", "embarrassed_shuffle", "draw", 3800, "defeat"),
      v("angry", "stomp", "thinking", 3800, "frustration"),
      v("embarrassed", "look_away", "draw", 3600, "embarrassed"),
    ],
  },
  match_draw: {
    priority: 96,
    cooldownMs: 5000,
    variants: [
      v("neutral", "shrug", "draw", 2800, "vocal"),
      v("smug", "taunt", "discard", 3000, "tease"),
    ],
  },
  emote_huat: {
    priority: 78,
    cooldownMs: 3200,
    variants: [
      v("laughing", "victory_dance", "win", 3000, "laugh"),
      v("laughing", "taunt", "discard", 2800, "excited"),
      v("laughing", "laughing", "discard", 2800, "laugh"),
    ],
  },
  emote_nice: {
    priority: 68,
    cooldownMs: 2800,
    variants: [
      v("happy", "clap", "discard", 2200, "laugh"),
      v("smug", "taunt", "discard", 2200, "tease"),
    ],
  },
  emote_oops: {
    priority: 70,
    cooldownMs: 3000,
    variants: [
      v("embarrassed", "facepalm", "lose", 2400, "embarrassed"),
      v("embarrassed", "look_away", "draw", 2200, "embarrassed"),
    ],
  },
  emote_sakit: {
    priority: 72,
    cooldownMs: 3000,
    variants: [
      v("angry", "stomp", "thinking", 2200, "frustration"),
      v("pouting", "hands_on_head", "lose", 2300, "frustration"),
    ],
  },
  emote_gg: {
    priority: 74,
    cooldownMs: 3500,
    variants: [
      v("happy", "happy_dance", "win", 2800, "laugh"),
      v("smug", "taunt", "discard", 2600, "tease"),
    ],
  },
  emote_breathe: {
    priority: 55,
    cooldownMs: 4000,
    variants: [
      v("neutral", "sleepy_idle", "thinking", 2600, "vocal"),
      v("pouting", "shrug", "draw", 2200, "vocal"),
    ],
  },
  ambient_idle: {
    priority: 12,
    cooldownMs: 52000,
    variants: [
      v("neutral", "sleepy_idle", "thinking", 2600, "ambient"),
      v("happy", "shrug", "draw", 2200, "ambient"),
    ],
  },
};

export interface PersonalityProfile {
  id: AvatarPersonality;
  label: string;
  description: string;
  voiceRate: number;
  voiceVolumeScale: number;
  energy: number;
  gesturePreference: Partial<Record<AvatarReactionKind, AvatarGestureId>>;
}

export const PERSONALITY_PROFILES: Readonly<Record<AvatarPersonality, PersonalityProfile>> = {
  playful: {
    id: "playful",
    label: "Playful",
    description: "Laughs often, teases opponents and gives big reactions.",
    ...VOICE_PERSONALITY_PROFILES.playful,
    energy: 1.15,
    gesturePreference: {
      claim_pong: "taunt",
      claim_chow: "taunt",
      claim_kong: "taunt",
      kong_declared: "taunt",
      claim_victim: "facepalm",
      win_hand: "happy_dance",
      match_win: "happy_dance",
      lose_hand: "embarrassed_shuffle",
      match_lose: "embarrassed_shuffle",
      dangerous_mistake: "facepalm",
      emote_huat: "victory_dance",
      emote_nice: "taunt",
      emote_oops: "facepalm",
      emote_sakit: "stomp",
      emote_gg: "happy_dance",
      emote_breathe: "sleepy_idle",
    },
  },
  tsundere: {
    id: "tsundere",
    label: "Tsundere",
    description: "Pouts, gets flustered and really hates losing.",
    ...VOICE_PERSONALITY_PROFILES.tsundere,
    energy: 0.95,
    gesturePreference: {
      claim_pong: "look_away",
      claim_chow: "look_away",
      claim_kong: "fist_pump",
      kong_declared: "fist_pump",
      claim_victim: "stomp",
      win_hand: "fist_pump",
      match_win: "fist_pump",
      lose_hand: "stomp",
      match_lose: "stomp",
      dangerous_mistake: "stomp",
      emote_huat: "taunt",
      emote_nice: "taunt",
      emote_oops: "look_away",
      emote_sakit: "stomp",
      emote_gg: "taunt",
      emote_breathe: "shrug",
    },
  },
  elegant: {
    id: "elegant",
    label: "Elegant",
    description: "Calm, graceful and quietly confident.",
    ...VOICE_PERSONALITY_PROFILES.elegant,
    energy: 0.8,
    gesturePreference: {
      claim_pong: "clap",
      claim_chow: "clap",
      claim_kong: "clap",
      kong_declared: "clap",
      claim_victim: "look_away",
      win_hand: "clap",
      match_win: "clap",
      lose_hand: "look_away",
      match_lose: "look_away",
      dangerous_mistake: "facepalm",
      emote_huat: "clap",
      emote_nice: "clap",
      emote_oops: "facepalm",
      emote_sakit: "stomp",
      emote_gg: "clap",
      emote_breathe: "sleepy_idle",
    },
  },
};

export function personalityProfile(id: AvatarPersonality | undefined | null): PersonalityProfile {
  return PERSONALITY_PROFILES[id ?? "playful"] ?? PERSONALITY_PROFILES.playful;
}

export interface ReactionCursor {
  handNumber: number;
  lastSeq: number;
}

export interface ReactionResolverInput {
  handNumber: number;
  events: readonly GameEvent[];
  viewerSeat: Seat;
  matchScores: readonly [number, number, number];
  /** Viewer-owned private hand only, used for the local useful-draw heuristic. */
  viewerHand?: readonly TileKind[];
  selfActions?: Pick<SelfActions, "canWin" | "canOfferFei" | "concealedKongs" | "addedKongs"> | null;
}

export interface ReactionIntent {
  seat: Seat;
  kind: AvatarReactionKind;
  priority: number;
  sourceSeq: number;
  sourceKey: string;
  subtle: boolean;
}

export interface ReactionResolution {
  cursor: ReactionCursor;
  intents: ReactionIntent[];
  reset: boolean;
}

function asSeat(value: unknown): Seat | undefined {
  return value === 0 || value === 1 || value === 2 ? value : undefined;
}

function maxSeq(events: readonly GameEvent[]): number {
  let max = 0;
  for (const event of events) if (event.seq > max) max = event.seq;
  return max;
}

function otherSeats(...known: Array<Seat | undefined>): Seat[] {
  return ([0, 1, 2] as Seat[]).filter((seat) => !known.includes(seat));
}

export function createReactionCursor(handNumber: number, events: readonly GameEvent[]): ReactionCursor {
  return { handNumber, lastSeq: maxSeq(events) };
}

/**
 * Presentation-only heuristic for "useful draw". Only the viewer's own hand
 * is ever passed here; opponent hands remain private.
 */
export function isUsefulDraw(
  tile: TileKind | undefined,
  hand: readonly TileKind[] | undefined,
  selfActions?: ReactionResolverInput["selfActions"],
): boolean {
  if (!tile || !hand) return false;
  if (
    selfActions &&
    (selfActions.canWin ||
      selfActions.canOfferFei ||
      selfActions.concealedKongs.length > 0 ||
      selfActions.addedKongs.length > 0)
  ) {
    return true;
  }
  if (tile === "FEI") return true;
  return hand.filter((candidate) => candidate === tile).length >= 3;
}

function intent(
  seat: Seat,
  kind: AvatarReactionKind,
  sourceSeq: number,
  sourceKey: string,
): ReactionIntent {
  const plan = REACTION_PLANS[kind];
  return {
    seat,
    kind,
    priority: plan.priority,
    sourceSeq,
    sourceKey,
    subtle: plan.subtle === true,
  };
}

function matchIntents(matchScores: readonly [number, number, number], sourceSeq: number): ReactionIntent[] {
  const top = Math.max(...matchScores);
  const topSeats = ([0, 1, 2] as Seat[]).filter((seat) => matchScores[seat] === top);
  const intents: ReactionIntent[] = [];
  for (const seat of [0, 1, 2] as Seat[]) {
    const kind: AvatarReactionKind =
      topSeats.length > 1 ? "match_draw" : seat === topSeats[0] ? "match_win" : "match_lose";
    intents.push(intent(seat, kind, sourceSeq, `match:${sourceSeq}:${seat}:${kind}`));
  }
  return intents;
}

/**
 * Translate authoritative `GameEvent`s into presentation-layer reaction
 * intents for all three seats. Sequence gaps, first snapshots and new hands
 * seed the cursor without replaying history.
 */
export function resolveGameReactions(
  previous: ReactionCursor | null,
  input: ReactionResolverInput,
): ReactionResolution {
  const seeded = createReactionCursor(input.handNumber, input.events);
  if (!previous || previous.handNumber !== input.handNumber) {
    return { cursor: seeded, intents: [], reset: true };
  }
  const incoming = input.events
    .filter((event) => event.seq > previous.lastSeq)
    .slice()
    .sort((a, b) => a.seq - b.seq);
  if (incoming.length === 0) {
    return { cursor: previous, intents: [], reset: false };
  }
  if (incoming[0]!.seq !== previous.lastSeq + 1) {
    return { cursor: seeded, intents: [], reset: true };
  }

  const intents: ReactionIntent[] = [];
  let cursor: ReactionCursor = { handNumber: input.handNumber, lastSeq: previous.lastSeq };

  const skipAfterWin = (from: number, winnerSeat: Seat | undefined): number => {
    // Returns the last consumed index. WIN_DECLARED/PAYMENT/BOMB/ROUND_COMPLETED
    // (non-match) belong to the same win already emitted above.
    let j = from + 1;
    while (j < incoming.length) {
      const next = incoming[j]!;
      if (next.type === "WIN_DECLARED" && next.seat === winnerSeat) {
        j += 1;
        continue;
      }
      if (next.type === "BOMB_DECLARED" || next.type === "PAYMENT_SETTLED" || next.type === "DEALER_ROTATED") {
        j += 1;
        continue;
      }
      if (next.type === "ROUND_COMPLETED") {
        if (next.data?.matchComplete === true) break;
        j += 1;
        continue;
      }
      break;
    }
    return j - 1;
  };

  for (let i = 0; i < incoming.length; i++) {
    const event = incoming[i]!;
    cursor = { handNumber: input.handNumber, lastSeq: Math.max(cursor.lastSeq, event.seq) };

    if (event.type === "CLAIM_RESOLVED") {
      const data = event.data ?? {};
      const result = data.result;
      const discarder = asSeat(data.discarder);
      const declarer = asSeat(data.declarer);
      const claimer = event.seat;
      if ((result === "PONG" || result === "CHOW" || result === "KONG") && claimer !== undefined) {
        const kind: AvatarReactionKind =
          result === "KONG" ? "claim_kong" : result === "PONG" ? "claim_pong" : "claim_chow";
        intents.push(intent(claimer, kind, event.seq, `claim:${event.seq}:${claimer}`));
        if (discarder !== undefined && discarder !== claimer) {
          intents.push(intent(discarder, "claim_victim", event.seq, `claim-victim:${event.seq}:${discarder}`));
        }
        for (const third of otherSeats(claimer, discarder)) {
          intents.push(intent(third, "claim_observer", event.seq, `claim-observer:${event.seq}:${third}`));
        }
        const next = incoming[i + 1];
        const expected = result === "PONG" ? "PONG_DECLARED" : result === "CHOW" ? "CHOW_DECLARED" : "KONG_DECLARED";
        if (next && next.type === expected && next.seat === claimer) i += 1;
        continue;
      }
      if (result === "WIN" && claimer !== undefined) {
        const robbery = data.robbery === true;
        if (robbery && declarer !== undefined) {
          intents.push(intent(claimer, "robbery_win", event.seq, `robbery-win:${event.seq}:${claimer}`));
          intents.push(intent(declarer, "robbery_victim", event.seq, `robbery-victim:${event.seq}:${declarer}`));
          for (const third of otherSeats(claimer, declarer)) {
            intents.push(intent(third, "robbery_observer", event.seq, `robbery-observer:${event.seq}:${third}`));
          }
        } else {
          const next = incoming[i + 1];
          const dangerous =
            next?.type === "WIN_DECLARED" && next.seat === claimer ? next.data?.dangerousDiscard === true : false;
          intents.push(intent(claimer, "win_hand", event.seq, `win:${event.seq}:${claimer}`));
          if (discarder !== undefined && discarder !== claimer) {
            intents.push(
              intent(
                discarder,
                dangerous ? "dangerous_mistake" : "claim_victim",
                event.seq,
                `win-loser:${event.seq}:${discarder}`,
              ),
            );
          }
          for (const third of otherSeats(claimer, discarder)) {
            intents.push(intent(third, "win_observer", event.seq, `win-observer:${event.seq}:${third}`));
          }
        }
        i = skipAfterWin(i, claimer);
        continue;
      }
      continue;
    }

    if (event.type === "KONG_DECLARED") {
      const seat = event.seat;
      if (seat !== undefined) {
        intents.push(intent(seat, "kong_declared", event.seq, `kong:${event.seq}:${seat}`));
        for (const other of otherSeats(seat)) {
          intents.push(intent(other, "kong_observer", event.seq, `kong-observer:${event.seq}:${other}`));
        }
      }
      continue;
    }

    if (event.type === "TILE_DRAWN") {
      if (event.seat === input.viewerSeat && event.tile && isUsefulDraw(event.tile, input.viewerHand, input.selfActions)) {
        intents.push(intent(input.viewerSeat, "draw_useful", event.seq, `useful:${event.seq}:${input.viewerSeat}`));
      }
      continue;
    }

    if (event.type === "WIN_DECLARED") {
      const winner = event.seat;
      if (winner === undefined) continue;
      const source = event.data?.source;
      const loserSeat = asSeat(event.data?.loserSeat);
      const dangerous = event.data?.dangerousDiscard === true;
      intents.push(intent(winner, "win_hand", event.seq, `win:${event.seq}:${winner}`));
      if (source === "DISCARD" && loserSeat !== undefined && loserSeat !== winner) {
        intents.push(
          intent(
            loserSeat,
            dangerous ? "dangerous_mistake" : "lose_hand",
            event.seq,
            `win-loser:${event.seq}:${loserSeat}`,
          ),
        );
        for (const third of otherSeats(winner, loserSeat)) {
          intents.push(intent(third, "win_observer", event.seq, `win-observer:${event.seq}:${third}`));
        }
      } else {
        for (const other of otherSeats(winner)) {
          intents.push(intent(other, "lose_hand", event.seq, `win-loser:${event.seq}:${other}`));
        }
      }
      continue;
    }

    if (event.type === "ROUND_COMPLETED") {
      const matchComplete = event.data?.matchComplete === true;
      if (matchComplete) {
        intents.push(...matchIntents(input.matchScores, event.seq));
      } else if (event.data?.outcome === "DRAW") {
        for (const seat of [0, 1, 2] as Seat[]) {
          intents.push(intent(seat, "draw_hand", event.seq, `draw-hand:${event.seq}:${seat}`));
        }
      }
      continue;
    }
  }

  cursor = {
    handNumber: input.handNumber,
    lastSeq: Math.max(cursor.lastSeq, incoming[incoming.length - 1]!.seq),
  };
  return { cursor, intents, reset: false };
}

export const MANUAL_EMOTE_KIND: Readonly<Record<ReactionId, AvatarReactionKind>> = {
  huat: "emote_huat",
  nice: "emote_nice",
  oops: "emote_oops",
  sakit: "emote_sakit",
  gg: "emote_gg",
  breathe: "emote_breathe",
};

export function manualEmoteIntent(reaction: ReactionMessage): ReactionIntent {
  const kind = MANUAL_EMOTE_KIND[reaction.id] ?? "emote_breathe";
  return intent(
    reaction.seat,
    kind,
    -1,
    `reaction:${reaction.playerId}:${reaction.ts}:${reaction.id}`,
  );
}

export interface AvatarPerformanceCue {
  instanceId: string;
  seat: Seat;
  kind: AvatarReactionKind;
  priority: number;
  expression: AvatarExpressionId;
  gesture: AvatarGestureId;
  clip: AvatarClipId;
  durationMs: number;
  voiceCue?: AvatarVoiceCueId;
  variantIndex: number;
  energy: number;
  sourceSeq: number;
  sourceKey: string;
  subtle: boolean;
  personality: AvatarPersonality;
  startedAt: number;
}

export interface ReactionControllerOptions {
  personalities?: Partial<Record<Seat, AvatarPersonality>>;
  frequency?: ReactionFrequency;
  rng?: () => number;
  maxQueue?: number;
}

export interface ControllerSettings {
  frequency: ReactionFrequency;
  ambientSounds: boolean;
}

export interface ControllerResult {
  active: Map<Seat, AvatarPerformanceCue>;
  started: AvatarPerformanceCue[];
  ended: Seat[];
  nextChangeAt: number | null;
  reset: boolean;
}

const FREQUENCY_CONFIG: Record<ReactionFrequency, { subtleChance: number; cooldownScale: number }> = {
  low: { subtleChance: 0.2, cooldownScale: 1.7 },
  normal: { subtleChance: 0.65, cooldownScale: 1 },
  high: { subtleChance: 1, cooldownScale: 0.65 },
};

export function selectPerformanceVariant(
  kind: AvatarReactionKind,
  personality: AvatarPersonality,
  rng: () => number,
): { variant: PerformanceVariant; variantIndex: number } {
  const plan = REACTION_PLANS[kind];
  const profile = personalityProfile(personality);
  const preferredGesture = profile.gesturePreference[kind];
  const all = plan.variants;
  if (preferredGesture) {
    const preferred: Array<{ variant: PerformanceVariant; variantIndex: number }> = [];
    all.forEach((variant, variantIndex) => {
      if (variant.gesture === preferredGesture) preferred.push({ variant, variantIndex });
    });
    if (preferred.length > 0 && rng() < 0.72) {
      const index = Math.min(preferred.length - 1, Math.max(0, Math.floor(rng() * preferred.length)));
      return preferred[index]!;
    }
  }
  const index = Math.min(all.length - 1, Math.max(0, Math.floor(rng() * all.length)));
  return { variant: all[index]!, variantIndex: index };
}

/**
 * Per-client reaction queue/controller. It is deterministic with an injected
 * RNG, has no React/Three dependency, and never affects game actions.
 */
export class AvatarReactionController {
  private readonly rng: () => number;
  private readonly maxQueue: number;
  private personalities: Record<Seat, AvatarPersonality>;
  private settings: ControllerSettings;
  private cursor: ReactionCursor | null = null;
  private active = new Map<Seat, AvatarPerformanceCue>();
  private queue: AvatarPerformanceCue[] = [];
  private cooldownUntil = new Map<string, number>();
  private seenManual = new Set<string>();
  private seenManualKeys: string[] = [];
  private manualInitialized = false;
  private instanceCounter = 0;

  constructor(options: ReactionControllerOptions = {}) {
    this.rng = options.rng ?? Math.random;
    this.maxQueue = options.maxQueue ?? 8;
    this.personalities = {
      0: options.personalities?.[0] ?? "playful",
      1: options.personalities?.[1] ?? "tsundere",
      2: options.personalities?.[2] ?? "elegant",
    };
    this.settings = {
      frequency: options.frequency ?? "normal",
      ambientSounds: true,
    };
  }

  setSettings(settings: Partial<ControllerSettings>): void {
    this.settings = { ...this.settings, ...settings };
  }

  setPersonalities(personalities: Partial<Record<Seat, AvatarPersonality>>): void {
    this.personalities = {
      0: personalities[0] ?? this.personalities[0],
      1: personalities[1] ?? this.personalities[1],
      2: personalities[2] ?? this.personalities[2],
    };
  }

  getCursor(): ReactionCursor | null {
    return this.cursor;
  }

  getActive(): Map<Seat, AvatarPerformanceCue> {
    return new Map(this.active);
  }

  /** Bounded-state diagnostics used by tests/soak monitoring. */
  getDiagnostics(): {
    active: number;
    queued: number;
    cooldowns: number;
    seenManual: number;
    hasCursor: boolean;
  } {
    return {
      active: this.active.size,
      queued: this.queue.length,
      cooldowns: this.cooldownUntil.size,
      seenManual: this.seenManual.size,
      hasCursor: this.cursor !== null,
    };
  }

  reset(cursor: ReactionCursor | null = null, seedManualFrom?: readonly ReactionMessage[]): void {
    this.active.clear();
    this.queue = [];
    this.cooldownUntil.clear();
    this.cursor = cursor;
    this.seenManual.clear();
    this.seenManualKeys = [];
    this.manualInitialized = false;
    if (seedManualFrom) this.seedManualReactions(seedManualFrom);
  }

  /** Mark all currently visible reactions as historical so they are not replayed after mount/reconnect. */
  seedManualReactions(reactions: readonly ReactionMessage[]): void {
    for (const reaction of reactions) this.markManualSeen(manualEmoteIntent(reaction).sourceKey);
    this.manualInitialized = true;
  }

  private markManualSeen(key: string): boolean {
    if (this.seenManual.has(key)) return false;
    this.seenManual.add(key);
    this.seenManualKeys.push(key);
    if (this.seenManualKeys.length > 128) {
      const drop = this.seenManualKeys.shift();
      if (drop) this.seenManual.delete(drop);
    }
    return true;
  }

  private buildCue(intent: ReactionIntent, now: number): AvatarPerformanceCue {
    const personality = this.personalities[intent.seat] ?? "playful";
    const profile = personalityProfile(personality);
    const { variant, variantIndex } = selectPerformanceVariant(intent.kind, personality, this.rng);
    this.instanceCounter += 1;
    return {
      instanceId: `reaction-${this.instanceCounter}`,
      seat: intent.seat,
      kind: intent.kind,
      priority: intent.priority,
      expression: variant.expression,
      gesture: variant.gesture,
      clip: variant.clip,
      durationMs: variant.durationMs,
      voiceCue: variant.voiceCue,
      variantIndex,
      energy: profile.energy,
      sourceSeq: intent.sourceSeq,
      sourceKey: intent.sourceKey,
      subtle: intent.subtle,
      personality,
      startedAt: now,
    };
  }

  private start(cue: AvatarPerformanceCue, now: number): void {
    const plan = REACTION_PLANS[cue.kind];
    const frequency = this.settings.frequency;
    const scale = FREQUENCY_CONFIG[frequency]?.cooldownScale ?? 1;
    this.active.set(cue.seat, cue);
    this.cooldownUntil.set(`${cue.seat}:${cue.kind}`, now + Math.round(plan.cooldownMs * scale));
    this.cooldownUntil.set(`${cue.seat}:*`, now + Math.round(900 * scale));
  }

  private expire(now: number): Seat[] {
    const ended: Seat[] = [];
    for (const [seat, cue] of this.active) {
      if (now >= cue.startedAt + cue.durationMs) {
        this.active.delete(seat);
        ended.push(seat);
      }
    }
    return ended;
  }

  private addIntent(intent: ReactionIntent, now: number, started: AvatarPerformanceCue[]): void {
    const frequency = this.settings.frequency;
    const freqConfig = FREQUENCY_CONFIG[frequency] ?? FREQUENCY_CONFIG.normal;
    if (intent.subtle && this.rng() > freqConfig.subtleChance) return;

    const plan = REACTION_PLANS[intent.kind];
    const scale = freqConfig.cooldownScale;
    const cooldownKey = `${intent.seat}:${intent.kind}`;
    const until = this.cooldownUntil.get(cooldownKey) ?? -Infinity;
    // Higher priority emotional moments may override a low-priority cooldown.
    if (now < until && plan.priority < 80) return;
    const seatUntil = this.cooldownUntil.get(`${intent.seat}:*`) ?? -Infinity;
    // Low-priority observer/useful-draw cues respect a short per-seat gap;
    // core claims, Kongs and results are never suppressed by it.
    if (now < seatUntil && plan.priority < 50) return;

    const active = this.active.get(intent.seat);
    if (active && now < active.startedAt + active.durationMs) {
      if (plan.priority > active.priority) {
        const cue = this.buildCue(intent, now);
        this.start(cue, now);
        started.push(cue);
        return;
      }
      if (intent.kind === "ambient_idle") return;
      if (this.queue.length < this.maxQueue) {
        const queued = this.buildCue(intent, now);
        // Queueing does not start the cooldown yet.
        this.queue.push(queued);
        this.queue.sort((a, b) => b.priority - a.priority || a.sourceSeq - b.sourceSeq);
      }
      return;
    }
    const cue = this.buildCue(intent, now);
    this.start(cue, now);
    started.push(cue);
  }

  private runQueue(now: number, started: AvatarPerformanceCue[]): void {
    let progress = true;
    while (progress && this.queue.length > 0) {
      progress = false;
      for (let index = 0; index < this.queue.length; index++) {
        const candidate = this.queue[index]!;
        const active = this.active.get(candidate.seat);
        if (active && now < active.startedAt + active.durationMs) continue;
        this.queue.splice(index, 1);
        const fresh =
          candidate.startedAt === now ? candidate : { ...candidate, startedAt: now };
        this.start(fresh, now);
        started.push(fresh);
        progress = true;
        break;
      }
    }
  }

  private nextChangeAt(now: number): number | null {
    let next: number | null = null;
    for (const cue of this.active.values()) {
      const endsAt = cue.startedAt + cue.durationMs;
      if (endsAt > now && (next === null || endsAt < next)) next = endsAt;
    }
    if (this.queue.length > 0 && next === null) next = now + 16;
    return next;
  }

  ingest(input: ReactionResolverInput, now: number): ControllerResult {
    const resolution = resolveGameReactions(this.cursor, input);
    this.cursor = resolution.cursor;
    if (resolution.reset) {
      this.active.clear();
      this.queue = [];
      this.cooldownUntil.clear();
      return { active: new Map(), started: [], ended: [], nextChangeAt: null, reset: true };
    }
    const started: AvatarPerformanceCue[] = [];
    const ended = this.expire(now);
    for (const intent of resolution.intents) this.addIntent(intent, now, started);
    this.runQueue(now, started);
    return {
      active: new Map(this.active),
      started,
      ended,
      nextChangeAt: this.nextChangeAt(now),
      reset: false,
    };
  }

  ingestManualReactions(reactions: readonly ReactionMessage[], now: number): ControllerResult {
    if (!this.manualInitialized) {
      this.seedManualReactions(reactions);
      return { active: new Map(this.active), started: [], ended: [], nextChangeAt: this.nextChangeAt(now), reset: false };
    }
    const started: AvatarPerformanceCue[] = [];
    const ended = this.expire(now);
    for (const reaction of reactions) {
      const intent = manualEmoteIntent(reaction);
      if (!this.markManualSeen(intent.sourceKey)) continue;
      this.addIntent(intent, now, started);
    }
    this.runQueue(now, started);
    return {
      active: new Map(this.active),
      started,
      ended,
      nextChangeAt: this.nextChangeAt(now),
      reset: false,
    };
  }

  tick(now: number): ControllerResult {
    const ended = this.expire(now);
    const started: AvatarPerformanceCue[] = [];
    this.runQueue(now, started);
    return {
      active: new Map(this.active),
      started,
      ended,
      nextChangeAt: this.nextChangeAt(now),
      reset: false,
    };
  }

  enqueueAmbient(seat: Seat, now: number): ControllerResult {
    const ended = this.expire(now);
    const started: AvatarPerformanceCue[] = [];
    if (this.settings.ambientSounds && !this.active.has(seat)) {
      const intent: ReactionIntent = {
        seat,
        kind: "ambient_idle",
        priority: REACTION_PLANS.ambient_idle.priority,
        sourceSeq: -1,
        sourceKey: `ambient:${seat}:${now}`,
        subtle: false,
      };
      this.addIntent(intent, now, started);
    }
    this.runQueue(now, started);
    return {
      active: new Map(this.active),
      started,
      ended,
      nextChangeAt: this.nextChangeAt(now),
      reset: false,
    };
  }
}

/** Resolve per-seat personalities from the lobby/profile, with varied defaults. */
export function resolveSeatPersonalities(input: {
  lobby: LobbyView | null;
  viewer: Seat;
  viewerPersonality?: AvatarPersonality | null;
  solo?: boolean;
}): Record<Seat, AvatarPersonality> {
  const defaults: Record<Seat, AvatarPersonality> = { 0: "playful", 1: "tsundere", 2: "elegant" };
  const out: Record<Seat, AvatarPersonality> = { ...defaults };
  for (const seat of [0, 1, 2] as Seat[]) {
    const configured = input.lobby?.seats?.[seat]?.avatar?.personality;
    if (configured) out[seat] = configured;
    else if (seat === input.viewer && input.viewerPersonality) out[seat] = input.viewerPersonality;
    else if (input.solo) out[seat] = defaults[seat];
  }
  return out;
}

/** Hide expressive animation layers when the player disables animations or requests reduced motion. */
export function performanceForDisplay(
  cue: AvatarPerformanceCue | null | undefined,
  options: { avatarAnimations: boolean; reducedMotion: boolean },
): AvatarPerformanceCue | undefined {
  if (!cue) return undefined;
  if (!options.avatarAnimations || options.reducedMotion) return undefined;
  return cue;
}

/** Deterministic small PRNG for tests and per-table variation seeds. */
export function makeReactionRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** Return all gestures referenced by the reaction manifest (used by tests). */
export function manifestGestureIds(): AvatarGestureId[] {
  const set = new Set<AvatarGestureId>();
  for (const plan of Object.values(REACTION_PLANS)) {
    for (const variant of plan.variants) set.add(variant.gesture);
  }
  return [...set];
}

export function manifestClipIds(): AvatarClipId[] {
  const set = new Set<AvatarClipId>();
  for (const plan of Object.values(REACTION_PLANS)) {
    for (const variant of plan.variants) set.add(variant.clip);
  }
  return [...set];
}

export function isKnownGesture(id: string): id is AvatarGestureId {
  return id in AVATAR_GESTURES;
}
