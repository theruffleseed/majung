import type { AvatarClipId } from "@maju-ng/avatar-system";

/**
 * Facial expressions as ARKit blendshape weights.
 *
 * The shipped Rocketbox rigs expose 67 ARKit face shapes (`AK_01_*`…`AK_52_*`)
 * plus 15 visemes. These tables only use shapes present on both presets and
 * their outfit bases; missing shapes are ignored by `FaceExpression.set`.
 */
export type AvatarExpressionId =
  | "neutral"
  | "happy"
  | "shocked"
  | "angry"
  | "embarrassed"
  | "smug"
  | "laughing"
  | "sad"
  | "pouting";

const both = (n: number, shape: string, weight: number): Record<string, number> => ({
  [`AK_${n < 10 ? "0" : ""}${n}_${shape}Left`]: weight,
  [`AK_${n < 9 ? "0" : ""}${n + 1}_${shape}Right`]: weight,
});

export const AVATAR_EXPRESSIONS: Readonly<Record<AvatarExpressionId, Readonly<Record<string, number>>>> = {
  neutral: {},
  happy: {
    ...both(44, "MouthSmile", 0.95),
    ...both(28, "MouthDimple", 0.55),
    ...both(48, "MouthUpperUp", 0.28),
    ...both(34, "MouthLowerDown", 0.22),
    AK_25_JawOpen: 0.08,
    ...both(19, "EyeSquint", 0.85),
    ...both(7, "CheekSquint", 0.8),
    AK_03_BrowInnerUp: 0.12,
    ...both(4, "BrowOuterUp", 0.3),
  },
  shocked: {
    AK_03_BrowInnerUp: 1,
    ...both(4, "BrowOuterUp", 1),
    ...both(21, "EyeWide", 1),
    AK_25_JawOpen: 0.52,
    AK_32_MouthFunnel: 0.2,
  },
  angry: {
    ...both(1, "BrowDown", 1),
    ...both(21, "EyeWide", 0.3),
    ...both(50, "NoseSneer", 0.55),
    ...both(36, "MouthPress", 0.95),
    ...both(30, "MouthFrown", 1),
    AK_42_MouthShrugLower: 0.5,
  },
  embarrassed: {
    AK_03_BrowInnerUp: 0.55,
    ...both(1, "BrowDown", 0.22),
    ...both(17, "EyeLookDown", 0.45),
    ...both(13, "EyeLookIn", 0.25),
    ...both(36, "MouthPress", 0.75),
    ...both(30, "MouthFrown", 0.35),
    ...both(44, "MouthSmile", 0.22),
    AK_06_CheekPuff: 0.25,
    ...both(19, "EyeSquint", 0.35),
  },
  smug: {
    AK_04_BrowOuterUpLeft: 0.85,
    AK_03_BrowInnerUp: 0.3,
    AK_02_BrowDownRight: 0.25,
    AK_44_MouthSmileLeft: 0.9,
    AK_28_MouthDimpleLeft: 0.5,
    AK_45_MouthSmileRight: 0.4,
    AK_19_EyeSquintLeft: 0.55,
    AK_32_MouthFunnel: 0.15,
  },
  laughing: {
    ...both(44, "MouthSmile", 1),
    ...both(28, "MouthDimple", 0.75),
    ...both(48, "MouthUpperUp", 0.5),
    ...both(34, "MouthLowerDown", 0.4),
    AK_25_JawOpen: 0.46,
    ...both(19, "EyeSquint", 1),
    ...both(7, "CheekSquint", 1),
    AK_03_BrowInnerUp: 0.2,
    ...both(4, "BrowOuterUp", 0.45),
  },
  sad: {
    AK_03_BrowInnerUp: 1,
    ...both(1, "BrowDown", 0.3),
    ...both(30, "MouthFrown", 0.9),
    AK_42_MouthShrugLower: 0.5,
    ...both(19, "EyeSquint", 0.5),
    ...both(17, "EyeLookDown", 0.3),
  },
  pouting: {
    ...both(38, "MouthPucker", 0.85),
    AK_32_MouthFunnel: 0.35,
    AK_06_CheekPuff: 0.5,
    AK_03_BrowInnerUp: 0.55,
    ...both(1, "BrowDown", 0.25),
    ...both(17, "EyeLookDown", 0.25),
    ...both(30, "MouthFrown", 0.3),
    ...both(19, "EyeSquint", 0.3),
  },
};

