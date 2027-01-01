import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ACCESSORIES,
  AVATAR_CLIPS,
  BODY_PRESETS,
  DEFAULT_AVATAR,
  HATS,
  avatarPalette,
  bodyPreset,
  colorHex,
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
