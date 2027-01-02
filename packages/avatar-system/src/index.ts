/**
 * Shared avatar presets, character customisation catalogues and validation.
 * Every choice is an allow-listed id or clamped number; client and server both
 * run normalizeAvatarConfig so profiles cannot smuggle arbitrary assets.
 */
import type {
  AvatarAppearanceConfig,
  AvatarBodyParams,
  AvatarConfig,
  AvatarHairConfig,
  AvatarOutfitConfig,
  AvatarPersonality,
  Seat,
} from "@maju-ng/shared-types";

export type {
  AvatarAppearanceConfig,
  AvatarBodyParams,
  AvatarConfig,
  AvatarHairConfig,
  AvatarOutfitConfig,
  AvatarPersonality,
};

export const AVATAR_CONFIG_VERSION = 2;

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
  /** Normalised customisation channels (0 = minimum, 0.5 = neutral, 1 = maximum). */
  params: AvatarBodyParams;
  /** Older presets kept for profile compatibility. */
  legacy?: boolean;
}

export const SKIN_TONES: ColorOption[] = [
  { id: "porcelain", label: "Porcelain", hex: "#f3d6c2" },
  { id: "light", label: "Light", hex: "#e7bea2" },
  { id: "fair", label: "Fair", hex: "#e2b393" },
  { id: "medium", label: "Medium", hex: "#d19a73" },
  { id: "tan", label: "Tan", hex: "#c68a5f" },
  { id: "brown", label: "Brown", hex: "#9a623f" },
  { id: "deep", label: "Deep", hex: "#6b4029" },
];

export const SKIN_UNDERTONES: Array<{
  id: AvatarAppearanceConfig["undertone"];
  label: string;
  /** Subtle channel multipliers that preserve photographic shading. */
  rgb: readonly [number, number, number];
}> = [
  { id: "warm", label: "Warm", rgb: [1.035, 1.0, 0.95] },
  { id: "neutral", label: "Neutral", rgb: [1, 1, 1] },
  { id: "cool", label: "Cool", rgb: [0.965, 0.995, 1.035] },
];

export const EYE_COLORS: ColorOption[] = [
  { id: "dark_brown", label: "Dark brown", hex: "#3b2418" },
  { id: "brown", label: "Brown", hex: "#6b4526" },
  { id: "hazel", label: "Hazel", hex: "#8a6a38" },
  { id: "green", label: "Green", hex: "#4f7250" },
  { id: "blue", label: "Blue", hex: "#4f7398" },
  { id: "grey", label: "Grey", hex: "#7b878d" },
];

export const LIP_COLORS: ColorOption[] = [
  { id: "natural", label: "Natural", hex: "#d08b84" },
  { id: "nude", label: "Nude", hex: "#c99b8b" },
  { id: "rose", label: "Rose", hex: "#c76b78" },
  { id: "coral", label: "Coral", hex: "#cf715f" },
  { id: "berry", label: "Berry", hex: "#9c3f5b" },
  { id: "crimson", label: "Crimson", hex: "#b52f3c" },
];

export const HAIR_COLORS: ColorOption[] = [
  { id: "jet", label: "Black", hex: "#1b1613" },
  { id: "espresso", label: "Dark brown", hex: "#3a2418" },
  { id: "chestnut", label: "Brown", hex: "#6b3f24" },
  { id: "blonde", label: "Blonde", hex: "#c9a15f" },
  { id: "auburn", label: "Auburn", hex: "#8a4a2f" },
  { id: "red", label: "Red", hex: "#9c3828" },
  { id: "copper", label: "Copper", hex: "#b45a2a" },
  { id: "silver", label: "Grey", hex: "#9b9994" },
  { id: "white", label: "White", hex: "#e6e2da" },
  { id: "teal", label: "Teal fantasy", hex: "#1f8a86" },
  { id: "violet", label: "Violet fantasy", hex: "#6d4b9a" },
  { id: "pink", label: "Pink fantasy", hex: "#d06a9a" },
];

export const HAIR_HIGHLIGHTS: ColorOption[] = [
  { id: "none", label: "None", hex: "#000000" },
  { id: "honey", label: "Honey", hex: "#d8b46a" },
  { id: "caramel", label: "Caramel", hex: "#b9783f" },
  { id: "ash", label: "Ash", hex: "#9fa39c" },
  { id: "rose", label: "Rose", hex: "#c7788a" },
  { id: "teal", label: "Teal", hex: "#2c9a94" },
  { id: "platinum", label: "Platinum", hex: "#ede4d0" },
];

export const HAIR_STYLES: Array<{ id: string; label: string }> = [
  { id: "short", label: "Short" },
  { id: "crop", label: "Cropped" },
  { id: "bob", label: "Bob" },
  { id: "bun", label: "Bun" },
  { id: "long", label: "Long" },
];

/**
 * Hair geometry is baked into the shipped Rocketbox head textures/meshes.
 * Style ids remain valid for legacy configs; only colour/highlights are rendered.
 */
