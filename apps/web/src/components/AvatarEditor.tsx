"use client";

import { useRouter } from "next/navigation";
import { DEFAULT_AVATAR } from "@maju-ng/avatar-system";
import { sendProfile } from "@/lib/connection";
import { useGameStore } from "@/lib/store";
import { AvatarOptions } from "./AvatarOptions";
import { TopBar } from "./TopBar";

export function AvatarEditor({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const setAvatar = useGameStore((state) => state.setAvatar);

  function finish() {
    // If the player opened the editor from a room lobby, push the new look to the table.
    if (nextPath.startsWith("/room/")) {
      const state = useGameStore.getState();
      if (state.room && state.status === "connected") {
        sendProfile(state.profile);
      }
    }
    router.push(nextPath);
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16 pt-2">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-3xl font-semibold tracking-tight">Avatar</h1>
          <button type="button" className="btn btn-primary" onClick={finish}>
            Done
          </button>
        </div>

        <AvatarOptions />

        <button type="button" className="btn btn-ghost btn-sm mt-8 -ml-2" onClick={() => setAvatar(DEFAULT_AVATAR)}>
          Reset to default
        </button>
      </main>
    </div>
  );
}
