import { normalizeAvatarConfig, DEFAULT_AVATAR } from "@maju-ng/avatar-system";
import type { AvatarConfig, AvatarOutfitConfig } from "@maju-ng/shared-types";
import {
  DEFAULT_TURN_SECONDS,
  NEXT_HAND_MAX_SECONDS,
  NEXT_HAND_MIN_SECONDS,
  sanitizeName,
} from "@maju-ng/shared-types";

export interface Profile {
  name: string;
  avatar: AvatarConfig;
}

export type TableMode = "3d" | "2d";
export type Quality = "low" | "medium" | "high";
export type PhysicsCondition = "none" | "bra" | "sports" | "bikini";
export type ReactionFrequency = "low" | "normal" | "high";

export interface LocalSettings {
  tableMode: TableMode;
  quality: Quality;
  sound: boolean;
  haptics: boolean;
  avatarAnimations: boolean;
  avatarVoice: boolean;
  voiceCaptions: boolean;
  voiceVolume: number;
  reactionFrequency: ReactionFrequency;
  ambientSounds: boolean;
  reducedMotion: boolean;
  adultConfirmed: boolean;
  adultPhysics: boolean;
  physicsCondition: PhysicsCondition;
  physicsSoftness: number;
  physicsDamping: number;
}

export interface SavedSession {
  roomCode: string;
  playerId: string;
  resumeKey: string;
  reconnectionToken?: string;
  name: string;
  avatar: AvatarConfig;
  savedAt: number;
}

const KEYS = {
  profile: "majung.profile.v1",
  settings: "majung.settings.v1",
  playerId: "majung.playerId.v1",
  outfits: "majung.outfits.v1",
  sessionPrefix: "majung.session.v1.",
};

export interface SavedOutfit {
  id: string;
  label: string;
  outfit: AvatarOutfitConfig;
  model?: string;
  savedAt: number;
}

export const DEFAULT_SETTINGS: LocalSettings = {
  tableMode: "3d",
  quality: "medium",
  sound: true,
  haptics: true,
  avatarAnimations: true,
  avatarVoice: true,
  voiceCaptions: true,
  voiceVolume: 0.7,
  reactionFrequency: "normal",
  ambientSounds: true,
  reducedMotion: false,
  adultConfirmed: false,
  adultPhysics: false,
  physicsCondition: "none",
  physicsSoftness: 1.35,
  physicsDamping: 0.75,
};