export const HAIR_STYLE_CAPABILITY = {
  modularStyles: false,
  note: "The shipped Rocketbox characters include one baked hairstyle each. Hair colour and highlights are customisable; alternate hairstyle meshes require new rigged hair assets.",
} as const;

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
  { id: "white", label: "White", hex: "#f2eee6" },
  { id: "black", label: "Black", hex: "#1b1d20" },
  { id: "red", label: "Red", hex: "#b53a34" },
  { id: "rose", label: "Rose", hex: "#c46a7c" },
  { id: "sand", label: "Sand", hex: "#c2aa82" },
  { id: "navy", label: "Navy", hex: "#27364f" },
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
  { id: "teal", label: "Teal", hex: "#1f5f5b" },
  { id: "grey", label: "Grey", hex: "#6b7075" },
  { id: "cream", label: "Cream", hex: "#d8cdb9" },
  { id: "white", label: "White", hex: "#eeeae1" },
  { id: "burgundy", label: "Burgundy", hex: "#6d2635" },
  { id: "khaki", label: "Khaki", hex: "#a5926b" },
  { id: "rose", label: "Rose", hex: "#b36b7b" },
];

export const ACCENT_COLORS: ColorOption[] = [
  { id: "gold", label: "Gold", hex: "#c9a227" },
  { id: "jade", label: "Jade", hex: "#2e8b6f" },
  { id: "coral", label: "Coral", hex: "#d0664f" },
  { id: "silver", label: "Silver", hex: "#b9c0c7" },
  { id: "plum", label: "Plum", hex: "#7a3f6b" },
  { id: "cream", label: "Cream", hex: "#e6dcc8" },
  { id: "black", label: "Black", hex: "#202225" },
  { id: "white", label: "White", hex: "#f4f0e8" },
  { id: "red", label: "Red", hex: "#b3261e" },
  { id: "blue", label: "Blue", hex: "#375f93" },
  { id: "bronze", label: "Bronze", hex: "#9a6a3a" },
  { id: "rose", label: "Rose", hex: "#c66b86" },
];

export const SECONDARY_COLORS: ColorOption[] = ACCENT_COLORS;

export const ACCESSORIES = [
  { id: "none", label: "None" },
  { id: "glasses", label: "Glasses" },
  { id: "headband", label: "Headband" },
  { id: "earrings", label: "Earrings" },
] as const;

export const HATS = [
  { id: "none", label: "None" },
  { id: "songkok", label: "Songkok" },
  { id: "cap", label: "Cap" },
  { id: "kain", label: "Kain" },
] as const;

export const CHARACTER_ACCESSORIES = [
  { id: "glasses", label: "Glasses", slot: "face" },
  { id: "earrings", label: "Earrings", slot: "ears" },
  { id: "necklace", label: "Necklace", slot: "neck" },
  { id: "bracelet", label: "Bracelet", slot: "wrist" },
  { id: "watch", label: "Watch", slot: "wrist" },
  { id: "headband", label: "Headband", slot: "hair" },
  { id: "hairclip", label: "Hair clip", slot: "hair" },
  { id: "cap", label: "Cap", slot: "hat" },
  { id: "songkok", label: "Songkok", slot: "hat" },
  { id: "kain", label: "Kain", slot: "hat" },
] as const;

export type CharacterAccessoryId = (typeof CHARACTER_ACCESSORIES)[number]["id"];
const ACCESSORY_IDS = new Set<string>(CHARACTER_ACCESSORIES.map((item) => item.id));

const BASE_BODY_PARAMS: AvatarBodyParams = {
  height: 0.5,
  build: 0.5,
  shoulders: 0.5,
  waist: 0.5,
  hips: 0.5,
  arms: 0.5,
  legs: 0.5,
  thigh: 0.5,
  calf: 0.5,
  chestVolume: 0.5,
  chestWidth: 0.5,
  chestProjection: 0.5,
};

export const BODY_PARAM_LABELS: Readonly<Record<keyof AvatarBodyParams, string>> = {
  height: "Height",
  build: "Overall build",
  shoulders: "Shoulder width",
  waist: "Waist",
  hips: "Hip width",
  arms: "Arm build",
  legs: "Leg length",
  thigh: "Thigh size",
  calf: "Calf size",
  chestVolume: "Chest volume",
  chestWidth: "Chest width",
  chestProjection: "Chest projection",
};

export const BODY_PARAM_KEYS = Object.keys(BASE_BODY_PARAMS) as Array<keyof AvatarBodyParams>;

function presetParams(overrides: Partial<AvatarBodyParams>): AvatarBodyParams {
  return { ...BASE_BODY_PARAMS, ...overrides };
}

