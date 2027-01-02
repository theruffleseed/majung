"use client";

import { useRouter } from "next/navigation";
import { normalizeAvatarConfig } from "@maju-ng/avatar-system";
import { sendProfile } from "@/lib/connection";
import { useGameStore } from "@/lib/store";
import { CharacterStudio } from "./CharacterStudio";
import { TopBar } from "./TopBar";

export function AvatarEditor({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const profile = useGameStore((state) => state.profile);
  const setAvatar = useGameStore((state) => state.setAvatar);

  function finish(avatar = profile.avatar) {
    // If the player opened the studio from a room lobby, push the new look to the table.
    if (nextPath.startsWith("/room/")) {
      const state = useGameStore.getState();
      if (state.room && state.status === "connected") {
        sendProfile({ ...state.profile, avatar: normalizeAvatarConfig(avatar) });
      }
    }
    router.push(nextPath);
  }

  function save(avatar: Parameters<typeof setAvatar>[0]) {
    const normalized = normalizeAvatarConfig(avatar);
    setAvatar(normalized);
    finish(normalized);
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-2 sm:px-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-felt">Character Studio</p>
            <h1 className="mt-0.5 text-3xl font-semibold tracking-tight">Build your character</h1>
            <p className="mt-1 text-sm text-muted">
              Customise body, skin, hair, outfit and accessories. Changes preview live and save when you confirm.
            </p>
          </div>
        </div>

        <div className="mt-4">
          <CharacterStudio initial={profile.avatar} onSave={save} onCancel={() => finish()} />
        </div>
      </main>
    </div>
  );
}