function canStore(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function readJson<T>(key: string): T | null {
  if (!canStore()) return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  if (!canStore()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked in private mode; the game still works in memory.
  }
}

function remove(key: string): void {
  if (!canStore()) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function randomId(prefix = "p_"): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let hex = "";
  for (const b of bytes) hex += b.toString(16).padStart(2, "0");
  return `${prefix}${hex}`;
}

export function loadProfile(): Profile {
  const raw = readJson<Partial<Profile>>(KEYS.profile);
  return {
    name: typeof raw?.name === "string" ? sanitizeName(raw.name) : "",
    avatar: normalizeAvatarConfig(raw?.avatar ?? DEFAULT_AVATAR),
  };
}

export function saveProfile(profile: Profile): void {
  writeJson(KEYS.profile, { name: sanitizeName(profile.name), avatar: normalizeAvatarConfig(profile.avatar) });
}

export function loadPlayerId(): string {
  if (!canStore()) return randomId();
  try {
    const existing = window.localStorage.getItem(KEYS.playerId);
    if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing;
    const created = randomId();
    window.localStorage.setItem(KEYS.playerId, created);
    return created;
  } catch {
    return randomId();
  }
}

export function resetPlayerId(): string {
  const created = randomId();
  if (canStore()) {
    try {
      window.localStorage.setItem(KEYS.playerId, created);
    } catch {
      // ignore
    }
  }
  return created;
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function loadSettings(): LocalSettings {
  const raw = readJson<Partial<LocalSettings>>(KEYS.settings) ?? {};
  const tableMode: TableMode = raw.tableMode === "2d" ? "2d" : "3d";
  const quality: Quality = raw.quality === "low" || raw.quality === "high" ? raw.quality : "medium";
  const condition: PhysicsCondition =
    raw.physicsCondition === "bra" || raw.physicsCondition === "sports" || raw.physicsCondition === "bikini"
      ? raw.physicsCondition
      : "none";
  const adultConfirmed = raw.adultConfirmed === true;
  // Earlier builds defaulted both tuning sliders to 1.0; move untouched old
  // profiles to the livelier defaults while keeping explicit choices.
  const oldDefaults = raw.physicsSoftness === 1.0 && raw.physicsDamping === 1.0;
  const softness = oldDefaults ? DEFAULT_SETTINGS.physicsSoftness : raw.physicsSoftness;
  const damping = oldDefaults ? DEFAULT_SETTINGS.physicsDamping : raw.physicsDamping;
  return {
    tableMode,
    quality,
    sound: raw.sound !== false,
    haptics: raw.haptics !== false,
    avatarAnimations: raw.avatarAnimations !== false,
    avatarVoice: raw.avatarVoice !== false,
    voiceCaptions: raw.voiceCaptions !== false,
    voiceVolume: clamp(raw.voiceVolume, 0, 1, DEFAULT_SETTINGS.voiceVolume),
    reactionFrequency:
      raw.reactionFrequency === "low" || raw.reactionFrequency === "high"
        ? raw.reactionFrequency
        : "normal",
    ambientSounds: raw.ambientSounds !== false,
    reducedMotion: raw.reducedMotion === true,
    adultConfirmed,
    // Physics can never be on unless the adult confirmation is also stored.
    adultPhysics: adultConfirmed && raw.adultPhysics === true,
    physicsCondition: condition,
    physicsSoftness: clamp(softness, 1.0, 2.0, DEFAULT_SETTINGS.physicsSoftness),
    physicsDamping: clamp(damping, 0.25, 1.0, DEFAULT_SETTINGS.physicsDamping),
  };
}

export function saveSettings(settings: LocalSettings): void {
  writeJson(KEYS.settings, settings);
}

export function loadSavedOutfits(): SavedOutfit[] {
  const raw = readJson<unknown>(KEYS.outfits);
  if (!Array.isArray(raw)) return [];
  const out: SavedOutfit[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.id !== "string" || typeof record.label !== "string" || !record.outfit) continue;
    const normalized = normalizeAvatarConfig({
      ...DEFAULT_AVATAR,
      model: typeof record.model === "string" ? record.model : DEFAULT_AVATAR.model,
      outfit: record.outfit,
    });
    out.push({
      id: record.id.slice(0, 64),
      label: record.label.slice(0, 32),
      outfit: normalized.outfit!,
      model: normalized.model,
      savedAt: typeof record.savedAt === "number" ? record.savedAt : Date.now(),
    });
    if (out.length >= 8) break;
  }
  return out;
}

export function saveCharacterOutfit(
  label: string,
  outfit: AvatarOutfitConfig,
  now = Date.now(),
  model = DEFAULT_AVATAR.model,
): SavedOutfit[] {
  const existing = loadSavedOutfits();
  const clean = label.trim().slice(0, 32) || `Outfit ${existing.length + 1}`;
  const normalized = normalizeAvatarConfig({ ...DEFAULT_AVATAR, model, outfit });
  const entry: SavedOutfit = {
    id: randomId("outfit_"),
    label: clean,
    outfit: normalized.outfit!,
    model: normalized.model,
    savedAt: now,
  };
  const next = [entry, ...existing].slice(0, 8);
  writeJson(KEYS.outfits, next);
  return next;
}

export function deleteSavedOutfit(id: string): SavedOutfit[] {
  const next = loadSavedOutfits().filter((entry) => entry.id !== id);
  writeJson(KEYS.outfits, next);
  return next;
}

export function normalizeRoomInput(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

export function saveSession(session: SavedSession): void {
  writeJson(`${KEYS.sessionPrefix}${session.roomCode}`, session);
}

export function loadSession(roomCode: string): SavedSession | null {
  const raw = readJson<Partial<SavedSession>>(`${KEYS.sessionPrefix}${roomCode}`);
  if (!raw || typeof raw.playerId !== "string" || typeof raw.resumeKey !== "string") return null;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(raw.playerId) || raw.resumeKey.length < 16) return null;
  return {
    roomCode,
    playerId: raw.playerId,
    resumeKey: raw.resumeKey,
    reconnectionToken: typeof raw.reconnectionToken === "string" ? raw.reconnectionToken : undefined,
    name: typeof raw.name === "string" ? sanitizeName(raw.name) : "Guest",
    avatar: normalizeAvatarConfig(raw.avatar),
    savedAt: typeof raw.savedAt === "number" ? raw.savedAt : 0,
  };
}

export function clearSession(roomCode: string): void {
  remove(`${KEYS.sessionPrefix}${roomCode}`);
}

/** Clamp for the lobby's next-hand delay input. */
export function clampNextHandSeconds(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return 12;
  return Math.min(NEXT_HAND_MAX_SECONDS, Math.max(NEXT_HAND_MIN_SECONDS, Math.round(n)));
}

export { DEFAULT_TURN_SECONDS };