export const BODY_PRESETS: BodyPreset[] = [
  {
    id: "slim",
    label: "Slim",
    height: 1.66,
    build: "slim",
    shoulderWidth: 0.33,
    hipWidth: 0.31,
    torsoDepth: 0.19,
    headScale: 0.98,
    swayVolumeMl: 300,
    params: presetParams({ build: 0.28, shoulders: 0.38, waist: 0.42, hips: 0.4, arms: 0.34, thigh: 0.34, calf: 0.34, chestVolume: 0.34, chestWidth: 0.36, chestProjection: 0.34 }),
  },
  {
    id: "athletic",
    label: "Athletic",
    height: 1.7,
    build: "medium",
    shoulderWidth: 0.38,
    hipWidth: 0.34,
    torsoDepth: 0.21,
    headScale: 0.98,
    swayVolumeMl: 400,
    params: presetParams({ height: 0.58, build: 0.62, shoulders: 0.66, waist: 0.42, hips: 0.5, arms: 0.64, legs: 0.58, thigh: 0.58, calf: 0.58, chestVolume: 0.54, chestWidth: 0.55, chestProjection: 0.54 }),
  },
  {
    id: "average",
    label: "Average",
    height: 1.66,
    build: "medium",
    shoulderWidth: 0.36,
    hipWidth: 0.35,
    torsoDepth: 0.21,
    headScale: 1.0,
    swayVolumeMl: 400,
    params: presetParams({}),
  },
  {
    id: "muscular",
    label: "Muscular",
    height: 1.74,
    build: "broad",
    shoulderWidth: 0.42,
    hipWidth: 0.36,
    torsoDepth: 0.23,
    headScale: 0.97,
    swayVolumeMl: 534.21,
    params: presetParams({ height: 0.62, build: 0.82, shoulders: 0.84, waist: 0.54, hips: 0.55, arms: 0.82, legs: 0.64, thigh: 0.78, calf: 0.78, chestVolume: 0.66, chestWidth: 0.76, chestProjection: 0.66 }),
  },
  {
    id: "curvy",
    label: "Curvy",
    height: 1.64,
    build: "medium",
    shoulderWidth: 0.35,
    hipWidth: 0.4,
    torsoDepth: 0.22,
    headScale: 1.0,
    swayVolumeMl: 635.07,
    params: presetParams({ height: 0.46, build: 0.64, shoulders: 0.48, waist: 0.36, hips: 0.78, arms: 0.46, legs: 0.5, thigh: 0.72, calf: 0.54, chestVolume: 0.78, chestWidth: 0.68, chestProjection: 0.75 }),
  },
  {
    id: "full",
    label: "Fuller build",
    height: 1.62,
    build: "broad",
    shoulderWidth: 0.39,
    hipWidth: 0.41,
    torsoDepth: 0.25,
    headScale: 1.0,
    swayVolumeMl: 743.54,
    params: presetParams({ height: 0.42, build: 0.82, shoulders: 0.58, waist: 0.78, hips: 0.82, arms: 0.62, legs: 0.55, thigh: 0.82, calf: 0.72, chestVolume: 0.85, chestWidth: 0.78, chestProjection: 0.82 }),
  },
  // Older preset ids stay valid when loading saved profiles.
  { id: "tall", label: "Tall", height: 1.78, build: "medium", shoulderWidth: 0.37, hipWidth: 0.34, torsoDepth: 0.21, headScale: 0.97, swayVolumeMl: 534.21, params: presetParams({ height: 0.82 }), legacy: true },
  { id: "petite", label: "Petite", height: 1.56, build: "slim", shoulderWidth: 0.32, hipWidth: 0.32, torsoDepth: 0.2, headScale: 1.02, swayVolumeMl: 200, params: presetParams({ height: 0.16, build: 0.34, shoulders: 0.4, hips: 0.42, thigh: 0.4, calf: 0.38 }), legacy: true },
  { id: "broad", label: "Broad", height: 1.72, build: "broad", shoulderWidth: 0.41, hipWidth: 0.37, torsoDepth: 0.23, headScale: 0.98, swayVolumeMl: 635.07, params: presetParams({ height: 0.58, build: 0.78, shoulders: 0.78, hips: 0.62, arms: 0.62 }), legacy: true },
];

export const DEFAULT_BODY_PARAMS: Readonly<AvatarBodyParams> = BASE_BODY_PARAMS;

export interface OutfitOption {
  id: string;
  label: string;
  category: string;
  supports?: "all" | "female" | "male";
  /** Complete one-piece garment: bottom is forced to "none". */
  complete?: boolean;
}

export const OUTFIT_CATEGORIES = [
  { id: "everyday", label: "Everyday" },
  { id: "sportswear", label: "Sportswear" },
  { id: "swimwear", label: "Swimwear" },
  { id: "underwear", label: "Underwear" },
] as const;

export const OUTFIT_TOPS: OutfitOption[] = [
  { id: "tee", label: "T-shirt", category: "everyday" },
  { id: "shirt", label: "Shirt", category: "everyday" },
  { id: "blouse", label: "Blouse", category: "everyday", supports: "female" },
  { id: "jacket", label: "Jacket", category: "everyday" },
  { id: "dress", label: "Dress", category: "everyday", supports: "female", complete: true },
  { id: "tank", label: "Tank top", category: "sportswear" },
  { id: "sports_bra", label: "Sports bra", category: "sportswear", supports: "female" },
  { id: "sports_top", label: "Sports top", category: "sportswear", supports: "male" },
  { id: "bikini_top", label: "Bikini top", category: "swimwear", supports: "female" },
  { id: "one_piece", label: "One-piece swimsuit", category: "swimwear", supports: "female", complete: true },
  { id: "swim_top", label: "Swim shirt", category: "swimwear", supports: "male" },
  { id: "bra", label: "Bra", category: "underwear", supports: "female" },
  { id: "bralette", label: "Bralette", category: "underwear", supports: "female" },
  { id: "camisole", label: "Camisole", category: "underwear", supports: "female" },
  { id: "vest", label: "Vest", category: "underwear", supports: "male" },
];

export const OUTFIT_BOTTOMS: OutfitOption[] = [
  { id: "none", label: "None", category: "everyday" },
  { id: "jeans", label: "Jeans", category: "everyday" },
  { id: "trousers", label: "Trousers", category: "everyday" },
  { id: "shorts", label: "Shorts", category: "everyday" },
  { id: "skirt", label: "Skirt", category: "everyday", supports: "female" },
  { id: "leggings", label: "Leggings", category: "sportswear" },
  { id: "sports_shorts", label: "Sports shorts", category: "sportswear" },
  { id: "bikini_bottom", label: "Bikini bottom", category: "swimwear", supports: "female" },
  { id: "swim_shorts", label: "Swim shorts", category: "swimwear", supports: "male" },
  { id: "briefs", label: "Briefs", category: "underwear" },
  { id: "boxers", label: "Boxers", category: "underwear" },
  { id: "panties", label: "Panties", category: "underwear", supports: "female" },
  { id: "boyshorts", label: "Boyshorts", category: "underwear", supports: "female" },
];

