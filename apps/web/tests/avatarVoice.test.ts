import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  ALL_VOICE_FILES,
  ALL_VOICE_LINES,
  AvatarVoiceManager,
  VOICE_MANIFEST,
  VOICE_PERSONALITY_PROFILES,
  type VoiceAudioLike,
  type VoiceSettings,
} from "../src/lib/avatarVoice.ts";

interface FakeAudio extends VoiceAudioLike {
  pauses: number;
  plays: number;
  errors: Array<() => void>;
}

function fakeAudioFactory(options: {
  failFiles?: Set<string>;
  rejectPlay?: "NotAllowedError" | "Generic";
  onPlay?: (audio: FakeAudio) => void;
} = {}) {
  const created: FakeAudio[] = [];
  const bySrc = new Map<string, FakeAudio>();
  const createAudio = (src: string): VoiceAudioLike | null => {
    if (options.failFiles?.has(src)) return null;
    let audio: FakeAudio;
    audio = {
      src,
      preload: "",
      volume: 1,
      playbackRate: 1,
      preservesPitch: true,
      currentTime: 0,
      muted: false,
      pauses: 0,
      plays: 0,
      errors: [],
      play() {
        audio.plays += 1;
        options.onPlay?.(audio);
        if (options.rejectPlay === "NotAllowedError") {
          const error = new Error("blocked");
          error.name = "NotAllowedError";
          return Promise.reject(error);
        }
        if (options.rejectPlay === "Generic") return Promise.reject(new Error("missing"));
        return Promise.resolve();
      },
      pause() {
        audio.pauses += 1;
      },
      addEventListener(type, listener) {
        if (type === "error") audio.errors.push(listener as () => void);
      },
    };
    created.push(audio);
    bySrc.set(src, audio);
    return audio;
  };
  return { createAudio, created, bySrc };
}

function manager(
  audio: ReturnType<typeof fakeAudioFactory>,
  settings: Partial<VoiceSettings> = {},
  now = { value: 1000 },
  rng = () => 0,
) {
  const state: VoiceSettings = {
    avatarVoice: true,
    voiceVolume: 0.7,
    ambientSounds: true,
    ...settings,
  };
  const voice = new AvatarVoiceManager({
    createAudio: audio.createAudio,
    getSettings: () => state,
    now: () => now.value,
    rng,
    allowPlaceholderAudio: true,
  });
  return { voice, state, now };
}

