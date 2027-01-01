/**
 * Procedural avatar presets shared by the server (validation) and the web client
 * (rendering). All avatars are stylised adults built from primitives; there are
 * no paid avatar APIs, no downloaded character assets and no external textures.
 */
import type { AvatarConfig, Seat } from "@maju-ng/shared-types";

export interface ColorOption {
  id: string;
  label: string;
  hex: string;
}

export interface BodyPreset {
  id: string;
  label: string;
  /** Metres. */
  height: number;
  build: "slim" | "medium" | "broad";
  shoulderWidth: number;
  hipWidth: number;
  torsoDepth: number;
  headScale: number;
  /**
   * NatuPy one-breast volume in mL for the optional 18+ soft-body layer.
   * Only used when the user has explicitly enabled adult content.
   */
  swayVolumeMl: number;
}

export const SKIN_TONES: ColorOption[] = [
  { id: "porcelain", label: "Porcelain", hex: "#f0cdb4" },
  { id: "light", label: "Light", hex: "#e2b18c" },
  { id: "tan", label: "Tan", hex: "#c68a5f" },
  { id: "brown", label: "Brown", hex: "#9a623f" },
  { id: "deep", label: "Deep", hex: "#6b4029" },
];

export const HAIR_COLORS: ColorOption[] = [
  { id: "jet", label: "Jet", hex: "#1b1613" },
  { id: "espresso", label: "Espresso", hex: "#3a2418" },
  { id: "chestnut", label: "Chestnut", hex: "#6b3f24" },
  { id: "auburn", label: "Auburn", hex: "#8a4a2f" },
  { id: "silver", label: "Silver", hex: "#b9b3ab" },
];

export const HAIR_STYLES: Array<{ id: string; label: string }> = [
  { id: "short", label: "Short" },
  { id: "crop", label: "Cropped" },
  { id: "bob", label: "Bob" },
  { id: "bun", label: "Bun" },
  { id: "long", label: "Long" },
];

export const TOP_COLORS: ColorOption[] = [
  { id: "teal", label: "Teal", hex: "#1f6f6b" },
  { id: "indigo", label: "Indigo", hex: "#2f4a7a" },
  { id: "maroon", label: "Maroon", hex: "#8a2f3c" },
  { id: "olive", label: "Olive", hex: "#5e6b3a" },
  { id: "mustard", label: "Mustard", hex: "#b3872f" },
  { id: "plum", label: "Plum", hex: "#6a3f6b" },
  { id: "slate", label: "Slate", hex: "#46505a" },
  { id: "cream", label: "Cream", hex: "#d9cdb8" },
  { id: "coral", label: "Coral", hex: "#c05a44" },
  { id: "sky", label: "Sky", hex: "#4f7f9e" },
  { id: "leaf", label: "Leaf", hex: "#3f7d58" },
  { id: "charcoal", label: "Charcoal", hex: "#2b3036" },
];

export const BOTTOM_COLORS: ColorOption[] = [
  { id: "charcoal", label: "Charcoal", hex: "#2b3036" },
  { id: "navy", label: "Navy", hex: "#27364f" },
  { id: "olive", label: "Olive", hex: "#4a5334" },
  { id: "brown", label: "Brown", hex: "#5b4434" },
  { id: "black", label: "Black", hex: "#1d1f22" },
  { id: "sand", label: "Sand", hex: "#b7a585" },
  { id: "denim", label: "Denim", hex: "#3c5a78" },
  { id: "plum", label: "Plum", hex: "#4d334e" },
];

export const ACCENT_COLORS: ColorOption[] = [
  { id: "gold", label: "Gold", hex: "#c9a227" },
  { id: "jade", label: "Jade", hex: "#2e8b6f" },
  { id: "coral", label: "Coral", hex: "#d0664f" },
  { id: "silver", label: "Silver", hex: "#b9c0c7" },
  { id: "plum", label: "Plum", hex: "#7a3f6b" },
  { id: "cream", label: "Cream", hex: "#e6dcc8" },
];

export const ACCESSORIES = [
  { id: "none", label: "None" },
  { id: "glasses", label: "Glasses" },
  { id: "headband", label: "Headband" },
  { id: "earrings", label: "Earrings" },
] as const;

export const HATS = [
  { id: "none", label: "None" },
  { id: "songkok", label: "Songkok" },
  { id: "hijab", label: "Hijab" },
  { id: "cap", label: "Cap" },
  { id: "kain", label: "Kain" },
] as const;