/**
 * Required body-language / dance library. The shared Rocketbox clip packs do
 * not contain dedicated clips for these named gestures, so each entry picks an
 * existing base clip and layers a procedural bone-offset performance on top.
 */
export type AvatarGestureId =
  | "none"
  | "facepalm"
  | "shrug"
  | "point"
  | "clap"
  | "hands_on_head"
  | "look_away"
  | "laughing"
  | "fist_pump"
  | "stomp"
  | "taunt"
  | "happy_dance"
  | "victory_dance"
  | "embarrassed_shuffle"
  | "sleepy_idle";

export interface AvatarGestureSpec {
  id: AvatarGestureId;
  label: string;
  /** Existing Rocketbox clip used as the full-body base layer. */
  baseClip: AvatarClipId;
  /** Motion energy multiplier used by the blend layer. */
  energy: number;
}

export const AVATAR_GESTURES: Readonly<Record<AvatarGestureId, AvatarGestureSpec>> = {
  none: { id: "none", label: "None", baseClip: "idle", energy: 0 },
  facepalm: { id: "facepalm", label: "Facepalm", baseClip: "lose", energy: 0.8 },
  shrug: { id: "shrug", label: "Shrug", baseClip: "draw", energy: 0.7 },
  point: { id: "point", label: "Pointing", baseClip: "discard", energy: 0.85 },
  clap: { id: "clap", label: "Clapping", baseClip: "discard", energy: 0.9 },
  hands_on_head: { id: "hands_on_head", label: "Hands on head", baseClip: "lose", energy: 0.95 },
  look_away: { id: "look_away", label: "Looking away", baseClip: "draw", energy: 0.6 },
  laughing: { id: "laughing", label: "Laughing", baseClip: "discard", energy: 1.05 },
  fist_pump: { id: "fist_pump", label: "Fist pump", baseClip: "win", energy: 1.1 },
  stomp: { id: "stomp", label: "Frustrated stomp", baseClip: "thinking", energy: 1.0 },
  taunt: { id: "taunt", label: "Playful taunt", baseClip: "discard", energy: 0.9 },
  happy_dance: { id: "happy_dance", label: "Happy dance", baseClip: "discard", energy: 1.1 },
  victory_dance: { id: "victory_dance", label: "Victory dance", baseClip: "win", energy: 1.2 },
  embarrassed_shuffle: { id: "embarrassed_shuffle", label: "Embarrassed shuffle", baseClip: "draw", energy: 0.7 },
  sleepy_idle: { id: "sleepy_idle", label: "Sleepy idle", baseClip: "thinking", energy: 0.45 },
};

export type GestureBoneRotations = Record<string, [number, number, number]>;

export interface AvatarGestureSample {
  bones: GestureBoneRotations;
}

/** Fixed bone table used by the allocation-free runtime sampler. */
export const GESTURE_BONE_NAMES = [
  "Bip01 L UpperArm",
  "Bip01 R UpperArm",
  "Bip01 L Forearm",
  "Bip01 R Forearm",
  "Bip01 L Hand",
  "Bip01 R Hand",
  "Bip01 Head",
  "Bip01 Neck",
  "Bip01 Spine",
  "Bip01 Spine1",
  "Bip01 Spine2",
  "Bip01 L Thigh",
  "Bip01 R Thigh",
  "Bip01 L Calf",
  "Bip01 R Calf",
  "Bip01 Pelvis",
] as const;

export function createGestureSampleBuffer(): AvatarGestureSample {
  const bones: GestureBoneRotations = {};
  for (const name of GESTURE_BONE_NAMES) bones[name] = [0, 0, 0];
  return { bones };
}