describe("phase 8 Mandarin voice manifest and manager", () => {
  it("documents Mandarin lines, placeholder flags and existing placeholder files", () => {
    assert.ok(ALL_VOICE_LINES.length >= 15);
    for (const line of ALL_VOICE_LINES) {
      assert.ok(line.text.length > 0, line.id);
      assert.ok(line.translation.length > 0, line.id);
      assert.ok(/[\u4e00-\u9fff]/.test(line.text), `${line.id} has Mandarin text`);
      assert.equal(line.placeholder, true, `${line.id} is clearly marked placeholder`);
      assert.ok(line.durationMs > 0 && line.durationMs <= 1000);
      assert.ok(existsSync(join(process.cwd(), "public", line.file)), `${line.file} exists`);
    }
    assert.equal(new Set(ALL_VOICE_FILES).size, ALL_VOICE_LINES.length);
    for (const cue of ["surprise", "frustration", "laugh", "tease", "excited", "victory", "defeat", "embarrassed", "vocal", "useful", "ambient"] as const) {
      assert.ok((VOICE_MANIFEST[cue] ?? []).length > 0, cue);
    }
    assert.ok(VOICE_PERSONALITY_PROFILES.playful.voiceRate > VOICE_PERSONALITY_PROFILES.elegant.voiceRate);
    assert.notEqual(VOICE_PERSONALITY_PROFILES.playful.voiceVolumeScale, VOICE_PERSONALITY_PROFILES.tsundere.voiceVolumeScale);
  });

  it("preloads each audio file once and caches it across plays", () => {
    const audio = fakeAudioFactory();
    const { voice } = manager(audio);
    voice.preload();
    const count = audio.created.length;
    assert.equal(count, ALL_VOICE_FILES.length);
    voice.preload();
    assert.equal(audio.created.length, count);
    const result = voice.play("surprise", "playful");
    assert.equal(result.played, true);
    assert.equal(result.line?.cue, "surprise");
    assert.equal(audio.created.length, count);
    const played = audio.bySrc.get(result.line!.file)!;
    assert.ok(played.plays >= 1);
    assert.ok(played.volume > 0 && played.volume <= 1);
    assert.equal(played.playbackRate, VOICE_PERSONALITY_PROFILES.playful.voiceRate);
  });

  it("honours voice mute, volume and independent ambient settings", () => {
    const audio = fakeAudioFactory();
    const { voice, state } = manager(audio, { avatarVoice: false });
    const muted = voice.play("victory", "playful");
    assert.equal(muted.reason, "muted");
    // Captions can still use the selected line even when audio is muted/off.
    assert.ok(muted.line?.text && muted.line.translation);
    assert.equal(audio.created.length, 0);
    state.avatarVoice = true;
    state.voiceVolume = 0;
    assert.equal(voice.play("victory", "playful").reason, "muted");
    assert.equal(audio.created.length, 0);
    state.voiceVolume = 0.4;
    const quiet = voice.play("victory", "playful");
    assert.equal(quiet.played, true);
    const quietAudio = audio.bySrc.get(quiet.line!.file)!;
    const quietVolume = quietAudio.volume;
    voice.stop();
    const { voice: loudVoice, state: loudState, now } = manager(audio, { voiceVolume: 1 }, { value: 10_000 });
    loudState.ambientSounds = false;
    assert.equal(loudVoice.playAmbient("playful").reason, "muted");
    loudState.ambientSounds = true;
    now.value = 20_000;
    const ambient = loudVoice.playAmbient("playful");
    assert.equal(ambient.played, true);
    assert.ok(audio.bySrc.get(ambient.line!.file)!.volume < quietVolume);
    loudVoice.dispose();
    assert.equal(loudVoice.play("victory", "playful").reason, "unavailable");
  });

  it("enforces priorities, cooldowns and single active overlap", () => {
    const audio = fakeAudioFactory();
    const now = { value: 5000 };
    const { voice } = manager(audio, {}, now);
    const first = voice.play("tease", "playful");
    assert.equal(first.played, true);
    const teaseAudio = audio.bySrc.get(first.line!.file)!;
    const pausesAfterStart = teaseAudio.pauses;
    // Lower priority is preempted while the tease line still plays.
    now.value = 5040;
    assert.equal(voice.play("vocal", "playful").reason, "preempted");
    assert.equal(teaseAudio.pauses, pausesAfterStart);
    // Higher priority stops the previous clip before playing.
    now.value = 5200;
    const louder = voice.play("victory", "tsundere");
    assert.equal(louder.played, true);
    assert.ok(teaseAudio.pauses > pausesAfterStart);
    // Per-cue cooldown blocks immediate repetition.
    now.value = 6000;
    assert.equal(voice.play("victory", "playful").reason, "cooldown");
    // Missing cue id is handled gracefully.
    assert.equal(voice.play("missing" as never, "playful").reason, "no-cue");
  });

  it("handles missing assets, synthetic errors and autoplay rejection without throwing", () => {
    const file = VOICE_MANIFEST.surprise[0]!.file;
    const missingFactory = fakeAudioFactory({ failFiles: new Set([file]) });
    const missing = manager(missingFactory);
    assert.equal(missing.voice.play("surprise", "playful").reason, "missing");
    assert.ok(missing.voice.missingFiles.includes(file));

    const throwing = new AvatarVoiceManager({
      createAudio: () => {
        throw new Error("boom");
      },
      getSettings: () => ({ avatarVoice: true, voiceVolume: 1, ambientSounds: true }),
      allowPlaceholderAudio: true,
    });
    assert.equal(throwing.play("laugh", "playful").reason, "missing");

    const rejectPlay = fakeAudioFactory({ rejectPlay: "NotAllowedError" });
    const blocked = new AvatarVoiceManager({
      createAudio: rejectPlay.createAudio,
      getSettings: () => ({ avatarVoice: true, voiceVolume: 1, ambientSounds: true }),
      allowPlaceholderAudio: true,
    });
    // Async rejection is swallowed; synchronous return still reports attempted playback.
    const result = blocked.play("laugh", "playful");
    assert.equal(result.played, true);
    return new Promise<void>((resolve) => setTimeout(() => {
      assert.equal((blocked as unknown as { active: unknown }).active, null);
      resolve();
    }, 5));
  });

  it("unlocks cached elements once from a user gesture only when voice is enabled and disposes cleanly", () => {
    const audio = fakeAudioFactory();
    const disabled = manager(audio, { avatarVoice: false });
    disabled.voice.unlock();
    assert.equal(disabled.voice.isUnlocked, false);
    assert.equal(audio.created.length, 0);
    disabled.state.avatarVoice = true;
    disabled.voice.unlock();
    assert.equal(disabled.voice.isUnlocked, true);
    assert.equal(audio.created.length, ALL_VOICE_FILES.length);
    assert.ok(audio.created.every((entry) => entry.plays >= 1));
    disabled.voice.unlock();
    assert.equal(audio.created.length, ALL_VOICE_FILES.length);
    disabled.voice.stop();
    disabled.voice.dispose();
    assert.equal(disabled.voice.isUnlocked, true);
  });

  it("mutes synthetic placeholder tones by default while still returning the caption line", () => {
    const audio = fakeAudioFactory();
    const settings: VoiceSettings = { avatarVoice: true, voiceVolume: 0.8, ambientSounds: true };
    const voice = new AvatarVoiceManager({
      createAudio: audio.createAudio,
      getSettings: () => settings,
    });
    voice.preload();
    voice.unlock();
    assert.equal(audio.created.length, 0);
    const result = voice.play("victory", "playful");
    assert.equal(result.played, false);
    assert.equal(result.reason, "placeholder");
    assert.ok(result.line?.text);
    assert.equal(audio.created.length, 0);
  });

  it("loads a missing cue file lazily and never creates duplicate elements", () => {
    const audio = fakeAudioFactory();
    const { voice } = manager(audio, { voiceVolume: 0.5 });
    assert.equal(audio.created.length, 0);
    const result = voice.play("surprise", "elegant");
    assert.equal(result.played, true);
    assert.equal(audio.created.length, 1);
    assert.equal(audio.created[0]!.volume <= 0.5, true);
    assert.equal(audio.created[0]!.playbackRate, VOICE_PERSONALITY_PROFILES.elegant.voiceRate);
  });
});
