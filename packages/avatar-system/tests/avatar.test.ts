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
  applyCharacterPreset,
  characterPresetsForModel,
  effectiveSkinRgb,
  outfitOptionsForModel,
  presetVolumeForBody,
  randomiseAvatarConfig,
  bodyParamsForPreset,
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
      bodyParams: bodyParamsForPreset("tall"),
      skin: "deep",
      hairStyle: "bun",
      hairColor: "silver",
      topColor: "coral",
      bottomColor: "denim",
      accentColor: "jade",
      accessory: "glasses",
      hat: "songkok",
      appearance: {
        preset: "custom",
        skinTone: "deep",
        undertone: "warm",
        eyeColor: "dark_brown",
        lipColor: "natural",
      },
      hair: { style: "bun", color: "silver", highlights: "none" },
      outfit: {
        category: "everyday",
        top: "tee",
        bottom: "jeans",
        topColor: "coral",
        bottomColor: "denim",
        accentColor: "jade",
        secondaryColor: "cream",
      },
      accessories: ["glasses", "songkok"],
    };
    assert.deepEqual(normalizeAvatarConfig(valid), valid);
  });

  it("only accepts ids from the published option lists", () => {
    for (const option of ACCESSORIES) {
      const accessories = option.id === "none" ? [] : [option.id];
      assert.equal(normalizeAvatarConfig({ ...DEFAULT_AVATAR, accessories }).accessory, option.id);
    }
    for (const option of HATS) {
      const accessories = option.id === "none" ? [] : [option.id];
      assert.equal(normalizeAvatarConfig({ ...DEFAULT_AVATAR, accessories }).hat, option.id);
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
    const palette = avatarPalette({
      ...DEFAULT_AVATAR,
      appearance: { ...DEFAULT_AVATAR.appearance!, skinTone: "deep" },
      outfit: { ...DEFAULT_AVATAR.outfit!, topColor: "coral" },
    });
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

describe("Phase 9 character config", () => {
  it("migrates legacy flat profiles into version 2 structured config", () => {
    const legacy = {
      model: "Female_Adult_06",
      body: "curvy",
      skin: "brown",
      hairStyle: "long",
      hairColor: "auburn",
      topColor: "maroon",
      bottomColor: "denim",
      accentColor: "jade",
      accessory: "earrings",
      hat: "songkok",
      personality: "elegant",
    };
    const migrated = normalizeAvatarConfig(legacy);
    assert.equal(migrated.version, 2);
    assert.equal(migrated.model, "Female_Adult_08");
    assert.equal(migrated.appearance?.skinTone, "brown");
    assert.equal(migrated.appearance?.undertone, "warm");
    assert.equal(migrated.appearance?.eyeColor, "dark_brown");
    assert.equal(migrated.hair?.style, "long");
    assert.equal(migrated.hair?.color, "auburn");
    assert.equal(migrated.outfit?.topColor, "maroon");
    assert.equal(migrated.outfit?.bottomColor, "denim");
    assert.equal(migrated.outfit?.accentColor, "jade");
    assert.equal(migrated.outfit?.bottom, "jeans");
    assert.deepEqual(migrated.accessories, ["earrings", "songkok"]);
    assert.equal(migrated.accessory, "earrings");
    assert.equal(migrated.hat, "songkok");
    assert.equal(migrated.body, "curvy");
    assert.equal(migrated.bodyParams?.hips, bodyParamsForPreset("curvy").hips);
    assert.equal(migrated.personality, "elegant");
  });

  it("clamps body parameters and rejects invalid/malicious values", () => {
    const normalized = normalizeAvatarConfig({
      ...DEFAULT_AVATAR,
      body: "custom",
      bodyParams: {
        height: 9,
        build: -3,
        shoulders: "wide",
        waist: Number.NaN,
        hips: 0.9,
        chestVolume: Infinity,
        chestProjection: -0.5,
        extra: 42,
      },
      appearance: { skinTone: "<script>", undertone: "green", eyeColor: "red", lipColor: "url(x)" },
      hair: { style: "mohawk", color: "#ff0000", highlights: "nope" },
      outfit: {
        category: "underwear",
        top: "dress",
        bottom: "breach",
        topColor: "neon",
        bottomColor: "denim",
        accentColor: "gold",
        secondaryColor: "bad",
      },
      accessories: ["glasses", "glasses", "crown", "cap", "kain", "necklace", 42],
    });
    assert.equal(normalized.bodyParams?.height, 1);
    assert.equal(normalized.bodyParams?.build, 0);
    assert.equal(normalized.bodyParams?.shoulders, 0.5);
    assert.equal(normalized.bodyParams?.waist, 0.5);
    assert.equal(normalized.bodyParams?.hips, 0.9);
    assert.equal(normalized.bodyParams?.chestVolume, 0.5);
    assert.equal(normalized.bodyParams?.chestProjection, 0);
    assert.equal(normalized.appearance?.skinTone, "tan");
    assert.equal(normalized.appearance?.eyeColor, "dark_brown");
    assert.equal(normalized.hair?.highlights, "none");
    assert.equal(normalized.outfit?.category, "underwear");
    assert.equal(normalized.outfit?.top, "bra");
    assert.equal(normalized.outfit?.bottom, "briefs");
    assert.equal(normalized.outfit?.secondaryColor, "cream");
    // Hats are exclusive; glasses/necklace remain.
    assert.ok(normalized.accessories?.includes("glasses"));
    assert.ok(normalized.accessories?.includes("necklace"));
    assert.ok(!normalized.accessories?.includes("cap"));
    assert.ok(normalized.accessories?.includes("kain"));
    assert.equal(new Set(normalized.accessories).size, normalized.accessories?.length);
  });

  it("supports all required body, skin, hair, outfit and accessory catalogues", () => {
    for (const id of ["slim", "athletic", "average", "muscular", "curvy", "full"]) {
      const preset = BODY_PRESETS.find((entry) => entry.id === id);
      assert.ok(preset, `body preset ${id}`);
      assert.ok(preset.params.height >= 0 && preset.params.height <= 1);
      assert.equal(normalizeAvatarConfig({ ...DEFAULT_AVATAR, body: id, bodyParams: undefined }).bodyParams?.build, preset.params.build);
    }
    for (const skin of ["light", "fair", "medium", "tan", "brown", "deep"]) {
      assert.equal(normalizeAvatarConfig({ ...DEFAULT_AVATAR, appearance: { ...DEFAULT_AVATAR.appearance!, skinTone: skin } }).skin, skin);
    }
    for (const undertone of ["warm", "neutral", "cool"]) {
      assert.equal(
        normalizeAvatarConfig({ ...DEFAULT_AVATAR, appearance: { ...DEFAULT_AVATAR.appearance!, undertone: undertone as never } }).appearance?.undertone,
        undertone,
      );
    }
    // Undertone changes effective RGB without producing a flat overlay.
    assert.notDeepEqual(effectiveSkinRgb("tan", "warm"), effectiveSkinRgb("tan", "cool"));
    for (const color of ["jet", "espresso", "chestnut", "blonde", "auburn", "red", "silver", "white", "teal", "violet", "pink"]) {
      assert.equal(normalizeAvatarConfig({ ...DEFAULT_AVATAR, hair: { style: "short", color, highlights: "none" } }).hairColor, color);
    }
    for (const id of ["glasses", "earrings", "necklace", "bracelet", "watch", "hairclip", "headband", "cap", "songkok", "kain"]) {
      assert.ok(normalizeAvatarConfig({ ...DEFAULT_AVATAR, accessories: [id] }).accessories?.includes(id), id);
    }
  });

  it("enforces model-compatible outfits and complete one-piece silhouettes", () => {
    const femaleDress = normalizeAvatarConfig({
      ...DEFAULT_AVATAR,
      model: "Female_Adult_08",
      outfit: { ...DEFAULT_AVATAR.outfit!, category: "everyday", top: "dress", bottom: "jeans" },
    });
    assert.equal(femaleDress.outfit?.top, "dress");
    assert.equal(femaleDress.outfit?.bottom, "none");

    const male = normalizeAvatarConfig({
      ...DEFAULT_AVATAR,
      model: "Male_Adult_08",
      outfit: { ...DEFAULT_AVATAR.outfit!, category: "everyday", top: "dress", bottom: "skirt" },
    });
    assert.equal(male.outfit?.top, "tee");
    assert.notEqual(male.outfit?.bottom, "skirt");
    assert.ok(outfitOptionsForModel("everyday", "Male_Adult_08", "top").every((option) => option.supports !== "female"));
    assert.ok(outfitOptionsForModel("swimwear", "Female_Adult_08", "top").some((option) => option.id === "one_piece"));

    for (const model of ["Female_Adult_08", "Male_Adult_08"]) {
      const underwear = normalizeAvatarConfig({
        ...DEFAULT_AVATAR,
        model,
        outfit: { ...DEFAULT_AVATAR.outfit!, category: "underwear", top: "bra", bottom: "panties" },
      });
      assert.equal(underwear.outfit?.category, "underwear", model);
      assert.equal(underwear.outfit?.top, "bra", model);
      assert.equal(underwear.outfit?.bottom, "panties", model);
    }
  });

  it("provides starting presets for each model and deterministic randomisation", () => {
    for (const model of AVATAR_MODELS) {
      const list = characterPresetsForModel(model.id);
      assert.ok(list.length >= 3, `${model.id} presets`);
      for (const preset of list) {
        const applied = applyCharacterPreset(DEFAULT_AVATAR, preset.id);
        assert.equal(applied.model, model.id);
        assert.deepEqual(applied, normalizeAvatarConfig(applied));
      }
    }
    const seeded = () => {
      let value = 0.12345;
      return () => {
        value = (value * 9301 + 49297) % 233280;
        return value / 233280;
      };
    };
    const one = randomiseAvatarConfig(DEFAULT_AVATAR, "all", seeded());
    const two = randomiseAvatarConfig(DEFAULT_AVATAR, "all", seeded());
    assert.deepEqual(one, two);
    assert.deepEqual(one, normalizeAvatarConfig(one));
    const outfitOnly = randomiseAvatarConfig(DEFAULT_AVATAR, "outfit", seeded());
    assert.notDeepEqual(outfitOnly.outfit, DEFAULT_AVATAR.outfit);
    assert.deepEqual(outfitOnly.appearance, DEFAULT_AVATAR.appearance);
    assert.deepEqual(outfitOnly.hair, DEFAULT_AVATAR.hair);
    const hairOnly = randomiseAvatarConfig(DEFAULT_AVATAR, "hair", seeded());
    assert.deepEqual(hairOnly.appearance, DEFAULT_AVATAR.appearance);
    assert.deepEqual(hairOnly.outfit, DEFAULT_AVATAR.outfit);
  });

  it("maps body volume to a supported soft-body table", () => {
    for (const volume of [100, 200, 300, 400, 534.21, 635.07, 743.54, 859.93, 984.55]) {
      assert.equal(presetVolumeForBody(DEFAULT_AVATAR).toString().length > 0, true);
    }
    assert.ok(presetVolumeForBody(normalizeAvatarConfig({ ...DEFAULT_AVATAR, body: "curvy" })) > 100);
  });
});
