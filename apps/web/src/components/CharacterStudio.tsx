"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Seat } from "@maju-ng/shared-types";
import type { AvatarConfig, AvatarOutfitConfig } from "@maju-ng/shared-types";
import {
  ACCENT_COLORS,
  APPEARANCE_PRESETS,
  AVATAR_MODELS,
  AVATAR_PERSONALITIES,
  BODY_PARAM_KEYS,
  BODY_PARAM_LABELS,
  BODY_PRESETS,
  BOTTOM_COLORS,
  CHARACTER_ACCESSORIES,
  CHARACTER_PRESETS,
  EYE_COLORS,
  HAIR_COLORS,
  HAIR_HIGHLIGHTS,
  HAIR_STYLE_CAPABILITY,
  LIP_COLORS,
  OUTFIT_BOTTOMS,
  OUTFIT_CATEGORIES,
  OUTFIT_COLOR_PRESETS,
  OUTFIT_TOPS,
  SECONDARY_COLORS,
  SKIN_TONES,
  SKIN_UNDERTONES,
  TOP_COLORS,
  avatarModel,
  avatarOutfit,
  bodyPreset,
  characterPresetsForModel,
  normalizeAvatarConfig,
  outfitOptionsForModel,
  randomiseAvatarConfig,
  resolveBodyParams,
  type AvatarClipId,
  type BodyPreset,
} from "@maju-ng/avatar-system";
import { deleteSavedOutfit, loadSavedOutfits, saveCharacterOutfit, type SavedOutfit } from "@/lib/storage";
import type { AvatarExpressionId } from "@/lib/avatarAnimations";
import type { AvatarGestureId } from "@/lib/avatarAnimations";
import type { AvatarPerformanceCue } from "@/lib/avatarReactions";
import type { AvatarCameraView, AvatarCameraViewName } from "./AvatarPreview3D";
import { LiveAvatarPreview } from "./LiveAvatarPreview";

export type StudioCategory =
  | "body"
  | "face"
  | "skin"
  | "hair"
  | "clothing"
  | "swimwear"
  | "underwear"
  | "accessories"
  | "personality";

const CATEGORIES: Array<{ id: StudioCategory; label: string; short: string }> = [
  { id: "body", label: "Body", short: "Body" },
  { id: "face", label: "Face", short: "Face" },
  { id: "skin", label: "Skin", short: "Skin" },
  { id: "hair", label: "Hair", short: "Hair" },
  { id: "clothing", label: "Clothing", short: "Clothing" },
  { id: "swimwear", label: "Swimwear", short: "Swim" },
  { id: "underwear", label: "Underwear", short: "Underwear" },
  { id: "accessories", label: "Accessories", short: "Extras" },
  { id: "personality", label: "Personality", short: "Vibe" },
];

type StudioMotion = "idle" | "react" | "win" | "dance" | "pout" | "happy" | "shocked" | "angry" | "laughing";

const MOTION_OPTIONS: Array<{ id: StudioMotion; label: string }> = [
  { id: "idle", label: "Idle" },
  { id: "react", label: "React" },
  { id: "win", label: "Win" },
  { id: "dance", label: "Dance" },
  { id: "pout", label: "Pout" },
];

const STUDIO_MOTION: Record<
  Exclude<StudioMotion, "idle" | "react" | "win">,
  { expression: AvatarExpressionId; gesture: AvatarGestureId; clip: AvatarClipId; durationMs: number; energy: number }
> = {
  dance: { expression: "laughing", gesture: "happy_dance", clip: "discard", durationMs: 2400, energy: 1.15 },
  pout: { expression: "pouting", gesture: "stomp", clip: "lose", durationMs: 1800, energy: 0.95 },
  happy: { expression: "happy", gesture: "none", clip: "idle", durationMs: 2200, energy: 0 },
  shocked: { expression: "shocked", gesture: "none", clip: "idle", durationMs: 2200, energy: 0 },
  angry: { expression: "angry", gesture: "none", clip: "idle", durationMs: 2200, energy: 0 },
  laughing: { expression: "laughing", gesture: "none", clip: "idle", durationMs: 2200, energy: 0 },
};