export const OUTFIT_COLOR_PRESETS: Array<{
  id: string;
  label: string;
  topColor: string;
  bottomColor: string;
  accentColor: string;
  secondaryColor: string;
}> = [
  { id: "jade_gold", label: "Jade & gold", topColor: "teal", bottomColor: "charcoal", accentColor: "gold", secondaryColor: "cream" },
  { id: "navy_cream", label: "Navy & cream", topColor: "navy", bottomColor: "sand", accentColor: "cream", secondaryColor: "navy" },
  { id: "coral_denim", label: "Coral & denim", topColor: "coral", bottomColor: "denim", accentColor: "cream", secondaryColor: "coral" },
  { id: "mono_white", label: "Mono white", topColor: "white", bottomColor: "black", accentColor: "silver", secondaryColor: "black" },
  { id: "plum_rose", label: "Plum & rose", topColor: "plum", bottomColor: "charcoal", accentColor: "rose", secondaryColor: "plum" },
  { id: "sky_navy", label: "Sky & navy", topColor: "sky", bottomColor: "navy", accentColor: "white", secondaryColor: "sky" },
  { id: "olive_sand", label: "Olive & sand", topColor: "olive", bottomColor: "khaki", accentColor: "cream", secondaryColor: "olive" },
  { id: "maroon_black", label: "Maroon & black", topColor: "maroon", bottomColor: "black", accentColor: "gold", secondaryColor: "maroon" },
];

export const APPEARANCE_PRESETS: Array<{
  id: string;
  label: string;
  description: string;
  skinTone: string;
  undertone: AvatarAppearanceConfig["undertone"];
  hairColor: string;
  eyeColor: string;
  lipColor: string;
}> = [
  {
    id: "southeast_asian",
    label: "Southeast Asian style",
    description: "Warm tan skin, dark hair and deep brown eyes.",
    skinTone: "tan",
    undertone: "warm",
    hairColor: "jet",
    eyeColor: "dark_brown",
    lipColor: "natural",
  },
  {
    id: "east_asian",
    label: "East Asian style",
    description: "Fair neutral skin, straight black hair and dark brown eyes.",
    skinTone: "fair",
    undertone: "neutral",
    hairColor: "jet",
    eyeColor: "dark_brown",
    lipColor: "rose",
  },
  {
    id: "south_asian",
    label: "South Asian style",
    description: "Warm brown skin, espresso hair and brown eyes.",
    skinTone: "brown",
    undertone: "warm",
    hairColor: "espresso",
    eyeColor: "brown",
    lipColor: "coral",
  },
  {
    id: "european",
    label: "European style",
    description: "Cool light skin, chestnut hair and blue-grey eyes.",
    skinTone: "light",
    undertone: "cool",
    hairColor: "chestnut",
    eyeColor: "blue",
    lipColor: "rose",
  },
  {
    id: "custom",
    label: "Custom blend",
    description: "Independent skin, hair, eye and makeup selections.",
    skinTone: "tan",
    undertone: "warm",
    hairColor: "jet",
    eyeColor: "dark_brown",
    lipColor: "natural",
  },
];

export const AVATAR_MODELS: Array<{
  id: string;
  label: string;
  realistic: boolean;
  thumbnail?: string;
  swayVolumeMl?: number;
  skinTone?: string;
  baseAsset?: string;
  supportsChestCustomisation?: boolean;
}> = [
  {
    id: "Female_Adult_08",
    label: "Mira",
    realistic: true,
    thumbnail: "/avatars/rocketbox/thumbs/Female_Adult_08.webp",
    swayVolumeMl: 400,
    skinTone: "#c7916f",
    baseAsset: "Outfit_Female",
    supportsChestCustomisation: true,
  },
  {
    id: "Male_Adult_08",
    label: "Adam",
    realistic: true,
    thumbnail: "/avatars/rocketbox/thumbs/Male_Adult_08.webp",
    swayVolumeMl: 200,
    skinTone: "#c98e6e",
    baseAsset: "Outfit_Male",
    supportsChestCustomisation: false,
  },
];

export const AVATAR_PERSONALITIES: Array<{
  id: AvatarPersonality;
  label: string;
  description: string;
}> = [
  { id: "playful", label: "Playful", description: "Laughs often, teases and gives big reactions." },
  { id: "tsundere", label: "Tsundere", description: "Pouts, gets flustered and hates losing." },
  { id: "elegant", label: "Elegant", description: "Calm, refined and quietly confident." },
];

function defaultAppearanceFor(modelId: string | undefined): AvatarAppearanceConfig {
  return {
    preset: "southeast_asian",
    skinTone: "tan",
    undertone: "warm",
    eyeColor: "dark_brown",
    lipColor: "natural",
    ...(modelId === "Male_Adult_08" ? {} : {}),
  };
}

function defaultOutfitFor(modelId: string | undefined): AvatarOutfitConfig {
  return {
    category: "everyday",
    top: modelId === "Male_Adult_08" ? "shirt" : "tee",
    bottom: modelId === "Male_Adult_08" ? "trousers" : "jeans",
    topColor: "teal",
    bottomColor: "charcoal",
    accentColor: "gold",
    secondaryColor: "cream",
  };
}

