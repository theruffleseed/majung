"use client";

import { create } from "zustand";

export type SheetId = "settings" | "rules" | "chat" | "avatar" | null;

/** True when the given sheet is the one currently open. */
export function sheetOpen(current: SheetId, wanted: Exclude<SheetId, null>): boolean {
  return current === wanted;
}

interface UiStore {
  sheet: SheetId;
  openSheet: (sheet: SheetId) => void;
  closeSheet: () => void;
}

export const useUiStore = create<UiStore>((set) => ({
  sheet: null,
  openSheet: (sheet) => set({ sheet }),
  closeSheet: () => set({ sheet: null }),
}));