function SwatchRow({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: ReadonlyArray<{ id: string; label: string; hex: string }>;
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{legend}</p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={legend}>
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className="swatch"
            style={{ background: option.hex }}
            aria-label={`${legend}: ${option.label}`}
            title={option.label}
            aria-pressed={value === option.id}
            onClick={() => onChange(option.id)}
          />
        ))}
      </div>
    </div>
  );
}

function ChoiceChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ id: T; label: string }>;
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="chip !min-h-9 !px-3"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function StudioDetails({
  title,
  children,
  defaultOpen = true,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <details className="group rounded-xl border border-line bg-surface" open={defaultOpen}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3.5 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
        <span>{title}</span>
        <span className="text-xs text-muted transition-transform group-open:rotate-180">▾</span>
      </summary>
      <div className="border-t border-line px-3.5 py-3">{children}</div>
    </details>
  );
}

export interface CharacterStudioProps {
  initial: AvatarConfig;
  onSave: (avatar: AvatarConfig) => void;
  onCancel: () => void;
  /** Embedded inside an in-room sheet rather than the full page. */
  embedded?: boolean;
}

/**
 * Phase 9 Character Studio: live full-body 3D preview plus structured body,
 * appearance, hair, outfit, accessory and personality customisation.
 */
export function CharacterStudio({ initial, onSave, onCancel, embedded = false }: CharacterStudioProps) {
  const [draft, setDraft] = useState<AvatarConfig>(() => normalizeAvatarConfig(initial));
  const [category, setCategory] = useState<StudioCategory>("body");
  const [controlsOpen, setControlsOpen] = useState(true);
  const [motion, setMotion] = useState<StudioMotion>("idle");
  const [motionNonce, setMotionNonce] = useState(1);
  const [cameraView, setCameraView] = useState<AvatarCameraView>({ name: "front", nonce: 1 });
  const [savedOutfits, setSavedOutfits] = useState<SavedOutfit[]>([]);
  const [outfitName, setOutfitName] = useState("");
  const [outfitView, setOutfitView] = useState<string>(() => normalizeAvatarConfig(initial).outfit?.category ?? "everyday");
  const resetTimer = useRef<number | null>(null);

  useEffect(() => {
    setSavedOutfits(loadSavedOutfits());
  }, []);

  useEffect(
    () => () => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    },
    [],
  );

  // If a preset/randomiser switches category while a clothing tab is open, keep
  // the visible sub-category coherent.
  useEffect(() => {
    if (category === "swimwear") setOutfitView("swimwear");
    else if (category === "underwear") setOutfitView("underwear");
    else if (category === "clothing") {
      setOutfitView((current) => (current === "sportswear" ? "sportswear" : "everyday"));
    }
  }, [category]);

  const model = avatarModel(draft.model);
  const bodyParams = resolveBodyParams(draft);
  const appearance = draft.appearance!;
  const hair = draft.hair!;
  const outfit = draft.outfit!;
  const accessories = draft.accessories ?? [];
  const personality = draft.personality ?? "playful";
  const personalityInfo = AVATAR_PERSONALITIES.find((entry) => entry.id === personality) ?? AVATAR_PERSONALITIES[0]!;
  const bodyPresetEntry = BODY_PRESETS.find((preset) => preset.id === draft.body) ?? null;
  const presets = characterPresetsForModel(draft.model);
  const supportsChest = model.supportsChestCustomisation === true;

  const previewPerformance = useMemo<AvatarPerformanceCue | undefined>(() => {
    if (motion === "idle" || motion === "react" || motion === "win") return undefined;
    const spec = STUDIO_MOTION[motion];
    const now = Date.now();
    return {
      instanceId: `studio-${motion}-${motionNonce}`,
      seat: 0 as Seat,
      kind: "emote_nice",
      priority: 1,
      expression: spec.expression,
      gesture: spec.gesture,
      clip: spec.clip,
      durationMs: spec.durationMs,
      variantIndex: 0,
      energy: spec.energy,
      sourceSeq: motionNonce,
      sourceKey: `studio-${motionNonce}`,
      subtle: false,
      personality,
      startedAt: now,
    };
  }, [motion, motionNonce, personality]);

  const previewClip: AvatarClipId =
    motion === "react" ? "react" : motion === "win" ? "win" : motion === "idle" ? "idle" : previewPerformance?.clip ?? "idle";

  function updateDraft(patch: Partial<AvatarConfig>) {
    setDraft((prev) => normalizeAvatarConfig({ ...prev, ...patch }));
  }

  function updateOutfit(patch: Partial<AvatarOutfitConfig>) {
    setDraft((prev) => {
      const next = { ...prev, outfit: { ...prev.outfit, ...patch } };
      return normalizeAvatarConfig(next);
    });
  }

  function changeAppearance(patch: Partial<NonNullable<AvatarConfig["appearance"]>>, markCustom = true) {
    setDraft((prev) =>
      normalizeAvatarConfig({
        ...prev,
        appearance: { ...prev.appearance, ...patch, ...(markCustom ? { preset: "custom" } : {}) },
      }),
    );
  }

  function applyAppearancePreset(id: string) {
    const preset = APPEARANCE_PRESETS.find((entry) => entry.id === id);
    if (!preset) return;
    setDraft((prev) =>
      normalizeAvatarConfig({
        ...prev,
        appearance: {
          preset: preset.id,
          skinTone: preset.skinTone,
          undertone: preset.undertone,
          eyeColor: preset.eyeColor,
          lipColor: preset.lipColor,
        },
        hair: { ...prev.hair!, color: preset.hairColor },
      }),
    );
  }

  function applyBodyPreset(preset: BodyPreset) {
    updateDraft({ body: preset.id, bodyParams: { ...preset.params } });
  }

  function setBodyParam(key: keyof typeof bodyParams, value: number) {
    updateDraft({ body: "custom", bodyParams: { ...bodyParams, [key]: value } });
  }

  function applyPreset(presetId: string) {
    const preset = CHARACTER_PRESETS.find((entry) => entry.id === presetId);
    if (!preset) return;
    setDraft((prev) => normalizeAvatarConfig({ ...prev, ...preset.raw, model: preset.model }));
    const nextCategory = (preset.raw.outfit as AvatarOutfitConfig | undefined)?.category;
    if (nextCategory) setOutfitView(nextCategory);
  }

  function randomise(mode: "all" | "appearance" | "hair" | "outfit") {
    setDraft((prev) => randomiseAvatarConfig(prev, mode));
    if (mode === "outfit" || mode === "all") {
      const next = randomiseAvatarConfig(draft, mode);
      if (next.outfit?.category) setOutfitView(next.outfit.category);
    }
  }

  function resetDraft() {
    setDraft(normalizeAvatarConfig(initial));
    setMotion("idle");
    setCategory("body");
  }

  function selectModel(modelId: string) {
    if (modelId === draft.model) return;
    // Preserve appearance/body but let normalisation choose compatible defaults
    // for any model-specific garment option.
    setDraft((prev) =>
      normalizeAvatarConfig({
        ...prev,
        model: modelId,
        accessories: prev.accessories ?? [],
      }),
    );
  }

  function toggleAccessory(id: string) {
    setDraft((prev) => {
      const current = prev.accessories ?? [];
      const exists = current.includes(id);
      if (exists) {
        const next = current.filter((item) => item !== id);
        return normalizeAvatarConfig({ ...prev, accessories: next });
      }
      const hatSlots = new Set(["cap", "songkok", "kain"]);
      const cleared = hatSlots.has(id) ? current.filter((item) => !hatSlots.has(item)) : current;
      return normalizeAvatarConfig({ ...prev, accessories: [...cleared, id] });
    });
  }

  function previewMotion(next: StudioMotion) {
    if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    setMotion(next);
    setMotionNonce((value) => value + 1);
    if (next !== "idle") {
      const duration = next === "dance" ? 2500 : next === "pout" ? 1900 : next === "win" ? 1700 : next === "react" ? 1400 : 2100;
      resetTimer.current = window.setTimeout(() => {
        resetTimer.current = null;
        setMotion("idle");
      }, duration);
    }
  }

  function lookAt(view: AvatarCameraViewName) {
    setCameraView((prev) => ({ name: view, nonce: prev.nonce + 1 }));
  }

  function saveOutfit() {
    const label = outfitName.trim() || `${outfit.category === "everyday" ? "Everyday" : outfit.category} look ${savedOutfits.length + 1}`;
    setSavedOutfits(saveCharacterOutfit(label, outfit, Date.now(), draft.model));
    setOutfitName("");
  }

  function applySavedOutfit(saved: SavedOutfit) {
    setDraft((prev) => normalizeAvatarConfig(avatarOutfit(prev, saved.outfit)));
    setOutfitView(saved.outfit.category);
  }

  const viewCategory =
    category === "swimwear" ? "swimwear" : category === "underwear" ? "underwear" : outfitView === "sportswear" ? "sportswear" : "everyday";
  const categoryOptions = OUTFIT_CATEGORIES.filter((item) =>
    category === "clothing" ? item.id === "everyday" || item.id === "sportswear" : item.id === viewCategory,
  );
  const tops = outfitOptionsForModel(viewCategory, draft.model, "top");
  const selectedTop = tops.find((option) => option.id === outfit.top) ?? tops[0];
  const bottoms = selectedTop?.complete ? OUTFIT_BOTTOMS.filter((option) => option.id === "none") : outfitOptionsForModel(viewCategory, draft.model, "bottom");
  const selectedBottom = bottoms.find((option) => option.id === outfit.bottom) ?? bottoms.find((option) => option.id !== "none") ?? bottoms[0];

  const panelVisible = controlsOpen || !embedded;

  return (
    <div className="w-full">
      {/* Studio action bar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className="btn btn-secondary btn-sm !min-h-9" onClick={() => randomise("all")}>
            Randomise look
          </button>
          <button type="button" className="btn btn-secondary btn-sm !min-h-9" onClick={() => randomise("outfit")}>
            Random outfit
          </button>
          <button type="button" className="btn btn-secondary btn-sm !min-h-9" onClick={() => randomise("hair")}>
            Random hair
          </button>
          <button type="button" className="btn btn-ghost btn-sm !min-h-9" onClick={resetDraft}>
            Reset
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-secondary btn-sm !min-h-9" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary btn-sm !min-h-9" onClick={() => onSave(normalizeAvatarConfig(draft))}>
            Save character
          </button>
        </div>
      </div>

      <div className={`grid gap-4 ${embedded ? "" : "lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-start"}`}>
        {/* Live full-body preview */}
        <div className={embedded ? "" : "lg:sticky lg:top-4"}>
          <div
            className="relative overflow-hidden rounded-2xl border border-line bg-[#e8e1d1]"
            style={{ height: embedded ? 340 : controlsOpen ? "min(58dvh, 520px)" : "min(72dvh, 640px)" }}
          >
            <LiveAvatarPreview
              key={`${draft.model}-preview`}
              avatar={draft}
              clip={previewClip}
              performance={previewPerformance}
              cameraView={cameraView}
              fill
            />
            <div className="pointer-events-none absolute inset-x-2 top-2 z-30 flex items-center justify-between gap-2">
              <div className="pointer-events-auto flex gap-1 rounded-xl bg-white/80 p-1 shadow-sm backdrop-blur" role="group" aria-label="Camera view">
                {(
                  [
                    { id: "front", label: "Front" },
                    { id: "threeQuarter", label: "¾" },
                    { id: "side", label: "Side" },
                    { id: "back", label: "Rear" },
                  ] as Array<{ id: AvatarCameraViewName; label: string }>
                ).map((view) => (
                  <button
                    key={view.id}
                    type="button"
                    className="chip !min-h-8 !px-2.5 !text-[11px]"
                    aria-pressed={cameraView.name === view.id}
                    onClick={() => lookAt(view.id)}
                  >
                    {view.label}
                  </button>
                ))}
              </div>
              <span className="hidden rounded-full bg-black/45 px-2.5 py-1 text-[10px] text-white sm:inline">Drag · pinch / scroll to zoom</span>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-1 rounded-xl border border-line bg-surface p-1" role="group" aria-label="Preview motion">
            {MOTION_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className="chip !min-h-8 !px-2.5 !text-[11px]"
                aria-pressed={motion === option.id}
                onClick={() => previewMotion(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>
              {model.label} · {model.id}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm !min-h-8 lg:hidden"
              aria-expanded={controlsOpen}
              onClick={() => setControlsOpen((value) => !value)}
            >
              {controlsOpen ? "Collapse controls" : "Customise character"}
            </button>
          </div>
        </div>

        {/* Customisation controls */}
        <div className={`min-w-0 ${panelVisible ? "" : "hidden"}`}>
          <div className="scroll-quiet -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-2" role="tablist" aria-label="Character categories">
            {CATEGORIES.map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={category === entry.id}
                className="chip !min-h-10 flex-none !px-3"
                aria-pressed={category === entry.id}
                onClick={() => setCategory(entry.id)}
              >
                {entry.label}
              </button>
            ))}
          </div>

          <div className="mt-2 space-y-3 rounded-2xl border border-line bg-surface p-3.5 pb-5">
            {category === "body" ? (
              <>
                <StudioDetails title="Starting presets">
                  <div className="grid gap-2 sm:grid-cols-3">
                    {presets.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className="rounded-xl border border-line bg-paper px-2.5 py-2 text-left text-xs transition-colors hover:border-felt"
                        onClick={() => applyPreset(preset.id)}
                      >
                        <span className="block font-semibold text-ink">{preset.label}</span>
                        <span className="mt-0.5 block leading-snug text-muted">{preset.description}</span>
                      </button>
                    ))}
                  </div>
                </StudioDetails>

                <StudioDetails title="Character model">
                  <div className="grid grid-cols-2 gap-2">
                    {AVATAR_MODELS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={draft.model === option.id}
                        aria-label={`${option.label} character`}
                        onClick={() => selectModel(option.id)}
                        className={`rounded-xl border bg-[#e8e1d1] p-1.5 text-center transition-colors ${
                          draft.model === option.id ? "border-[#1f5a52] ring-2 ring-[#1f5a52]" : "border-line hover:border-[#8c8473]"
                        }`}
                      >
                        <span className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-[#ded7c7]">
                          {option.thumbnail ? (
                            <img src={option.thumbnail} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                          ) : null}
                        </span>
                        <span className="mt-1 block truncate text-[11px] font-medium text-ink">{option.label}</span>
                      </button>
                    ))}
                  </div>
                </StudioDetails>

                <StudioDetails title="Body presets">
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" role="group" aria-label="Body presets">
                    {BODY_PRESETS.filter((preset) => !preset.legacy).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className="chip !min-h-10"
                        aria-pressed={draft.body === preset.id}
                        onClick={() => applyBodyPreset(preset)}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  {bodyPresetEntry ? (
                    <p className="mt-2 text-xs text-muted">Current preset: {bodyPresetEntry.label}. Changing a slider switches to custom proportions.</p>
                  ) : (
                    <p className="mt-2 text-xs text-muted">Custom proportions — {Math.round(bodyParams.height * 100)}% height scale.</p>
                  )}
                </StudioDetails>

                <StudioDetails title="Proportions">
                  <div className="space-y-3">
                    {BODY_PARAM_KEYS.filter((key) => supportsChest || !key.startsWith("chest")).map((key) => (
                      <label key={key} className="block">
                        <span className="flex items-center justify-between gap-2 text-sm">
                          <span>{BODY_PARAM_LABELS[key]}</span>
                          <span className="tabular-nums text-xs text-muted">{Math.round(bodyParams[key] * 100)}%</span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.01}
                          value={bodyParams[key]}
                          onChange={(event) => setBodyParam(key, Number(event.target.value))}
                          className="mt-1.5 h-7 w-full accent-[#1f5a52]"
                          aria-label={BODY_PARAM_LABELS[key]}
                        />
                      </label>
                    ))}
                  </div>
                  {!supportsChest ? (
                    <p className="mt-2 text-xs leading-relaxed text-muted">
                      Chest volume, width and projection use the female Rocketbox base mesh; male body shaping focuses on build, shoulders, waist, hips, arms and legs.
                    </p>
                  ) : (
                    <p className="mt-2 text-xs leading-relaxed text-muted">
                      Proportions use smooth continuous-mesh deformation, so the single skinned surface stays seamless while sitting, dancing and reacting.
                    </p>
                  )}
                </StudioDetails>

                <StudioDetails title="Body type labels" defaultOpen={false}>
                  <p className="text-xs leading-relaxed text-muted">
                    {bodyPreset(draft.body).label}: {bodyPreset(draft.body).build} build, shoulder {bodyPreset(draft.body).shoulderWidth.toFixed(2)} m, hip {bodyPreset(draft.body).hipWidth.toFixed(2)} m. The shipped Rocketbox meshes have no authored body blend shapes, so sliders apply procedural rest-pose vertex deformation instead of asset morph targets.
                  </p>
                </StudioDetails>
              </>
            ) : null}

            {category === "face" ? (
              <>
                <StudioDetails title="Face shape & proportions">
                  <p className="text-xs leading-relaxed text-muted">
                    The original high-detail Rocketbox head now renders with its authored face geometry, skin texture and 67 ARKit expression/viseme blendshapes. Permanent facial-shape morphs (jaw, cheekbone, eye spacing, nose bridge or lip shape) are not present in these assets; those sliders remain omitted rather than faking deformation. New authored face blend shapes are required for that feature.
                  </p>
                </StudioDetails>
                <StudioDetails title="Eyes">
                  <SwatchRow legend="Eye colour" options={EYE_COLORS} value={appearance.eyeColor} onChange={(id) => changeAppearance({ eyeColor: id })} />
                </StudioDetails>
                <StudioDetails title="Makeup">
                  <SwatchRow legend="Lips" options={LIP_COLORS} value={appearance.lipColor} onChange={(id) => changeAppearance({ lipColor: id })} />
                  <p className="mt-2 text-xs leading-relaxed text-muted">Lip tints are blended into the photographic head texture while preserving shading and expression shapes.</p>
                </StudioDetails>
                <StudioDetails title="Expression preview">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ["happy", "Happy"],
                        ["shocked", "Shocked"],
                        ["angry", "Angry"],
                        ["pout", "Pout"],
                        ["laughing", "Laugh"],
                      ] as Array<[StudioMotion, string]>
                    ).map(([id, label]) => (
                      <button key={id} type="button" className="chip !min-h-9" aria-pressed={motion === id} onClick={() => previewMotion(id)}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-muted">Expression previews use the existing ARKit shapes and return to idle automatically.</p>
                </StudioDetails>
              </>
            ) : null}

            {category === "skin" ? (
              <>
                <StudioDetails title="Appearance presets">
                  <div className="grid gap-2 sm:grid-cols-2">
                    {APPEARANCE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={appearance.preset === preset.id}
                        onClick={() => applyAppearancePreset(preset.id)}
                        className={`rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                          appearance.preset === preset.id ? "border-[#1f5a52] bg-[#edf4f1]" : "border-line bg-paper hover:border-[#8c8473]"
                        }`}
                      >
                        <span className="block font-semibold text-ink">{preset.label}</span>
                        <span className="mt-0.5 block leading-snug text-muted">{preset.description}</span>
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Appearance styles are starting looks, not rigid classifications; every skin, hair, eye and makeup setting can be customised independently.
                  </p>
                </StudioDetails>
                <StudioDetails title="Skin tone">
                  <SwatchRow
                    legend="Skin tone"
                    options={SKIN_TONES}
                    value={appearance.skinTone}
                    onChange={(id) => changeAppearance({ skinTone: id })}
                  />
                  <div className="mt-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted">Undertone</p>
                    <div className="mt-2">
                      <ChoiceChips
                        label="Undertone"
                        options={SKIN_UNDERTONES.map((entry) => ({ id: entry.id, label: entry.label }))}
                        value={appearance.undertone}
                        onChange={(id) => changeAppearance({ undertone: id })}
                      />
                    </div>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Skin tone re-tints the original high-resolution photographic skin maps channel-wise, preserving shading, pores and normal detail rather than applying a flat overlay.
                  </p>
                </StudioDetails>
              </>
            ) : null}

            {category === "hair" ? (
              <>
                <StudioDetails title="Hair colour">
                  <SwatchRow legend="Hair colour" options={HAIR_COLORS} value={hair.color} onChange={(id) => updateDraft({ hair: { ...hair, color: id } })} />
                </StudioDetails>
                <StudioDetails title="Highlights & two-tone">
                  <SwatchRow
                    legend="Highlights"
                    options={HAIR_HIGHLIGHTS}
                    value={hair.highlights}
                    onChange={(id) => updateDraft({ hair: { ...hair, highlights: id } })}
                  />
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Highlight / two-tone colours blend into brighter hair strands while keeping the original strand texture.
                  </p>
                </StudioDetails>
                <StudioDetails title="Hairstyle geometry">
                  <p className="rounded-lg bg-paper px-3 py-2 text-xs leading-relaxed text-muted">
                    {HAIR_STYLE_CAPABILITY.note}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    Each Rocketbox character now uses its original high-resolution hair geometry, strand texture and alpha hair cards. Recolouring preserves those strand details; additional modular styles require new rigged hair meshes and are intentionally not faked.
                  </p>
                </StudioDetails>
              </>
            ) : null}

            {category === "clothing" || category === "swimwear" || category === "underwear" ? (
              <>
                {category === "underwear" ? (
                  <StudioDetails title="Underwear outfit">
                    <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Underwear style">
                      {[
                        { label: "Bra & panties", top: "bra", bottom: "panties" },
                        { label: "Bralette & boyshorts", top: "bralette", bottom: "boyshorts" },
                        { label: "Camisole & briefs", top: "camisole", bottom: "briefs" },
                        { label: "Vest & briefs", top: "vest", bottom: "briefs" },
                      ].map((entry) => {
                        const active = outfit.category === "underwear" && outfit.top === entry.top && outfit.bottom === entry.bottom;
                        return (
                          <button
                            key={entry.label}
                            type="button"
                            className="chip !min-h-10"
                            aria-pressed={active}
                            onClick={() => updateOutfit({ category: "underwear", top: entry.top, bottom: entry.bottom })}
                          >
                            {entry.label}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm !min-h-9 mt-2"
                      aria-pressed={outfit.category !== "underwear"}
                      onClick={() =>
                        updateOutfit({
                          category: "everyday",
                          top: model.id === "Male_Adult_08" ? "shirt" : "tee",
                          bottom: model.id === "Male_Adult_08" ? "trousers" : "jeans",
                        })
                      }
                    >
                      Cover up with fitted outfit
                    </button>
                    <p className="mt-2 text-xs leading-relaxed text-muted">
                      Bra and panties are drawn as fitted fabric layers over the body texture and follow body proportion changes and
                      animation together with the body. All characters are adults.
                    </p>
                  </StudioDetails>
                ) : null}
                <StudioDetails title="Fitted base outfit">
                  <p className="rounded-lg bg-paper px-3 py-2 text-xs leading-relaxed text-muted">
                    {category === "underwear"
                      ? "Underwear outfit: fitted bra/vest and panties/briefs layered over the adult character's body texture."
                      : `${model.id === "Male_Adult_08" ? "Original fitted shirt and trousers" : "Original fitted T-shirt and jeans"}.`}
                    {" "}The base outfit is part of the original high-quality skinned Rocketbox body mesh, so it follows body proportions and
                    animation with no clipping, detached straps or penetration. Optional underwear uses the fitted body texture layer
                    (bra and panties by default) and follows the same body deformation. Fabric colours below recolour the selected garment maps
                    while preserving weave, stitching and crease detail.
                  </p>
                </StudioDetails>
                <StudioDetails title="Fabric colours">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <SwatchRow legend="Top colour" options={TOP_COLORS} value={outfit.topColor} onChange={(id) => updateOutfit({ topColor: id })} />
                    <SwatchRow legend="Bottom colour" options={BOTTOM_COLORS} value={outfit.bottomColor} onChange={(id) => updateOutfit({ bottomColor: id })} />
                    <SwatchRow legend="Accent / trim" options={ACCENT_COLORS} value={outfit.accentColor} onChange={(id) => updateOutfit({ accentColor: id })} />
                    <SwatchRow legend="Secondary pattern" options={SECONDARY_COLORS} value={outfit.secondaryColor} onChange={(id) => updateOutfit({ secondaryColor: id })} />
                  </div>
                  <div className="mt-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted">Preset combinations</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {OUTFIT_COLOR_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className="chip !min-h-9 !gap-2 !px-2.5"
                          onClick={() =>
                            updateOutfit({
                              topColor: preset.topColor,
                              bottomColor: preset.bottomColor,
                              accentColor: preset.accentColor,
                              secondaryColor: preset.secondaryColor,
                            })
                          }
                        >
                          <span className="flex items-center">
                            {[preset.topColor, preset.bottomColor, preset.accentColor].map((colorId, index) => {
                              const palette = index === 0 ? TOP_COLORS : index === 1 ? BOTTOM_COLORS : ACCENT_COLORS;
                              const hex = palette.find((color) => color.id === colorId)?.hex ?? "#888";
                              return <span key={index} className="h-3 w-3 rounded-full border border-white" style={{ background: hex }} />;
                            })}
                          </span>
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </StudioDetails>
                <StudioDetails title="Saved outfits" defaultOpen={false}>
                  <div className="flex gap-2">
                    <input
                      className="field !min-h-9 !text-sm"
                      placeholder="Outfit name"
                      value={outfitName}
                      maxLength={32}
                      onChange={(event) => setOutfitName(event.target.value)}
                      aria-label="Saved outfit name"
                    />
                    <button type="button" className="btn btn-secondary btn-sm !min-h-9" onClick={saveOutfit}>
                      Save
                    </button>
                  </div>
                  {savedOutfits.length === 0 ? (
                    <p className="mt-2 text-xs text-muted">Save up to 8 outfits. Saved outfits are stored on this device.</p>
                  ) : (
                    <ul className="mt-2 space-y-1.5">
                      {savedOutfits.map((saved) => (
                        <li key={saved.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-paper px-2.5 py-1.5 text-xs">
                          <button type="button" className="min-w-0 flex-1 truncate text-left font-medium text-ink" onClick={() => applySavedOutfit(saved)}>
                            {saved.label}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm !min-h-7 !px-2 !text-[11px]"
                            onClick={() => setSavedOutfits(deleteSavedOutfit(saved.id))}
                            aria-label={`Delete saved outfit ${saved.label}`}
                          >
                            Delete
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </StudioDetails>
              </>
            ) : null}

            {category === "accessories" ? (
              <StudioDetails title="Accessories">
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" role="group" aria-label="Accessories">
                  {CHARACTER_ACCESSORIES.map((item) => {
                    const active = accessories.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="chip !min-h-10"
                        aria-pressed={active}
                        onClick={() => toggleAccessory(item.id)}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  Accessories are procedural bone-attached meshes that follow the head, neck and wrist bones through idle, sitting, reactions and dances. Only one hat / headwear item can be worn at once.
                </p>
              </StudioDetails>
            ) : null}

            {category === "personality" ? (
              <StudioDetails title="Personality">
                <div className="grid gap-2 sm:grid-cols-3">
                  {AVATAR_PERSONALITIES.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      aria-pressed={personality === entry.id}
                      aria-label={`${entry.label} personality`}
                      onClick={() => updateDraft({ personality: entry.id })}
                      className={`rounded-xl border px-3 py-2 text-left text-sm font-semibold transition-colors ${
                        personality === entry.id ? "border-[#1f5a52] bg-[#1f5a52] text-white" : "border-line bg-surface text-ink hover:border-[#8c8473]"
                      }`}
                    >
                      {entry.label}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted">{personalityInfo.description} Personality controls reaction style and voice delivery in rooms.</p>
              </StudioDetails>
            ) : null}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 lg:hidden">
            <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => onSave(normalizeAvatarConfig(draft))}>
              Save character
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function outlineFallback(id: string): string {
  return id || "tee";
}