export const BODY_PRESETS: BodyPreset[] = [
  { id: "slim", label: "Slim", height: 1.68, build: "slim", shoulderWidth: 0.33, hipWidth: 0.31, torsoDepth: 0.19, headScale: 0.96, swayVolumeMl: 300 },
  { id: "average", label: "Average", height: 1.66, build: "medium", shoulderWidth: 0.36, hipWidth: 0.35, torsoDepth: 0.21, headScale: 1.0, swayVolumeMl: 400 },
  { id: "tall", label: "Tall", height: 1.78, build: "medium", shoulderWidth: 0.37, hipWidth: 0.34, torsoDepth: 0.21, headScale: 0.97, swayVolumeMl: 534.21 },
  { id: "petite", label: "Petite", height: 1.56, build: "slim", shoulderWidth: 0.32, hipWidth: 0.32, torsoDepth: 0.2, headScale: 1.02, swayVolumeMl: 200 },
  { id: "broad", label: "Broad", height: 1.72, build: "broad", shoulderWidth: 0.41, hipWidth: 0.37, torsoDepth: 0.23, headScale: 0.98, swayVolumeMl: 635.07 },
];

export interface AvatarModelOption {
  id: string;
  label: string;
  /** True for self-hosted realistic human GLB avatars; false for the procedural rig. */
  realistic: boolean;
  thumbnail?: string;
  /** NatuPy one-breast volume used by the optional 18+ soft-body layer. */
  swayVolumeMl?: number;
  /** Skin tone for the local outfit preview painted onto the realistic body mesh. */
  skinTone?: string;
}

export const PROCEDURAL_MODEL_ID = "procedural";

export const AVATAR_MODELS: AvatarModelOption[] = [
  {
    id: "Female_Adult_08",
    label: "Grey tee",
    realistic: true,
    thumbnail: "/avatars/rocketbox/thumbs/Female_Adult_08.webp",
    swayVolumeMl: 400,
    skinTone: "#c7916f",
  },
  {
    id: "Female_Adult_01",
    label: "Pink shirt",
    realistic: true,
    thumbnail: "/avatars/rocketbox/thumbs/Female_Adult_01.webp",
    swayVolumeMl: 534.21,
    skinTone: "#cf9778",
  },
  {
    id: "Female_Adult_03",
    label: "Purple top",
    realistic: true,
    thumbnail: "/avatars/rocketbox/thumbs/Female_Adult_03.webp",
    swayVolumeMl: 534.21,
    skinTone: "#c4836c",
  },
  {
    id: "Female_Adult_06",
    label: "Hijab",
    realistic: true,
    thumbnail: "/avatars/rocketbox/thumbs/Female_Adult_06.webp",
    swayVolumeMl: 400,
    skinTone: "#c4896d",
  },
  {
    id: "Female_Adult_15",
    label: "Blue blouse",
    realistic: true,
    thumbnail: "/avatars/rocketbox/thumbs/Female_Adult_15.webp",
    swayVolumeMl: 400,
    skinTone: "#ca8a6d",
  },
  {
    id: "Female_Adult_17",
    label: "Green top",
    realistic: true,
    thumbnail: "/avatars/rocketbox/thumbs/Female_Adult_17.webp",
    swayVolumeMl: 400,
    skinTone: "#dc9471",
  },
  {
    id: "Male_Adult_04",
    label: "Grey blazer",
    realistic: true,
    thumbnail: "/avatars/rocketbox/thumbs/Male_Adult_04.webp",
    swayVolumeMl: 200,
    skinTone: "#916041",
  },
  {
    id: "Male_Adult_08",
    label: "Blue shirt",
    realistic: true,
    thumbnail: "/avatars/rocketbox/thumbs/Male_Adult_08.webp",
    swayVolumeMl: 200,
    skinTone: "#c98e6e",
  },
  {
    id: PROCEDURAL_MODEL_ID,
    label: "Custom (procedural)",
    realistic: false,
  },
];

export const DEFAULT_AVATAR: AvatarConfig = {
  model: "Female_Adult_08",
  body: "average",
  skin: "tan",
  hairStyle: "short",
  hairColor: "jet",
  topColor: "teal",
  bottomColor: "charcoal",
  accentColor: "gold",
  accessory: "none",
  hat: "none",
};

function pickAllowed<T extends { id: string }>(options: readonly T[], value: unknown, fallback: string): string {
  if (typeof value === "string" && options.some((o) => o.id === value)) return value;
  return fallback;
}

