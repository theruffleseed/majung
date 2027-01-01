"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import {
  ACCENT_COLORS,
  ACCESSORIES,
  BODY_PRESETS,
  BOTTOM_COLORS,
  DEFAULT_AVATAR,
  HAIR_COLORS,
  HAIR_STYLES,
  HATS,
  SKIN_TONES,
  TOP_COLORS,
  type ColorOption,
} from "@maju-ng/avatar-system";
import type { AvatarConfig } from "@maju-ng/shared-types";
import { sendProfile } from "@/lib/connection";
import { useGameStore } from "@/lib/store";
import { AvatarPreview } from "./AvatarPreview";
import { TopBar } from "./TopBar";

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-sm font-medium text-ink">{title}</h2>
      <div className="mt-2 flex flex-wrap items-center gap-2">{children}</div>
    </section>
  );
}

function Swatches({
  options,
  value,
  onPick,
}: {
  options: ColorOption[];
  value: string;
  onPick: (id: string) => void;
}) {
  return (
    <>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="swatch"
          style={{ background: option.hex }}
          aria-label={option.label}
          aria-pressed={value === option.id}
          title={option.label}
          onClick={() => onPick(option.id)}
        />
      ))}
    </>
  );
}

function Choices({
  options,
  value,
  onPick,
}: {
  options: ReadonlyArray<{ id: string; label: string }>;
  value: string;
  onPick: (id: string) => void;
}) {
  return (
    <>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="chip"
          aria-pressed={value === option.id}
          onClick={() => onPick(option.id)}
        >
          {option.label}
        </button>
      ))}
    </>
  );
}

export function AvatarEditor({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const avatar = useGameStore((state) => state.profile.avatar);
  const setAvatarField = useGameStore((state) => state.setAvatarField);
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

  function set<K extends keyof AvatarConfig>(key: K, value: AvatarConfig[K]) {
    setAvatarField(key, value);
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

        <div className="mt-6 flex justify-center rounded-2xl border border-line bg-[#e8e1d1] py-6">
          <AvatarPreview avatar={avatar} height={232} />
        </div>

        <div className="mt-8 grid gap-x-10 gap-y-6 sm:grid-cols-2">
          <Group title="Body">
            <Choices
              options={BODY_PRESETS.map((preset) => ({ id: preset.id, label: preset.label }))}
              value={avatar.body}
              onPick={(id) => set("body", id)}
            />
          </Group>
          <Group title="Hat">
            <Choices options={HATS} value={avatar.hat} onPick={(id) => set("hat", id as AvatarConfig["hat"])} />
          </Group>
          <Group title="Skin">
            <Swatches options={SKIN_TONES} value={avatar.skin} onPick={(id) => set("skin", id)} />
          </Group>
          {avatar.hat !== "hijab" ? (
            <>
              <Group title="Hair">
                <Choices options={HAIR_STYLES} value={avatar.hairStyle} onPick={(id) => set("hairStyle", id)} />
              </Group>
              <Group title="Hair colour">
                <Swatches options={HAIR_COLORS} value={avatar.hairColor} onPick={(id) => set("hairColor", id)} />
              </Group>
            </>
          ) : null}
          <Group title="Top">
            <Swatches options={TOP_COLORS} value={avatar.topColor} onPick={(id) => set("topColor", id)} />
          </Group>
          <Group title="Bottoms">
            <Swatches options={BOTTOM_COLORS} value={avatar.bottomColor} onPick={(id) => set("bottomColor", id)} />
          </Group>
          <Group title="Accent">
            <Swatches options={ACCENT_COLORS} value={avatar.accentColor} onPick={(id) => set("accentColor", id)} />
          </Group>
          <Group title="Accessory">
            <Choices
              options={ACCESSORIES}
              value={avatar.accessory}
              onPick={(id) => set("accessory", id as AvatarConfig["accessory"])}
            />
          </Group>
        </div>

        <button type="button" className="btn btn-ghost btn-sm mt-8 -ml-2" onClick={() => setAvatar(DEFAULT_AVATAR)}>
          Reset to default
        </button>
      </main>
    </div>
  );
}
