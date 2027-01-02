import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ACCESSORIES,
  AVATAR_CLIPS,
  AVATAR_MODELS,
  AVATAR_PERSONALITIES,
  BODY_PRESETS,
  DEFAULT_AVATAR,
  HATS,
  avatarModel,
  avatarPalette,
  bodyPreset,
  colorHex,
  isRealisticModel,
  normalizeAvatarConfig,
  SEAT_LABELS,
  SKIN_TONES,
  TOP_COLORS,
} from "../src/index";

describe("avatar system", () => {
  it("normalises arbitrary input to a valid default config", () => {
    assert.deepEqual(normalizeAvatarConfig(null), DEFAULT_AVATAR);
    assert.deepEqual(normalizeAvatarConfig({ topColor: "<script>", hat: "crown" }), DEFAULT_AVATAR);
    const valid = {
      ...DEFAULT_AVATAR,
      body: "tall",
      skin: "deep",
      hairStyle: "bun",
      hairColor: "silver",
      topColor: "coral",
      bottomColor: "denim",
      accentColor: "jade",
      accessory: "glasses",
      hat: "songkok",
    };
    assert.deepEqual(normalizeAvatarConfig(valid), valid);
  });

  it("only accepts ids from the published option lists", () => {
    for (const option of ACCESSORIES) {
      assert.equal(normalizeAvatarConfig({ ...DEFAULT_AVATAR, accessory: option.id }).accessory, option.id);
    }
    for (const option of HATS) {
      assert.equal(normalizeAvatarConfig({ ...DEFAULT_AVATAR, hat: option.id }).hat, option.id);
    }
    for (const preset of BODY_PRESETS) {
      assert.equal(normalizeAvatarConfig({ ...DEFAULT_AVATAR, body: preset.id }).body, preset.id);
    }
    for (const model of AVATAR_MODELS) {
      assert.equal(normalizeAvatarConfig({ ...DEFAULT_AVATAR, model: model.id }).model, model.id);
    }
    for (const personality of AVATAR_PERSONALITIES) {
      assert.equal(normalizeAvatarConfig({ ...DEFAULT_AVATAR, personality: personality.id }).personality, personality.id);
    }
    assert.equal(normalizeAvatarConfig({ ...DEFAULT_AVATAR, personality: "chaos" }).personality, "playful");
  });

  it("defaults to a realistic Rocketbox model and migrates legacy profiles", () => {
    assert.equal(DEFAULT_AVATAR.model, "Female_Adult_08");
    assert.equal(isRealisticModel(DEFAULT_AVATAR.model), true);
    assert.equal(isRealisticModel("procedural"), false);
    assert.equal(isRealisticModel("unknown"), false);
    assert.equal(avatarModel("unknown").id, "Female_Adult_08");
    assert.deepEqual(
      AVATAR_MODELS.map((model) => model.id),
      ["Female_Adult_08", "Male_Adult_08"],
    );
    for (const removed of [
      "Female_Adult_01",
      "Female_Adult_03",
      "Female_Adult_06",
      "Female_Adult_15",
      "Female_Adult_17",
      "Male_Adult_04",
      "procedural",
    ]) {
      assert.equal(AVATAR_MODELS.some((model) => model.id === removed), false);
      assert.equal(normalizeAvatarConfig({ ...DEFAULT_AVATAR, model: removed }).model, "Female_Adult_08");
    }
    const hatIds: string[] = HATS.map((hat) => hat.id);
    assert.equal(hatIds.includes("hijab"), false);
    // Profiles saved before model ids existed get the realistic default.
    const legacy = { ...DEFAULT_AVATAR } as Record<string, unknown>;
    delete legacy.model;
    assert.equal(normalizeAvatarConfig(legacy).model, "Female_Adult_08");
    assert.equal(normalizeAvatarConfig({ ...DEFAULT_AVATAR, model: "not-a-model" }).model, "Female_Adult_08");
    for (const model of AVATAR_MODELS) {
      assert.equal(model.realistic, true);
      assert.ok(model.thumbnail?.startsWith("/avatars/rocketbox/thumbs/"));
      assert.ok((model.swayVolumeMl ?? 0) > 0);
      assert.match(model.skinTone ?? "", /^#[0-9a-f]{6}$/i);
    }
  });

  it("resolves palettes and presets", () => {
    const palette = avatarPalette({ ...DEFAULT_AVATAR, skin: "deep", topColor: "coral" });
    assert.equal(palette.skin, colorHex(SKIN_TONES, "deep"));
    assert.equal(palette.top, colorHex(TOP_COLORS, "coral"));
    assert.equal(bodyPreset("nope").id, "average");
    assert.equal(bodyPreset("tall").height, 1.78);
  });

  it("publishes clip metadata and seat labels", () => {
    for (const clip of ["idle", "thinking", "draw", "discard", "win", "lose", "react"] as const) {
      assert.ok(AVATAR_CLIPS[clip].durationMs > 0);
    }
    assert.equal(AVATAR_CLIPS.idle.loop, true);
    assert.equal(AVATAR_CLIPS.win.loop, false);
    assert.equal(SEAT_LABELS[0], "Seat 1");
    assert.equal(SEAT_LABELS[2], "Seat 3");
  });
});
