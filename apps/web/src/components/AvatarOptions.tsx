"use client";

import {
  AVATAR_MODELS,
  AVATAR_PERSONALITIES,
  avatarModel,
  type AvatarClipId,
} from "@maju-ng/avatar-system";
import { useGameStore } from "@/lib/store";
import { OUTFIT_STYLES, outfitStyleForCondition } from "@/lib/outfits";
import { LiveAvatarPreview } from "./LiveAvatarPreview";

/**
 * Avatar preview plus character picker. Shared by the full avatar page and the
 * in-lobby avatar sheet so both edit the same store state.
 */
export function AvatarOptions({ compact = false, clip = "idle" }: { compact?: boolean; clip?: AvatarClipId }) {
  const avatar = useGameStore((state) => state.profile.avatar);
  const setAvatarField = useGameStore((state) => state.setAvatarField);
  const settings = useGameStore((state) => state.settings);
  const updateSetting = useGameStore((state) => state.updateSetting);
  const physicsOn = settings.adultConfirmed && settings.adultPhysics && !settings.reducedMotion;
  const activeOutfit = outfitStyleForCondition(settings.physicsCondition);
  const activeModel = avatarModel(avatar.model).id;
  const activePersonality = avatar.personality ?? "playful";
  const personalityInfo = AVATAR_PERSONALITIES.find((entry) => entry.id === activePersonality) ?? AVATAR_PERSONALITIES[0]!;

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
          <p className="text-xs text-muted">Choose a character.</p>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {AVATAR_MODELS.map((model) => {
            const active = activeModel === model.id;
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
                  {model.thumbnail ? (
                    <img
                      src={model.thumbnail}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </span>
                <span className="mt-1 block truncate text-[11px] font-medium text-ink">{model.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="mt-6" aria-labelledby="personality-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="personality-heading" className="text-sm font-medium text-ink">
            Personality
          </h2>
          <p className="text-xs text-muted">Reaction style and voice delivery.</p>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {AVATAR_PERSONALITIES.map((personality) => {
            const active = activePersonality === personality.id;
            return (
              <button
                key={personality.id}
                type="button"
                aria-pressed={active}
                aria-label={`${personality.label} personality`}
                onClick={() => setAvatarField("personality", personality.id)}
                className={`rounded-xl border px-2 py-2 text-sm font-medium transition-colors ${
                  active ? "border-[#1f5a52] bg-[#1f5a52] text-white" : "border-line bg-surface text-ink hover:border-[#8c8473]"
                }`}
              >
                {personality.label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted">{personalityInfo.description}</p>
      </section>
    </>
  );
}