const ARM_L_UP = "Bip01 L UpperArm";
const ARM_R_UP = "Bip01 R UpperArm";
const ARM_L_FORE = "Bip01 L Forearm";
const ARM_R_FORE = "Bip01 R Forearm";
const HAND_L = "Bip01 L Hand";
const HAND_R = "Bip01 R Hand";
const HEAD = "Bip01 Head";
const NECK = "Bip01 Neck";
const SPINE = "Bip01 Spine";
const SPINE1 = "Bip01 Spine1";
const SPINE2 = "Bip01 Spine2";
const THIGH_L = "Bip01 L Thigh";
const THIGH_R = "Bip01 R Thigh";
const CALF_L = "Bip01 L Calf";
const CALF_R = "Bip01 R Calf";
const PELVIS = "Bip01 Pelvis";

function envelope(progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  const attack = Math.min(1, p / 0.12);
  const release = Math.min(1, (1 - p) / 0.18);
  const t = Math.min(attack, release);
  return t * t * (3 - 2 * t);
}

function add(bones: GestureBoneRotations, name: string, x: number, y: number, z: number): void {
  const current = bones[name];
  if (current) {
    current[0] += x;
    current[1] += y;
    current[2] += z;
  } else {
    bones[name] = [x, y, z];
  }
}

/**
 * Pure procedural pose sampler. `progress` is 0..1 over the reaction duration
 * and `timeSec` drives oscillations. Values are additive Euler deltas layered
 * over the base clip's bone animation.
 */