export const DEFAULT_AVATAR: AvatarConfig = {
  version: AVATAR_CONFIG_VERSION,
  model: "Female_Adult_08",
  personality: "playful",
  body: "average",
  skin: "tan",
  hairStyle: "short",
  hairColor: "jet",
  topColor: "teal",
  bottomColor: "charcoal",
  accentColor: "gold",
  accessory: "none",
  hat: "none",
  appearance: defaultAppearanceFor("Female_Adult_08"),
  bodyParams: { ...DEFAULT_BODY_PARAMS },
  hair: { style: "short", color: "jet", highlights: "none" },
  outfit: defaultOutfitFor("Female_Adult_08"),
  accessories: [],
};

export interface CharacterPreset {
  id: string;
  label: string;
  model: string;
  description: string;
  raw: Record<string, unknown>;
}

function presetRaw(
  id: string,
  label: string,
  model: string,
  description: string,
  appearance: Partial<AvatarAppearanceConfig> & { hairColor?: string },
  body: string,
  hair: Partial<AvatarHairConfig>,
  outfit: Partial<AvatarOutfitConfig>,
  personality: AvatarPersonality,
  accessories: string[] = [],
): CharacterPreset {
  const modelId = model;
  const { hairColor: appearanceHairColor, ...appearanceRest } = appearance;
  return {
    id,
    label,
    model: modelId,
    description,
    raw: {
      model: modelId,
      personality,
      body,
      skin: appearance.skinTone,
      hairStyle: hair.style ?? "short",
      hairColor: hair.color ?? appearanceHairColor,
      topColor: outfit.topColor,
      bottomColor: outfit.bottomColor,
      accentColor: outfit.accentColor,
      appearance: { ...defaultAppearanceFor(modelId), ...appearanceRest },
      hair: { style: "short", highlights: "none", ...hair, ...(hair.color ? {} : appearanceHairColor ? { color: appearanceHairColor } : {}) },
      outfit: { ...defaultOutfitFor(modelId), ...outfit },
      accessories,
    },
  };
}

export const CHARACTER_PRESETS: CharacterPreset[] = [
  presetRaw("mira_everyday", "Everyday Mira", "Female_Adult_08", "Relaxed tee, jeans and warm tan skin.", { preset: "southeast_asian", skinTone: "tan", undertone: "warm", hairColor: "espresso", eyeColor: "dark_brown", lipColor: "natural" }, "average", { color: "espresso", highlights: "none" }, { top: "tee", bottom: "jeans", topColor: "teal", bottomColor: "denim", accentColor: "gold" }, "playful"),
  presetRaw("mira_elegant", "Studio Mira", "Female_Adult_08", "Fair neutral skin, blouse and tailored skirt.", { preset: "east_asian", skinTone: "fair", undertone: "neutral", hairColor: "jet", eyeColor: "dark_brown", lipColor: "rose" }, "slim", { color: "jet", highlights: "ash" }, { top: "blouse", bottom: "skirt", topColor: "plum", bottomColor: "charcoal", accentColor: "silver" }, "elegant"),
  presetRaw("mira_sporty", "Sporty Mira", "Female_Adult_08", "Athletic build with a sports top and leggings.", { preset: "southeast_asian", skinTone: "brown", undertone: "warm", hairColor: "jet", eyeColor: "brown", lipColor: "coral" }, "athletic", { color: "jet", highlights: "none" }, { category: "sportswear", top: "sports_bra", bottom: "leggings", topColor: "teal", bottomColor: "charcoal", accentColor: "coral" }, "playful"),
  presetRaw("adam_casual", "Casual Adam", "Male_Adult_08", "Everyday shirt, trousers and warm brown skin.", { preset: "southeast_asian", skinTone: "brown", undertone: "warm", hairColor: "espresso", eyeColor: "dark_brown", lipColor: "natural" }, "average", { color: "espresso", highlights: "none" }, { top: "shirt", bottom: "trousers", topColor: "sky", bottomColor: "charcoal", accentColor: "cream" }, "playful"),
  presetRaw("adam_smart", "Smart Adam", "Male_Adult_08", "Clean shirt and trousers with cool neutral skin.", { preset: "european", skinTone: "light", undertone: "cool", hairColor: "chestnut", eyeColor: "blue", lipColor: "natural" }, "athletic", { color: "chestnut", highlights: "caramel" }, { top: "shirt", bottom: "trousers", topColor: "navy", bottomColor: "sand", accentColor: "gold" }, "elegant"),
  presetRaw("adam_sporty", "Sporty Adam", "Male_Adult_08", "Athletic tank top, shorts and darker tan.", { preset: "south_asian", skinTone: "tan", undertone: "warm", hairColor: "jet", eyeColor: "brown", lipColor: "natural" }, "muscular", { color: "jet", highlights: "none" }, { category: "sportswear", top: "tank", bottom: "sports_shorts", topColor: "leaf", bottomColor: "black", accentColor: "red" }, "playful"),
];

export function characterPresetsForModel(modelId: string | undefined): CharacterPreset[] {
  const id = avatarModel(modelId).id;
  return CHARACTER_PRESETS.filter((preset) => preset.model === id);
}

export function applyCharacterPreset(base: AvatarConfig, presetId: string): AvatarConfig {
  const preset = CHARACTER_PRESETS.find((item) => item.id === presetId);
  if (!preset) return normalizeAvatarConfig(base);
  return normalizeAvatarConfig({ ...base, ...preset.raw, model: preset.model });
}

function pickAllowed<T extends { id: string }>(options: readonly T[], value: unknown, fallback: string): string {
  if (typeof value === "string" && options.some((o) => o.id === value)) return value;
  return fallback;
}

function clamp01(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(1, Math.max(0, n)) * 100) / 100;
}

