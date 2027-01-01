"use client";

import { DEFAULT_AVATAR } from "@maju-ng/avatar-system";
import { sendProfile } from "@/lib/connection";
import { useGameStore } from "@/lib/store";
import { sheetOpen, useUiStore } from "@/lib/uiStore";
import { AvatarOptions } from "./AvatarOptions";
import { Sheet } from "./Sheet";

/**
 * In-room avatar editor. Keeping the editor in a sheet keeps the socket and
 * lobby seat alive while a player changes their look.
 */
export function AvatarSheet() {
  const open = useUiStore((state) => sheetOpen(state.sheet, "avatar"));
  const closeSheet = useUiStore((state) => state.closeSheet);
  const setAvatar = useGameStore((state) => state.setAvatar);

  function close() {
    const state = useGameStore.getState();
    if (state.room && state.status === "connected") sendProfile(state.profile);
    closeSheet();
  }

  return (
    <Sheet open={open} title="Avatar" onClose={close}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted">Changes are saved on this device.</p>
        <button type="button" className="btn btn-primary btn-sm" onClick={close}>
          Done
        </button>
      </div>
      <AvatarOptions compact />
      <button type="button" className="btn btn-ghost btn-sm mt-6 -ml-2" onClick={() => setAvatar(DEFAULT_AVATAR)}>
        Reset to default
      </button>
    </Sheet>
  );
}