export function sampleAvatarGestureInto(
  out: AvatarGestureSample,
  id: AvatarGestureId,
  progress: number,
  timeSec: number,
  seed = 0,
): AvatarGestureSample {
  const bones = out.bones;
  for (const name of GESTURE_BONE_NAMES) {
    const values = bones[name]!;
    values[0] = 0;
    values[1] = 0;
    values[2] = 0;
  }
  if (id === "none") return out;
  const env = envelope(progress);
  const energy = AVATAR_GESTURES[id]?.energy ?? 1;
  const phase = seed * 1.7;
  const beat = Math.sin(timeSec * 7.5 + phase);
  const beatSlow = Math.sin(timeSec * 3.8 + phase);
  const beatFast = Math.sin(timeSec * 11 + phase);

  switch (id) {
    case "facepalm": {
      add(bones, SPINE1, 0.22, 0, 0);
      add(bones, HEAD, 0.28, 0, -0.08);
      add(bones, ARM_R_UP, -1.15, 0.25, 0.55);
      add(bones, ARM_R_FORE, -1.35, 0, 0.25);
      add(bones, HAND_R, 0, 0, -0.25);
      break;
    }
    case "shrug": {
      const breathe = Math.sin(timeSec * 2.8 + phase) * 0.35;
      add(bones, ARM_L_UP, 0, 0, 0.55 + breathe * 0.15);
      add(bones, ARM_R_UP, 0, 0, -0.55 - breathe * 0.15);
      add(bones, ARM_L_FORE, 0, 0, 0.55);
      add(bones, ARM_R_FORE, 0, 0, -0.55);
      add(bones, HEAD, 0, 0.05, 0.18);
      add(bones, SPINE2, 0, 0, 0.04);
      break;
    }
    case "point": {
      add(bones, SPINE, 0, -0.08, 0);
      add(bones, SPINE2, 0.04, -0.12, 0);
      add(bones, ARM_R_UP, 0.25, -0.95, -0.35 + beat * 0.04);
      add(bones, ARM_R_FORE, 0, -0.2, 0.1);
      add(bones, HEAD, 0, -0.1, 0.06);
      break;
    }
    case "clap": {
      const clap = beatFast * 0.5;
      add(bones, ARM_L_UP, 0.25, -0.15, 0.78 - clap * 0.25);
      add(bones, ARM_R_UP, 0.25, 0.15, -0.78 + clap * 0.25);
      add(bones, ARM_L_FORE, 0.15, 0, 0.72);
      add(bones, ARM_R_FORE, 0.15, 0, -0.72);
      add(bones, HEAD, 0, 0, -0.05 + beat * 0.04);
      add(bones, SPINE1, 0.04, 0, 0);
      break;
    }
    case "hands_on_head": {
      add(bones, SPINE1, 0.1 + beatSlow * 0.03, 0, 0);
      add(bones, HEAD, -0.12 + beat * 0.04, 0, 0);
      add(bones, ARM_L_UP, -1.15, -0.15, 0.68);
      add(bones, ARM_R_UP, -1.15, 0.15, -0.68);
      add(bones, ARM_L_FORE, -1.35, 0, 0.2);
      add(bones, ARM_R_FORE, -1.35, 0, -0.2);
      break;
    }
    case "look_away": {
      add(bones, HEAD, 0.06, 0.45, 0.12);
      add(bones, NECK, 0, 0.22, 0.04);
      add(bones, SPINE2, 0, 0.12, 0.04);
      add(bones, ARM_L_UP, 0, 0, 0.12);
      add(bones, ARM_R_UP, 0, 0, -0.12);
      break;
    }
    case "laughing": {
      const bounce = Math.abs(beat);
      add(bones, SPINE1, -0.08 - bounce * 0.05, 0, 0);
      add(bones, HEAD, -0.12 + bounce * 0.06, 0, beat * 0.05);
      add(bones, ARM_L_UP, 0, 0, 0.22 + bounce * 0.08);
      add(bones, ARM_R_UP, 0, 0, -0.22 - bounce * 0.08);
      add(bones, ARM_L_FORE, 0.2, 0, 0.35);
      add(bones, ARM_R_FORE, 0.2, 0, -0.35);
      break;
    }
    case "fist_pump": {
      const pump = Math.max(0, beat);
      add(bones, SPINE, -0.04, 0, beatSlow * 0.06);
      add(bones, SPINE2, -0.05, 0, 0.04);
      add(bones, ARM_R_UP, -0.45 - pump * 0.55, 0.15, -0.6);
      add(bones, ARM_R_FORE, -0.85 - pump * 0.35, 0, -0.2);
      add(bones, ARM_L_UP, 0, 0, 0.15);
      add(bones, ARM_L_FORE, 0.25, 0, 0.35);
      add(bones, HEAD, -0.06, 0, -0.08);
      break;
    }
    case "stomp": {
      const step = Math.sin(timeSec * 9 + phase);
      add(bones, PELVIS, 0.04, 0, step * 0.12);
      add(bones, SPINE1, 0.12, 0, -step * 0.08);
      add(bones, THIGH_R, -0.55 - Math.max(0, step) * 0.4, 0, 0);
      add(bones, CALF_R, 0.55 + Math.max(0, step) * 0.35, 0, 0);
      add(bones, THIGH_L, 0.06, 0, 0);
      add(bones, ARM_L_UP, 0, 0, 0.3);
      add(bones, ARM_R_UP, 0, 0, -0.3);
      add(bones, ARM_L_FORE, 0.65, 0, 0.25);
      add(bones, ARM_R_FORE, 0.65, 0, -0.25);
      add(bones, HEAD, 0.08, 0, 0);
      break;
    }
    case "taunt": {
      add(bones, PELVIS, 0, 0, beatSlow * 0.08);
      add(bones, SPINE1, 0.02, 0, -beatSlow * 0.08);
      add(bones, HEAD, -0.05, 0.1, 0.2 + beatSlow * 0.05);
      add(bones, ARM_R_UP, -0.4, -0.25, -0.35 + beat * 0.12);
      add(bones, ARM_R_FORE, -0.65, 0, -0.4 + beat * 0.18);
      add(bones, HAND_R, 0, beat * 0.15, 0);
      add(bones, ARM_L_UP, 0, 0, 0.18);
      add(bones, ARM_L_FORE, 0.3, 0, 0.25);
      break;
    }
    case "happy_dance": {
      const sway = Math.sin(timeSec * 5.2 + phase);
      add(bones, PELVIS, 0, 0, sway * 0.18);
      add(bones, SPINE1, 0, 0, -sway * 0.16);
      add(bones, SPINE2, 0.05, sway * 0.12, 0);
      add(bones, HEAD, -0.06, sway * 0.15, -sway * 0.08);
      add(bones, ARM_L_UP, -0.25 + beat * 0.15, 0, 0.65 + sway * 0.2);
      add(bones, ARM_R_UP, -0.25 - beat * 0.15, 0, -0.65 + sway * 0.2);
      add(bones, ARM_L_FORE, -0.35, 0, 0.55);
      add(bones, ARM_R_FORE, -0.35, 0, -0.55);
      add(bones, THIGH_L, beat * 0.12, 0, 0);
      add(bones, THIGH_R, -beat * 0.12, 0, 0);
      break;
    }
    case "victory_dance": {
      const bounce = Math.abs(beat);
      const swing = Math.sin(timeSec * 4.2 + phase);
      add(bones, PELVIS, 0, 0, swing * 0.2);
      add(bones, SPINE1, -0.05 - bounce * 0.04, 0, -swing * 0.16);
      add(bones, HEAD, -0.08, 0, -swing * 0.08);
      add(bones, ARM_R_UP, -0.7 - bounce * 0.35, 0.1, -0.65);
      add(bones, ARM_R_FORE, -0.95 - bounce * 0.2, 0, -0.2);
      add(bones, ARM_L_UP, -0.25 + bounce * 0.25, 0, 0.72);
      add(bones, ARM_L_FORE, -0.5, 0, 0.55);
      add(bones, THIGH_L, bounce * 0.1, 0, 0);
      add(bones, THIGH_R, -bounce * 0.1, 0, 0);
      break;
    }
    case "embarrassed_shuffle": {
      const shuffle = Math.sin(timeSec * 8.5 + phase);
      add(bones, PELVIS, 0, shuffle * 0.05, shuffle * 0.08);
      add(bones, SPINE1, 0.12, 0, 0);
      add(bones, HEAD, 0.2, -shuffle * 0.08, 0.06);
      add(bones, ARM_L_UP, 0, 0, -0.22);
      add(bones, ARM_R_UP, 0, 0, 0.22);
      add(bones, ARM_L_FORE, 0.85, 0, 0.3);
      add(bones, ARM_R_FORE, 0.85, 0, -0.3);
      add(bones, THIGH_L, shuffle * 0.18, 0, 0.06);
      add(bones, THIGH_R, -shuffle * 0.18, 0, -0.06);
      add(bones, CALF_L, Math.max(0, shuffle) * 0.15, 0, 0);
      add(bones, CALF_R, Math.max(0, -shuffle) * 0.15, 0, 0);
      break;
    }
    case "sleepy_idle": {
      const nod = Math.sin(timeSec * 1.9 + phase);
      add(bones, SPINE1, 0.07, 0, 0.03);
      add(bones, HEAD, 0.16 + nod * 0.12, 0, 0.1);
      add(bones, ARM_L_UP, 0, 0, 0.08);
      add(bones, ARM_R_UP, 0, 0, -0.08);
      add(bones, ARM_L_FORE, 0.18, 0, 0.15);
      add(bones, ARM_R_FORE, 0.18, 0, -0.15);
      break;
    }
  }

  const scale = env * energy;
  for (const name of GESTURE_BONE_NAMES) {
    const value = bones[name]!;
    const x = value[0] * scale;
    const y = value[1] * scale;
    const z = value[2] * scale;
    if (Math.abs(x) > 1e-5 || Math.abs(y) > 1e-5 || Math.abs(z) > 1e-5) {
      value[0] = x;
      value[1] = y;
      value[2] = z;
    } else {
      value[0] = 0;
      value[1] = 0;
      value[2] = 0;
    }
  }
  return out;
}

/** Legacy allocating wrapper (tests/preview consumers); runtime uses `sampleAvatarGestureInto`. */
export function sampleAvatarGesture(
  id: AvatarGestureId,
  progress: number,
  timeSec: number,
  seed = 0,
): AvatarGestureSample {
  const sampled = sampleAvatarGestureInto(createGestureSampleBuffer(), id, progress, timeSec, seed);
  const bones: GestureBoneRotations = {};
  for (const name of GESTURE_BONE_NAMES) {
    const value = sampled.bones[name]!;
    if (Math.abs(value[0]) > 1e-5 || Math.abs(value[1]) > 1e-5 || Math.abs(value[2]) > 1e-5) {
      bones[name] = [value[0], value[1], value[2]];
    }
  }
  return { bones };
}
