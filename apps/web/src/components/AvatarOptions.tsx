"use client";

import type { ReactNode } from "react";
import {
  ACCENT_COLORS,
  ACCESSORIES,
  AVATAR_MODELS,
  BODY_PRESETS,
  BOTTOM_COLORS,
  HAIR_COLORS,
  HAIR_STYLES,
  HATS,
  PROCEDURAL_MODEL_ID,
  SKIN_TONES,
  TOP_COLORS,
  avatarModel,
  type ColorOption,
} from "@maju-ng/avatar-system";
import type { AvatarConfig } from "@maju-ng/shared-types";
import type { AvatarClipId } from "@maju-ng/avatar-system";
import { useGameStore } from "@/lib/store";
import { OUTFIT_STYLES, outfitStyleForCondition } from "@/lib/outfits";
import { AvatarPreview } from "./AvatarPreview";
import { LiveAvatarPreview } from "./LiveAvatarPreview";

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

/**
 * Avatar preview plus every appearance control. Shared by the full avatar page
 * and the in-lobby avatar sheet so both edit the same store state.
 */
export function AvatarOptions({ compact = false, clip = "idle" }: { compact?: boolean; clip?: AvatarClipId }) {
  const avatar = useGameStore((state) => state.profile.avatar);
  const setAvatarField = useGameStore((state) => state.setAvatarField);
  const settings = useGameStore((state) => state.settings);
  const updateSetting = useGameStore((state) => state.updateSetting);
  const physicsOn = settings.adultConfirmed && settings.adultPhysics && !settings.reducedMotion;
  const activeOutfit = outfitStyleForCondition(settings.physicsCondition);

  function set<K extends keyof AvatarConfig>(key: K, value: AvatarConfig[K]) {
    setAvatarField(key, value);
  }

  return (
    <>
      <div className={compact ? "" : "mt-6"}>
        <LiveAvatarPreview avatar={avatar} clip={clip} height={compact ? 232 : 340} />
      </div>

      {physicsOn ? (
        <section className="mt-4" aria-labelledby="clothing-preview-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="clothing-preview-heading" className="text-sm font-medium text-ink">
              Clothing preview
            </h2>
            <p className="text-xs text-muted">Local to this device</p>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Clothing style">
            {OUTFIT_STYLES.map((option) => (
              <button
                key={option.id}
                type="button"
                className="chip !min-h-8 !px-2.5"
                aria-pressed={activeOutfit === option.id}
                onClick={() => updateSetting("physicsCondition", option.condition)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-6" aria-labelledby="character-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="character-heading" className="text-sm font-medium text-ink">
            Character
          </h2>
          <p className="text-xs text-muted">Lifelike presets, or Custom for full styling.</p>
        </div>
        <div className={`mt-2 grid gap-2 ${compact ? "grid-cols-3" : "grid-cols-3 sm:grid-cols-5"}`}>
          {AVATAR_MODELS.map((model) => {
            const active = (avatar.model ?? "Female_Adult_08") === model.id;
            return (
              <button
                key={model.id}
                type="button"
                aria-pressed={active}
                aria-label={`${model.label} avatar`}
                onClick={() => setAvatarField("model", model.id)}
                className={`rounded-xl border bg-[#e8e1d1] p-1.5 text-center transition-colors ${
                  active ? "border-[#1f5a52] ring-2 ring-[#1f5a52]" : "border-line hover:border-[#8c8473]"
                }`}
              >
                <span className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-[#ded7c7]">
                  {model.realistic && model.thumbnail ? (
                    <img
                      src={model.thumbnail}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <AvatarPreview avatar={{ ...avatar, model: PROCEDURAL_MODEL_ID }} height={compact ? 70 : 80} />
                  )}
                </span>
                <span className="mt-1 block truncate text-[11px] font-medium text-ink">{model.label}</span>
              </button>
            );
          })}
        </div>
        {avatarModel(avatar.model).realistic ? (
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Lifelike characters are ready-made looks. Choose Custom to edit body, skin, hair, clothes and accessories.
          </p>
        ) : null}
      </section>

      {avatarModel(avatar.model).realistic ? null : (
      <div className={`grid gap-x-10 ${compact ? "mt-5 gap-y-5" : "mt-8 gap-y-6 sm:grid-cols-2"}`}>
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
      )}
    </>
  );
}
