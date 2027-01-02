"use client";

import { useEffect, useState } from "react";
import { useGameStore } from "@/lib/store";
import { hasWebGL } from "@/lib/webgl";
import { sheetOpen, useUiStore } from "@/lib/uiStore";
import { Sheet } from "./Sheet";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-4 py-1">
      <span className="text-[15px]">{label}</span>
      {children}
    </label>
  );
}

function Check({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <input
        type="checkbox"
        className="h-5 w-5 accent-[#1f5a52]"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="text-[15px]">{label}</span>
    </label>
  );
}

export function SettingsSheet() {
  const open = useUiStore((state) => sheetOpen(state.sheet, "settings"));
  const closeSheet = useUiStore((state) => state.closeSheet);
  const openSheet = useUiStore((state) => state.openSheet);
  const settings = useGameStore((state) => state.settings);
  const updateSetting = useGameStore((state) => state.updateSetting);
  const [webgl, setWebgl] = useState<boolean | null>(null);

  useEffect(() => {
    if (!open) return;
    setWebgl(hasWebGL());
  }, [open]);

  const threeAvailable = webgl !== false;
  const effectiveMode = settings.tableMode === "3d" && webgl === false ? "2d" : settings.tableMode;

  return (
    <Sheet open={open} title="Settings" onClose={closeSheet}>
      <section>
        <h3 className="text-sm font-semibold text-muted">Table</h3>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            className="chip flex-1"
            aria-pressed={effectiveMode === "3d"}
            disabled={!threeAvailable}
            onClick={() => updateSetting("tableMode", "3d")}
          >
            3D table
          </button>
          <button
            type="button"
            className="chip flex-1"
            aria-pressed={effectiveMode === "2d"}
            onClick={() => updateSetting("tableMode", "2d")}
          >
            2D table
          </button>
        </div>
        {webgl === false ? (
          <p className="mt-2 text-sm text-muted">3D needs WebGL, which this browser does not provide. Using the 2D table.</p>
        ) : null}
        {effectiveMode === "3d" ? (
          <Row label="Detail">
            <select
              className="field !w-auto min-w-28"
              value={settings.quality}
              onChange={(event) => updateSetting("quality", event.target.value as typeof settings.quality)}
              aria-label="3D detail"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </Row>
        ) : null}
        <div className="mt-2">
          <Check checked={settings.reducedMotion} onChange={(value) => updateSetting("reducedMotion", value)} label="Reduce motion" />
          <Check checked={settings.sound} onChange={(value) => updateSetting("sound", value)} label="Sound" />
          <Check checked={settings.haptics} onChange={(value) => updateSetting("haptics", value)} label="Haptics" />
          <p className="text-xs leading-relaxed text-muted">
            Haptics vibrates briefly on your discards, turn alerts, claims and results on supported mobile browsers.
          </p>
        </div>
      </section>

      <section className="mt-8 border-t border-line pt-5">
        <h3 className="text-base font-semibold">Avatar reactions</h3>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Expressive faces, gestures, dances and Mandarin voice reactions. Animations and voice can be controlled independently.
        </p>
        <div className="mt-2">
          <Check
            checked={settings.avatarAnimations}
            onChange={(value) => updateSetting("avatarAnimations", value)}
            label="Avatar animations"
          />
          <Check
            checked={settings.avatarVoice}
            onChange={(value) => updateSetting("avatarVoice", value)}
            label="Avatar voice"
          />
          <Check
            checked={settings.voiceCaptions}
            onChange={(value) => updateSetting("voiceCaptions", value)}
            label="Voice captions"
          />
          <label className="mt-2 block">
            <span className="flex items-center justify-between text-[15px]">
              <span>Voice volume</span>
              <span className="tabular-nums text-muted">{Math.round(settings.voiceVolume * 100)}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.voiceVolume}
              disabled={!settings.avatarVoice}
              onChange={(event) => updateSetting("voiceVolume", Number(event.target.value))}
              className="mt-2 w-full accent-[#1f5a52]"
              aria-label="Voice volume"
            />
          </label>
          <Row label="Reaction frequency">
            <select
              className="field !w-auto min-w-28"
              value={settings.reactionFrequency}
              onChange={(event) => updateSetting("reactionFrequency", event.target.value as typeof settings.reactionFrequency)}
              aria-label="Reaction frequency"
            >
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
            </select>
          </Row>
          <Check
            checked={settings.ambientSounds}
            onChange={(value) => updateSetting("ambientSounds", value)}
            label="Ambient character sounds"
          />
          {settings.reducedMotion ? (
            <p className="mt-1 text-sm text-muted">Reduce motion is on, so expressive gestures stay still. Voice remains independent.</p>
          ) : null}
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Placeholder tone clips are muted until recorded Mandarin voice lines are supplied. Captions show the intended lines.
          </p>
        </div>
      </section>

      <section className="mt-8 border-t border-line pt-5">
        <h3 className="text-base font-semibold">Avatar physics</h3>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Optional soft-body motion on your own avatar. Clothing and appearance are configured in Character Studio; this affects physics response only and runs on this device.
        </p>
        {!settings.adultConfirmed ? (
          <div className="mt-3">
            <Check
              checked={false}
              onChange={(value) => {
                if (value) updateSetting("adultConfirmed", true);
              }}
              label="I am 18 or older"
            />
            <p className="text-sm text-muted">Confirming shows the physics controls for this browser.</p>
          </div>
        ) : (
          <div className="mt-3">
            <Check
              checked={settings.adultPhysics}
              onChange={(value) => updateSetting("adultPhysics", value)}
              label="Use soft-body motion on my avatar"
            />
            {settings.reducedMotion ? (
              <p className="text-sm text-muted">Reduce motion is on, so the physics layer stays still.</p>
            ) : null}
            {settings.adultPhysics && !settings.reducedMotion ? (
              <div className="mt-2 space-y-3">
                <Row label="Soft-body support">
                  <select
                    className="field !w-auto min-w-32"
                    value={settings.physicsCondition}
                    onChange={(event) => updateSetting("physicsCondition", event.target.value as typeof settings.physicsCondition)}
                    aria-label="Clothing style"
                  >
                    <option value="none">Natural</option>
                    <option value="bra">Bra</option>
                    <option value="sports">Sports bra</option>
                    <option value="bikini">Bikini</option>
                  </select>
                </Row>
                <p className="text-xs leading-relaxed text-muted">
                  This selects how the soft-body model responds; Character Studio controls the visible outfit for every device.
                </p>
                <label className="block">
                  <span className="flex items-center justify-between text-[15px]">
                    <span>Softness</span>
                    <span className="tabular-nums text-muted">{settings.physicsSoftness.toFixed(2)}</span>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={2}
                    step={0.05}
                    value={settings.physicsSoftness}
                    onChange={(event) => updateSetting("physicsSoftness", Number(event.target.value))}
                    className="mt-2 w-full accent-[#1f5a52]"
                  />
                </label>
                <label className="block">
                  <span className="flex items-center justify-between text-[15px]">
                    <span>Damping</span>
                    <span className="tabular-nums text-muted">{settings.physicsDamping.toFixed(2)}</span>
                  </span>
                  <input
                    type="range"
                    min={0.25}
                    max={1}
                    step={0.05}
                    value={settings.physicsDamping}
                    onChange={(event) => updateSetting("physicsDamping", Number(event.target.value))}
                    className="mt-2 w-full accent-[#1f5a52]"
                  />
                </label>
              </div>
            ) : null}
            <button
              type="button"
              className="btn btn-ghost btn-sm mt-2 -ml-2"
              onClick={() => updateSetting("adultConfirmed", false)}
            >
              Hide physics controls
            </button>
          </div>
        )}
      </section>

      <section className="mt-8 border-t border-line pt-5">
        <h3 className="text-sm font-semibold text-muted">Rules</h3>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Tiles, claims, Fei, fan and payments for the current ruleset.
        </p>
        <button type="button" className="btn btn-secondary btn-sm mt-2" onClick={() => openSheet("rules")}>
          How to play
        </button>
      </section>
    </Sheet>
  );
}