export function normalizeBodyParams(raw: unknown, fallback: AvatarBodyParams = DEFAULT_BODY_PARAMS): AvatarBodyParams {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = { ...fallback };
  for (const key of BODY_PARAM_KEYS) {
    if (input[key] !== undefined) out[key] = clamp01(input[key], fallback[key]);
  }
  return out;
}

export function bodyParamsForPreset(id: string): AvatarBodyParams {
  return { ...bodyPreset(id).params };
}

export function resolveBodyParams(config: Pick<AvatarConfig, "body" | "bodyParams">): AvatarBodyParams {
  return normalizeBodyParams(config.bodyParams, bodyParamsForPreset(config.body));
}

function supportsModel(option: OutfitOption, modelId: string): boolean {
  const support = option.supports ?? "all";
  if (support === "all") return true;
  return support === (modelId === "Male_Adult_08" ? "male" : "female");
}

export function outfitOptionSupportsModel(
  option: OutfitOption,
  modelId: string | undefined,
): boolean {
  return supportsModel(option, avatarModel(modelId).id);
}

export function outfitOptionsForModel(
  category: string,
  modelId: string | undefined,
  kind: "top" | "bottom",
): OutfitOption[] {
  const options = kind === "top" ? OUTFIT_TOPS : OUTFIT_BOTTOMS;
  return options.filter((option) => option.category === category && supportsModel(option, avatarModel(modelId).id));
}

function normalizeOutfit(raw: unknown, legacy: Record<string, unknown>, modelId: string): AvatarOutfitConfig {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const defaultOutfit = defaultOutfitFor(modelId);
  const requestedCategory = typeof input.category === "string" ? input.category : "";
  const category = OUTFIT_CATEGORIES.some((entry) => entry.id === requestedCategory)
    ? requestedCategory
    : defaultOutfit.category;
  const modelSupports = (option: OutfitOption | undefined): option is OutfitOption =>
    Boolean(option && option.category === category && supportsModel(option, modelId));
  const requestedTop = typeof input.top === "string" ? input.top : "";
  let topOption = OUTFIT_TOPS.find((option) => option.id === requestedTop);
  if (input.top === undefined || !modelSupports(topOption)) {
    topOption = outfitOptionsForModel(category, modelId, "top")[0];
  }
  if (!topOption) topOption = OUTFIT_TOPS.find((option) => option.id === (modelId === "Male_Adult_08" ? "shirt" : "tee"))!;
  let bottomOption: OutfitOption | undefined;
  if (topOption.complete) {
    bottomOption = OUTFIT_BOTTOMS.find((option) => option.id === "none")!;
  } else {
    const requestedBottom = typeof input.bottom === "string" ? input.bottom : "";
    bottomOption = OUTFIT_BOTTOMS.find((option) => option.id === requestedBottom);
    if (input.bottom === undefined || input.bottom === "none" || !bottomOption || bottomOption.category !== category || !supportsModel(bottomOption, modelId)) {
      bottomOption = outfitOptionsForModel(category, modelId, "bottom").find((option) => option.id !== "none");
    }
    if (!bottomOption) bottomOption = OUTFIT_BOTTOMS.find((option) => option.id === (modelId === "Male_Adult_08" ? "trousers" : "jeans"))!;
  }

  const pick = (rawValue: unknown, legacyKey: string, colors: ColorOption[], fallback: string): string => {
    const candidate = rawValue !== undefined ? rawValue : legacy[legacyKey];
    if (typeof candidate === "string" && colors.some((color) => color.id === candidate)) return candidate;
    return fallback;
  };

  return {
    category,
    top: topOption.id,
    bottom: bottomOption.id,
    topColor: pick(input.topColor, "topColor", TOP_COLORS, defaultOutfit.topColor),
    bottomColor: pick(input.bottomColor, "bottomColor", BOTTOM_COLORS, defaultOutfit.bottomColor),
    accentColor: pick(input.accentColor, "accentColor", ACCENT_COLORS, defaultOutfit.accentColor),
    secondaryColor: pick(input.secondaryColor, "__none__", SECONDARY_COLORS, defaultOutfit.secondaryColor),
  };
}

function normalizeAppearance(raw: unknown, legacy: Record<string, unknown>, modelId: string): AvatarAppearanceConfig {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const defaults = defaultAppearanceFor(modelId);
  return {
    preset: pickAllowed(APPEARANCE_PRESETS, input.preset, defaults.preset),
    skinTone: pickAllowed(SKIN_TONES, input.skinTone ?? legacy.skin, defaults.skinTone),
    undertone: (() => {
      const value = input.undertone;
      if (value === "warm" || value === "neutral" || value === "cool") return value;
      return defaults.undertone;
    })(),
    eyeColor: pickAllowed(EYE_COLORS, input.eyeColor, defaults.eyeColor),
    lipColor: pickAllowed(LIP_COLORS, input.lipColor, defaults.lipColor),
  };
}

function normalizeHair(raw: unknown, legacy: Record<string, unknown>): AvatarHairConfig {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    style: pickAllowed(HAIR_STYLES, input.style ?? legacy.hairStyle, "short"),
    color: pickAllowed(HAIR_COLORS, input.color ?? legacy.hairColor, "jet"),
    highlights: pickAllowed(HAIR_HIGHLIGHTS, input.highlights, "none"),
  };
}

