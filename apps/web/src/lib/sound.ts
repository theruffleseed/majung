"use client";

import { useGameStore } from "./store";

export type SoundKind =
  | "select"
  | "discard"
  | "draw"
  | "claim"
  | "turn"
  | "win"
  | "lose"
  | "chat"
  | "reaction";

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

function tone(
  context: AudioContext,
  frequency: number,
  start: number,
  duration: number,
  gain: number,
  type: OscillatorType = "sine",
): void {
  const osc = context.createOscillator();
  const env = context.createGain();
  const t0 = context.currentTime + start;
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, t0);
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(env);
  env.connect(context.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);
}

/** Plays a short synthesised cue. Silent when sound is off or audio is unavailable. */
export function playSound(kind: SoundKind): void {
  if (!useGameStore.getState().settings.sound) return;
  const context = audio();
  if (!context) return;
  try {
    switch (kind) {
      case "select":
        tone(context, 660, 0, 0.06, 0.05, "triangle");
        break;
      case "discard":
        tone(context, 300, 0, 0.09, 0.08, "triangle");
        tone(context, 180, 0.02, 0.1, 0.06, "sine");
        break;
      case "draw":
        tone(context, 520, 0, 0.07, 0.05, "sine");
        break;
      case "claim":
        tone(context, 440, 0, 0.08, 0.07, "triangle");
        tone(context, 660, 0.07, 0.1, 0.07, "triangle");
        break;
      case "turn":
        tone(context, 740, 0, 0.12, 0.06, "sine");
        tone(context, 740, 0.16, 0.12, 0.04, "sine");
        break;
      case "win":
        tone(context, 523, 0, 0.14, 0.08, "sine");
        tone(context, 659, 0.12, 0.14, 0.08, "sine");
        tone(context, 784, 0.24, 0.26, 0.09, "sine");
        break;
      case "lose":
        tone(context, 392, 0, 0.16, 0.07, "sine");
        tone(context, 311, 0.14, 0.24, 0.07, "sine");
        break;
      case "chat":
        tone(context, 880, 0, 0.05, 0.035, "sine");
        break;
      case "reaction":
        tone(context, 587, 0, 0.06, 0.04, "triangle");
        tone(context, 880, 0.05, 0.08, 0.04, "triangle");
        break;
    }
  } catch {
    // Audio is a nicety; never interrupt play.
  }
}
