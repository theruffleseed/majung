"use client";

import { create } from "zustand";
import { DEFAULT_AVATAR, normalizeAvatarConfig } from "@maju-ng/avatar-system";
import type {
  ChatMessage,
  GameSnapshot,
  LobbyView,
  ReactionMessage,
  Seat,
} from "@maju-ng/shared-types";
import {
  DEFAULT_SETTINGS,
  loadPlayerId,
  loadProfile,
  loadSettings,
  saveProfile,
  saveSettings,
  type LocalSettings,
  type Profile,
} from "./storage";

export type ConnectionStatus = "idle" | "connecting" | "connected" | "reconnecting" | "disconnected";

export interface ToastError {
  code?: string;
  message: string;
  requestId?: string;
  at: number;
}

export interface GameStore {
  hydrated: boolean;
  profile: Profile;
  playerId: string;
  settings: LocalSettings;

  status: ConnectionStatus;
  room: LobbyView | null;
  seat: Seat | null;
  isHost: boolean;
  resumeKey: string | null;
  snapshot: GameSnapshot | null;
  chats: ChatMessage[];
  reactions: ReactionMessage[];
  lastError: ToastError | null;
  /** serverNow - clientNow in milliseconds. */
  clockOffset: number;

  hydrate: () => void;
  setName: (name: string) => void;
  setAvatarField: <K extends keyof Profile["avatar"]>(key: K, value: Profile["avatar"][K]) => void;
  setAvatar: (avatar: Profile["avatar"]) => void;
  updateSetting: <K extends keyof LocalSettings>(key: K, value: LocalSettings[K]) => void;
  clearError: () => void;
}

export const useGameStore = create<GameStore>((set, get) => ({
  hydrated: false,
  profile: { name: "", avatar: DEFAULT_AVATAR },
  playerId: "",
  settings: DEFAULT_SETTINGS,

  status: "idle",
  room: null,
  seat: null,
  isHost: false,
  resumeKey: null,
  snapshot: null,
  chats: [],
  reactions: [],
  lastError: null,
  clockOffset: 0,

  hydrate: () => {
    if (get().hydrated) return;
    const profile = loadProfile();
    const settings = loadSettings();
    const playerId = loadPlayerId();
    set({ hydrated: true, profile, settings, playerId });
  },

  setName: (name) => {
    const profile = { ...get().profile, name };
    set({ profile });
    if (get().hydrated) saveProfile(profile);
  },

  setAvatarField: (key, value) => {
    const current = get().profile.avatar;
    const draft: Record<string, unknown> = { ...current, [key]: value };
    if (key === "skin") {
      draft.appearance = { ...(current.appearance ?? {}), skinTone: value, preset: "custom" };
    } else if (key === "hairColor") {
      draft.hair = { ...(current.hair ?? {}), color: value };
    } else if (key === "topColor" || key === "bottomColor" || key === "accentColor") {
      draft.outfit = { ...(current.outfit ?? {}), [key]: value };
    }
    const profile = { ...get().profile, avatar: normalizeAvatarConfig(draft) };
    set({ profile });
    if (get().hydrated) saveProfile(profile);
  },

  setAvatar: (avatar) => {
    const profile = { ...get().profile, avatar: normalizeAvatarConfig(avatar) };
    set({ profile });
    if (get().hydrated) saveProfile(profile);
  },

  updateSetting: (key, value) => {
    const current = get().settings;
    let next: LocalSettings = { ...current, [key]: value };
    // Turning off the adult confirmation must also switch the physics layer off.
    if (key === "adultConfirmed" && value === false) next = { ...next, adultPhysics: false };
    if (key === "adultPhysics" && value === true && !next.adultConfirmed) next = { ...next, adultConfirmed: true };
    set({ settings: next });
    if (get().hydrated) saveSettings(next);
  },

  clearError: () => set({ lastError: null }),
}));