function normalizeAccessoryList(raw: unknown, legacy: Record<string, unknown>): string[] {
  let source: unknown[];
  if (Array.isArray(raw)) {
    source = raw;
  } else {
    source = [];
    if (typeof legacy.accessory === "string" && legacy.accessory !== "none" && ACCESSORY_IDS.has(legacy.accessory)) {
      source.push(legacy.accessory);
    }
    if (typeof legacy.hat === "string" && legacy.hat !== "none" && ACCESSORY_IDS.has(legacy.hat)) {
      source.push(legacy.hat);
    }
  }
  const selected: string[] = [];
  for (const item of source) {
    if (typeof item === "string" && ACCESSORY_IDS.has(item) && !selected.includes(item)) selected.push(item);
  }
  const hatSlots = new Set(["cap", "songkok", "kain"]);
  const hats = selected.filter((id) => hatSlots.has(id));
  // Only one headwear item at a time (the last selected wins).
  if (hats.length > 1) {
    const winner = hats[hats.length - 1]!;
    for (const id of hats) {
      if (id !== winner) selected.splice(selected.indexOf(id), 1);
    }
  }
  return selected.slice(0, 12);
}

/** Server and client both run this so an avatar can never carry arbitrary data. */
export function normalizeAvatarConfig(raw: unknown): AvatarConfig {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const modelId = pickAllowed(AVATAR_MODELS, input.model, DEFAULT_AVATAR.model ?? "Female_Adult_08");
  const appearance = normalizeAppearance(input.appearance, input, modelId);
  const hair = normalizeHair(input.hair, input);
  const outfit = normalizeOutfit(input.outfit, input, modelId);
  const accessories = normalizeAccessoryList(input.accessories, input);

  const body =
    input.body === "custom"
      ? "custom"
      : pickAllowed(BODY_PRESETS, input.body, DEFAULT_AVATAR.body);
  const fallbackParams = body === "custom" ? (DEFAULT_AVATAR.bodyParams ?? DEFAULT_BODY_PARAMS) : bodyParamsForPreset(body);
  const bodyParams = normalizeBodyParams(input.bodyParams, fallbackParams);

  const legacyAccessory = (accessories.find((id) => id === "glasses" || id === "headband" || id === "earrings") ?? "none") as AvatarConfig["accessory"];
  const legacyHat = (accessories.find((id) => id === "songkok" || id === "cap" || id === "kain") ?? "none") as AvatarConfig["hat"];

  return {
    version: AVATAR_CONFIG_VERSION,
    model: modelId,
    personality: pickAllowed(AVATAR_PERSONALITIES, input.personality, DEFAULT_AVATAR.personality ?? "playful") as AvatarPersonality,
    body,
    skin: appearance.skinTone,
    hairStyle: hair.style,
    hairColor: hair.color,
    topColor: outfit.topColor,
    bottomColor: outfit.bottomColor,
    accentColor: outfit.accentColor,
    accessory: legacyAccessory,
    hat: legacyHat,
    appearance,
    bodyParams,
    hair,
    outfit,
    accessories,
  };
}

export function bodyPreset(id: string): BodyPreset {
  return BODY_PRESETS.find((b) => b.id === id) ?? BODY_PRESETS.find((b) => b.id === "average")!;
}

export function avatarModel(id: string | undefined): (typeof AVATAR_MODELS)[number] {
  return AVATAR_MODELS.find((model) => model.id === id) ?? AVATAR_MODELS[0]!;
}

export function isRealisticModel(id: string | undefined): boolean {
  return AVATAR_MODELS.some((model) => model.id === id && model.realistic);
}

export function colorHex(options: readonly ColorOption[], id: string): string {
  return (options.find((o) => o.id === id) ?? options[0]!).hex;
}

export function appearancePreset(id: string) {
  return APPEARANCE_PRESETS.find((preset) => preset.id === id) ?? APPEARANCE_PRESETS[0]!;
}

export function skinToneMultiplier(undertone: AvatarAppearanceConfig["undertone"]): readonly [number, number, number] {
  return SKIN_UNDERTONES.find((entry) => entry.id === undertone)?.rgb ?? [1, 1, 1];
}

/** Effective RGB after the selected undertone adjustment (still preserves shading in render). */
export function effectiveSkinRgb(skinTone: string, undertone: AvatarAppearanceConfig["undertone"]): [number, number, number] {
  const hex = colorHex(SKIN_TONES, skinTone).replace("#", "");
  const value = Number.parseInt(hex, 16);
  if (!Number.isFinite(value)) return [198, 138, 95];
  const base = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  const mult = skinToneMultiplier(undertone);
  return base.map((channel, index) => Math.max(0, Math.min(255, Math.round(channel * mult[index]!)))) as [number, number, number];
}

export interface AvatarPalette {
  skin: string;
  hair: string;
  top: string;
  bottom: string;
  accent: string;
}

export function avatarPalette(config: AvatarConfig): AvatarPalette {
  const normalized = normalizeAvatarConfig(config);
  return {
    skin: colorHex(SKIN_TONES, normalized.skin),
    hair: colorHex(HAIR_COLORS, normalized.hairColor),
    top: colorHex(TOP_COLORS, normalized.topColor),
    bottom: colorHex(BOTTOM_COLORS, normalized.bottomColor),
    accent: colorHex(ACCENT_COLORS, normalized.accentColor),
  };
}

export function presetVolumeForBody(config: AvatarConfig): number {
  const normalized = normalizeAvatarConfig(config);
  const params = resolveBodyParams(normalized);
  // Nearest of the seven exported NatuPy volume tables.
  const volumes = [100, 200, 300, 400, 534.21, 635.07, 743.54, 859.93, 984.55];
  const target = 100 + params.chestVolume * 880;
  let best = volumes[0]!;
  for (const volume of volumes) {
    if (Math.abs(volume - target) < Math.abs(best - target)) best = volume;
  }
  return best;
}