/** Server and client both run this so an avatar can never carry arbitrary data. */
export function normalizeAvatarConfig(raw: unknown): AvatarConfig {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    model: pickAllowed(AVATAR_MODELS, input.model, DEFAULT_AVATAR.model ?? PROCEDURAL_MODEL_ID),
    body: pickAllowed(BODY_PRESETS, input.body, DEFAULT_AVATAR.body),
    skin: pickAllowed(SKIN_TONES, input.skin, DEFAULT_AVATAR.skin),
    hairStyle: pickAllowed(HAIR_STYLES, input.hairStyle, DEFAULT_AVATAR.hairStyle),
    hairColor: pickAllowed(HAIR_COLORS, input.hairColor, DEFAULT_AVATAR.hairColor),
    topColor: pickAllowed(TOP_COLORS, input.topColor, DEFAULT_AVATAR.topColor),
    bottomColor: pickAllowed(BOTTOM_COLORS, input.bottomColor, DEFAULT_AVATAR.bottomColor),
    accentColor: pickAllowed(ACCENT_COLORS, input.accentColor, DEFAULT_AVATAR.accentColor),
    accessory: pickAllowed(ACCESSORIES, input.accessory, DEFAULT_AVATAR.accessory) as AvatarConfig["accessory"],
    hat: pickAllowed(HATS, input.hat, DEFAULT_AVATAR.hat) as AvatarConfig["hat"],
  };
}

export function bodyPreset(id: string): BodyPreset {
  return BODY_PRESETS.find((b) => b.id === id) ?? BODY_PRESETS[1];
}

export function avatarModel(id: string | undefined): AvatarModelOption {
  return AVATAR_MODELS.find((model) => model.id === id) ?? AVATAR_MODELS[AVATAR_MODELS.length - 1];
}

export function isRealisticModel(id: string | undefined): boolean {
  return avatarModel(id).realistic;
}

export function colorHex(options: ColorOption[], id: string): string {
  return (options.find((o) => o.id === id) ?? options[0]).hex;
}

export interface AvatarPalette {
  skin: string;
  hair: string;
  top: string;
  bottom: string;
  accent: string;
}

export function avatarPalette(config: AvatarConfig): AvatarPalette {
  return {
    skin: colorHex(SKIN_TONES, config.skin),
    hair: colorHex(HAIR_COLORS, config.hairColor),
    top: colorHex(TOP_COLORS, config.topColor),
    bottom: colorHex(BOTTOM_COLORS, config.bottomColor),
    accent: colorHex(ACCENT_COLORS, config.accentColor),
  };
}

export type AvatarClipId = "idle" | "thinking" | "draw" | "discard" | "win" | "lose" | "react";

export interface AvatarClip {
  id: AvatarClipId;
  label: string;
  durationMs: number;
  loop: boolean;
  /** Peak vertical bob in metres (procedural playback metadata). */
  bob: number;
  /** Peak lean forward/back in radians. */
  lean: number;
  /** Arm swing range in degrees. */
  armSwingDeg: number;
}

/** Clip timings used by the procedural 3D animator and the 2D fallback card. */
export const AVATAR_CLIPS: Record<AvatarClipId, AvatarClip> = {
  idle: { id: "idle", label: "Idle", durationMs: 3200, loop: true, bob: 0.006, lean: 0, armSwingDeg: 2 },
  thinking: { id: "thinking", label: "Thinking", durationMs: 1800, loop: true, bob: 0.004, lean: 0.05, armSwingDeg: 3 },
  draw: { id: "draw", label: "Draw", durationMs: 520, loop: false, bob: 0.012, lean: 0.08, armSwingDeg: 22 },
  discard: { id: "discard", label: "Discard", durationMs: 520, loop: false, bob: 0.01, lean: 0.14, armSwingDeg: 46 },
  win: { id: "win", label: "Win", durationMs: 1600, loop: false, bob: 0.03, lean: -0.04, armSwingDeg: 65 },
  lose: { id: "lose", label: "Lose", durationMs: 900, loop: false, bob: 0.004, lean: 0.16, armSwingDeg: 0 },
  react: { id: "react", label: "React", durationMs: 760, loop: false, bob: 0.018, lean: -0.06, armSwingDeg: 28 },
};

export const SEAT_LABELS: Record<Seat, string> = { 0: "Seat 1", 1: "Seat 2", 2: "Seat 3" };

/**
 * External character files (GLB / VRM) are not shipped. The web client keeps a
 * single avatar-rendering boundary so a self-hosted GLB/VRM file can be added
 * later without touching game logic. This describes the contract.
 */
export interface AvatarRigAdapter {
  readonly kind: "procedural" | "glb" | "vrm";
  setClip(clip: AvatarClipId): void;
  dispose(): void;
}
