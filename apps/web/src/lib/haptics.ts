"use client";

import { useGameStore } from "./store";

export type HapticKind = "select" | "discard" | "draw" | "claim" | "turn" | "win" | "lose";

const PATTERNS: Record<HapticKind, number | number[]> = {
  select: 8,
  discard: 18,
  draw: 10,
  claim: [12, 40, 18],
  turn: [10, 50, 10],
  win: [24, 60, 24, 60, 46],
  lose: 32,
};

export function hapticPattern(kind: HapticKind): number | number[] {
  return PATTERNS[kind];
}

/**
 * Best-effort device vibration. Never required for gameplay and never throws
 * when the API is missing, blocked or the user turned haptics off.
 */
export function playHaptic(kind: HapticKind): void {
  if (!useGameStore.getState().settings.haptics) return;
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(hapticPattern(kind));
  } catch {
    // Haptics are a nicety; never interrupt play.
  }
}