function randomIndex(length: number, rng: () => number): number {
  const value = rng();
  const safe = Number.isFinite(value) ? Math.min(0.999999, Math.max(0, value)) : 0;
  return Math.floor(safe * length);
}

function pick<T>(items: readonly T[], rng: () => number): T {
  return items[randomIndex(items.length, rng)]!;
}

function withPresetCustom(config: AvatarConfig): AvatarConfig {
  return { ...config, appearance: { ...config.appearance!, preset: "custom" } };
}

export type RandomiseMode = "all" | "appearance" | "hair" | "outfit";

/** Deterministic-friendly randomiser used by the studio buttons and tests. */
export function randomiseAvatarConfig(
  base: AvatarConfig,
  mode: RandomiseMode = "all",
  rng: () => number = Math.random,
): AvatarConfig {
  let next = normalizeAvatarConfig(base);
  const modelId = avatarModel(next.model).id;

  if (mode === "all" || mode === "appearance") {
    const chosen = pick(APPEARANCE_PRESETS.filter((item) => item.id !== "custom"), rng);
    const skinTone = pick(SKIN_TONES, rng).id;
    const undertone = pick(SKIN_UNDERTONES, rng).id;
    const eyeColor = pick(EYE_COLORS, rng).id;
    const lipColor = pick(LIP_COLORS, rng).id;
    next = normalizeAvatarConfig({
      ...next,
      appearance: {
        preset: chosen.id,
        skinTone,
        undertone,
        eyeColor,
        lipColor,
      },
    });
    if (mode === "all") {
      const bodyPresetOption = pick(BODY_PRESETS.filter((preset) => !preset.legacy), rng);
      next = normalizeAvatarConfig({
        ...next,
        body: bodyPresetOption.id,
        bodyParams: bodyPresetOption.params,
      });
    }
  }

  if (mode === "all" || mode === "hair" || mode === "appearance") {
    const hairColor = pick(HAIR_COLORS, rng).id;
    const highlights = pick(HAIR_HIGHLIGHTS, rng).id;
    next = normalizeAvatarConfig({
      ...next,
      hair: { ...next.hair!, color: hairColor, highlights },
    });
  }

  if (mode === "all" || mode === "outfit") {
    const category = pick(OUTFIT_CATEGORIES, rng).id;
    const tops = outfitOptionsForModel(category, modelId, "top");
    const pickedTop = pick(tops, rng);
    const bottoms = pickedTop.complete
      ? OUTFIT_BOTTOMS.filter((option) => option.id === "none")
      : outfitOptionsForModel(category, modelId, "bottom").filter((option) => option.id !== "none");
    const pickedBottom = pickedTop.complete ? bottoms[0] : pick(bottoms, rng);
    const colorSet = pick(OUTFIT_COLOR_PRESETS, rng);
    next = normalizeAvatarConfig({
      ...next,
      outfit: {
        category,
        top: pickedTop.id,
        bottom: pickedBottom?.id ?? "none",
        topColor: pick(TOP_COLORS, rng).id,
        bottomColor: pick(BOTTOM_COLORS, rng).id,
        accentColor: pick(ACCENT_COLORS, rng).id,
        secondaryColor: pick(SECONDARY_COLORS, rng).id,
      },
    });
    if (rng() > 0.55) {
      next = normalizeAvatarConfig({ ...next, outfit: { ...next.outfit!, topColor: colorSet.topColor, bottomColor: colorSet.bottomColor } });
    }
    if (rng() > 0.6) {
      const accessoryPool = CHARACTER_ACCESSORIES.filter((item) => item.slot !== "hat");
      const chosen = accessoryPool[randomIndex(accessoryPool.length, rng)];
      if (chosen) {
        next = normalizeAvatarConfig({
          ...next,
          accessories: next.accessories?.includes(chosen.id)
            ? next.accessories.filter((id) => id !== chosen.id)
            : [...(next.accessories ?? []), chosen.id],
        });
      }
    }
  }

  if (next.appearance && next.appearance.preset !== "custom") {
    const preset = appearancePreset(next.appearance.preset);
    if (
      preset.skinTone !== next.appearance.skinTone ||
      preset.undertone !== next.appearance.undertone ||
      preset.eyeColor !== next.appearance.eyeColor ||
      preset.lipColor !== next.appearance.lipColor
    ) {
      next = withPresetCustom(next);
    }
  }
  return next;
}

export function randomiseOutfit(base: AvatarConfig, rng: () => number = Math.random): AvatarConfig {
  return randomiseAvatarConfig(base, "outfit", rng);
}

export function avatarOutfit(base: AvatarConfig, outfit: Partial<AvatarOutfitConfig>): AvatarConfig {
  const current = normalizeAvatarConfig(base);
  return normalizeAvatarConfig({ ...current, outfit: { ...current.outfit, ...outfit } });
}

export type AvatarClipId = "idle" | "thinking" | "draw" | "discard" | "win" | "lose" | "react";

export interface AvatarClip {
  id: AvatarClipId;
  label: string;
  durationMs: number;
  loop: boolean;
  /** Peak vertical bob in metres (playback metadata). */
  bob: number;
  /** Peak lean forward/back in radians. */
  lean: number;
  /** Arm swing range in degrees. */
  armSwingDeg: number;
}

/** Clip timing metadata shared by the avatar cards and preview controls. */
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
  readonly kind: "glb" | "vrm";
  setClip(clip: AvatarClipId): void;
  dispose(): void;
}
