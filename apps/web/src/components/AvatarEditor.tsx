"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_AVATAR, type AvatarClipId } from "@maju-ng/avatar-system";
import { sendProfile } from "@/lib/connection";
import { useGameStore } from "@/lib/store";
import { useUiStore } from "@/lib/uiStore";
import { AvatarOptions } from "./AvatarOptions";
import { TopBar } from "./TopBar";

export function AvatarEditor({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const setAvatar = useGameStore((state) => state.setAvatar);
  const settings = useGameStore((state) => state.settings);
  const openSheet = useUiStore((state) => state.openSheet);
  const [clip, setClip] = useState<AvatarClipId>("idle");
  const resetTimer = useRef<number | null>(null);

  const physicsOn = settings.adultConfirmed && settings.adultPhysics && !settings.reducedMotion;

  useEffect(
    () => () => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    },
    [],
  );

  function previewClip(next: AvatarClipId) {
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    setClip(next);
    if (next === "react" || next === "win") {
      resetTimer.current = window.setTimeout(() => setClip("idle"), next === "win" ? 1700 : 1300);
    }
  }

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

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5" role="group" aria-label="Preview motion">
            <span className="pr-1 text-xs text-muted">Motion</span>
            {(
              [
                { id: "idle", label: "Idle" },
                { id: "react", label: "React" },
                { id: "win", label: "Win" },
              ] as Array<{ id: AvatarClipId; label: string }>
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                className="chip !min-h-8 !px-2.5"
                aria-pressed={clip === option.id}
                onClick={() => previewClip(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted">
            <span>{physicsOn ? "Live preview with local outfit and soft-body motion" : "Live preview"}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm !min-h-8 !px-2"
              onClick={() => openSheet("settings")}
            >
              Physics settings
            </button>
          </div>
        </div>
        {!physicsOn ? (
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Avatar physics (18+) is off. Turn it on in Settings to preview light clothing, bra, sports bra and
            bikini outfits with soft-body motion here.
          </p>
        ) : null}

        <AvatarOptions clip={clip} />

        <button type="button" className="btn btn-ghost btn-sm mt-8 -ml-2" onClick={() => setAvatar(DEFAULT_AVATAR)}>
          Reset to default
        </button>
      </main>
    </div>
  );
}
