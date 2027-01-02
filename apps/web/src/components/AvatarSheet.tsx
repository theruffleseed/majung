"use client";

import { normalizeAvatarConfig } from "@maju-ng/avatar-system";
import { sendProfile } from "@/lib/connection";
import { useGameStore } from "@/lib/store";
import { sheetOpen, useUiStore } from "@/lib/uiStore";
import { CharacterStudio } from "./CharacterStudio";
import { Sheet } from "./Sheet";

/**
 * In-room character editor. The studio works on a local draft and only writes
 * (and broadcasts) the profile when the player confirms Save, keeping the room
 * socket and seat alive while editing.
 */
export function AvatarSheet() {
  const open = useUiStore((state) => sheetOpen(state.sheet, "avatar"));
  const closeSheet = useUiStore((state) => state.closeSheet);
  const profile = useGameStore((state) => state.profile);
  const setAvatar = useGameStore((state) => state.setAvatar);

  function close() {
    closeSheet();
  }

  function save(avatar: Parameters<typeof setAvatar>[0]) {
    const normalized = normalizeAvatarConfig(avatar);
    setAvatar(normalized);
    const state = useGameStore.getState();
    if (state.room && state.status === "connected") {
      sendProfile({ ...state.profile, avatar: normalized });
    }
    closeSheet();
  }

  return (
    <Sheet open={open} title="Character Studio" onClose={close} variant="page">
      <p className="mb-3 text-sm text-muted">Changes preview live. Save to update your seat for everyone in the room.</p>
      <CharacterStudio initial={profile.avatar} onSave={save} onCancel={close} embedded />
    </Sheet>
  );
}
