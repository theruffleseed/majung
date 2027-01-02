import type { AvatarPersonality } from "@maju-ng/avatar-system";
import { useGameStore } from "./store";

/**
 * Mandarin voice cue categories. The dialogue text is the intended production
 * line; the bundled WAV files are explicitly synthetic placeholder tones until
 * recorded Mandarin voice assets are supplied.
 */
export type AvatarVoiceCueId =
  | "surprise"
  | "frustration"
  | "laugh"
  | "tease"
  | "excited"
  | "victory"
  | "defeat"
  | "embarrassed"
  | "vocal"
  | "useful"
  | "ambient";

export interface VoiceLine {
  id: string;
  cue: AvatarVoiceCueId;
  file: string;
  /** Mandarin line used for production recording / captions. */
  text: string;
  translation: string;
  durationMs: number;
  priority: number;
  cooldownMs: number;
  /** True for synthetic placeholder audio; not final production voice. */
  placeholder: boolean;
}

const voiceBase = "/audio/voice/zh/placeholder";

function line(
  id: string,
  cue: AvatarVoiceCueId,
  file: string,
  text: string,
  translation: string,
  durationMs: number,
  priority: number,
  cooldownMs: number,
): VoiceLine {
  return {
    id,
    cue,
    file: `${voiceBase}/${file}`,
    text,
    translation,
    durationMs,
    priority,
    cooldownMs,
    placeholder: true,
  };
}

export const VOICE_MANIFEST: Readonly<Record<AvatarVoiceCueId, readonly VoiceLine[]>> = {
  surprise: [
    line("surprise_1", "surprise", "surprise_1.wav", "诶？！我的牌！", "Eh?! My tile!", 520, 82, 3200),
    line("surprise_2", "surprise", "surprise_2.wav", "不会吧？！", "No way?!", 480, 82, 3200),
  ],
  frustration: [
    line("frustration_1", "frustration", "frustration_1.wav", "哎呀……", "Aiyah...", 560, 78, 3600),
    line("frustration_2", "frustration", "frustration_2.wav", "惨了啦！", "Oh no!", 460, 78, 3600),
  ],
  laugh: [
    line("laugh_1", "laugh", "laugh_1.wav", "哈哈哈！", "Hahaha!", 540, 70, 4000),
    line("laugh_2", "laugh", "laugh_2.wav", "嘿嘿嘿～", "Hehehe~", 500, 70, 4000),
  ],
  tease: [
    line("tease_1", "tease", "tease_1.wav", "慢一点啦～", "Slow down~", 500, 58, 4500),
    line("tease_2", "tease", "tease_2.wav", "看清楚哦～", "Look carefully~", 520, 58, 4500),
  ],
  excited: [
    line("excited_1", "excited", "excited_1.wav", "有了有了！", "Got it, got it!", 480, 84, 2800),
    line("excited_2", "excited", "excited_2.wav", "来啦！", "Here it comes!", 400, 84, 2800),
  ],
  victory: [
    line("victory_1", "victory", "victory_1.wav", "胡啦！", "Mahjong!", 560, 96, 4500),
    line("victory_2", "victory", "victory_2.wav", "赢啦！", "We win!", 500, 96, 4500),
  ],
  defeat: [
    line("defeat_1", "defeat", "defeat_1.wav", "啊……输了。", "Ah... lost.", 600, 88, 4500),
    line("defeat_2", "defeat", "defeat_2.wav", "下次再来！", "Next time!", 500, 88, 4500),
  ],
  embarrassed: [
    line("embarrassed_1", "embarrassed", "embarrassed_1.wav", "讨厌啦～", "Nooo, stop it~", 500, 66, 4200),
  ],
  vocal: [
    line("vocal_1", "vocal", "vocal_1.wav", "嗯哼～", "Mm-hmm~", 380, 52, 3800),
  ],
  useful: [
    line("useful_1", "useful", "useful_1.wav", "有了有了！", "Nice draw!", 460, 42, 4200),
  ],
  ambient: [
    line("ambient_1", "ambient", "ambient_1.wav", "呼……", "Sigh...", 600, 12, 52000),
  ],
};

export const ALL_VOICE_LINES: readonly VoiceLine[] = Object.values(VOICE_MANIFEST).flat();
export const ALL_VOICE_FILES: readonly string[] = [...new Set(ALL_VOICE_LINES.map((entry) => entry.file))];

export interface VoiceDeliveryProfile {
  voiceRate: number;
  voiceVolumeScale: number;
}

export const VOICE_PERSONALITY_PROFILES: Readonly<Record<AvatarPersonality, VoiceDeliveryProfile>> = {
  playful: { voiceRate: 1.09, voiceVolumeScale: 1 },
  tsundere: { voiceRate: 0.97, voiceVolumeScale: 0.92 },
  elegant: { voiceRate: 0.9, voiceVolumeScale: 0.84 },
};

export interface VoiceSettings {
  avatarVoice: boolean;
  voiceVolume: number;
  ambientSounds: boolean;
}

export interface VoiceAudioLike {
  src?: string;
  preload?: string;
  volume: number;
  playbackRate: number;
  preservesPitch?: boolean;
  currentTime: number;
  muted?: boolean;
  play(): Promise<void> | void;
  pause(): void;
  addEventListener?(type: string, listener: (...args: unknown[]) => void): void;
  removeEventListener?(type: string, listener: (...args: unknown[]) => void): void;
}

export type VoiceReason =
  | "played"
  | "missing"
  | "muted"
  | "cooldown"
  | "preempted"
  | "autoplay"
  | "unavailable"
  | "no-cue"
  | "placeholder";

export interface VoicePlayResult {
  played: boolean;
  reason: VoiceReason;
  line?: VoiceLine;
}

export interface VoiceManagerOptions {
  createAudio?: (src: string) => VoiceAudioLike | null;
  now?: () => number;
  getSettings?: () => VoiceSettings;
  rng?: () => number;
  /** Tests/tools may opt in to playing synthetic placeholder tones; production stays silent. */
  allowPlaceholderAudio?: boolean;
}

const GLOBAL_COOLDOWN_MS = 140;

/**
 * Playback manager for Mandarin avatar reactions. Independent from the
 * synthesised game SFX: mute/volume/cooldown/priority live here and never throw
 * into gameplay.
 */
export class AvatarVoiceManager {
  private readonly createAudio: (src: string) => VoiceAudioLike | null;
  private readonly now: () => number;
  private readonly getSettings: () => VoiceSettings;
  private readonly rng: () => number;
  private readonly allowPlaceholderAudio: boolean;
  private readonly cache = new Map<string, VoiceAudioLike | null>();
  private readonly missing = new Set<string>();
  private readonly cooldownUntil = new Map<string, number>();
  private active: { line: VoiceLine; audio: VoiceAudioLike; startedAt: number } | null = null;
  private lastAnyPlay = -Infinity;
  private unlocked = false;
  private disposed = false;
  private readyListener: ((() => void) | null) = null;

  constructor(options: VoiceManagerOptions = {}) {
    this.createAudio =
      options.createAudio ??
      ((src) => {
        if (typeof Audio === "undefined") return null;
        try {
          const audio = new Audio();
          audio.preload = "auto";
          audio.src = src;
          return audio;
        } catch {
          return null;
        }
      });
    this.now = options.now ?? (() => Date.now());
    this.getSettings =
      options.getSettings ??
      (() => {
        const settings = useGameStore.getState().settings;
        return {
          avatarVoice: settings.avatarVoice,
          voiceVolume: settings.voiceVolume,
          ambientSounds: settings.ambientSounds,
        };
      });
    this.rng = options.rng ?? Math.random;
    this.allowPlaceholderAudio = options.allowPlaceholderAudio === true;
  }

  private playableFiles(): string[] {
    return [
      ...new Set(
        ALL_VOICE_LINES.filter((line) => this.allowPlaceholderAudio || !line.placeholder).map((line) => line.file),
      ),
    ];
  }

  /** Creates/caches audio elements without playing them. Safe to call repeatedly. */
  preload(): void {
    if (this.disposed) return;
    for (const file of this.playableFiles()) this.getAudio(file);
  }

  /**
   * Call from a user gesture. Marks the audio layer unlocked and warms the
   * cached elements so later server-driven reactions can play on mobile.
   */
  unlock(): void {
    if (this.disposed || this.unlocked) return;
    if (!this.voiceAllowed().allowed) return;
    this.unlocked = true;
    this.preload();
    for (const audio of this.cache.values()) {
      if (!audio) continue;
      try {
        audio.muted = true;
        const result = audio.play();
        if (result && typeof (result as Promise<void>).catch === "function") {
          void (result as Promise<void>)
            .then(() => {
              try {
                audio.pause();
                audio.currentTime = 0;
                audio.muted = false;
              } catch {
                // ignore
              }
            })
            .catch(() => {
              try {
                audio.muted = false;
              } catch {
                // ignore
              }
            });
        } else {
          audio.pause();
          audio.currentTime = 0;
          audio.muted = false;
        }
      } catch {
        // Best effort only.
      }
    }
  }

  private getAudio(file: string): VoiceAudioLike | null {
    if (this.missing.has(file)) return null;
    if (this.cache.has(file)) return this.cache.get(file) ?? null;
    let audio: VoiceAudioLike | null = null;
    try {
      audio = this.createAudio(file);
    } catch {
      audio = null;
    }
    if (!audio) {
      this.missing.add(file);
      this.cache.set(file, null);
      return null;
    }
    try {
      audio.preload = "auto";
      audio.addEventListener?.("error", () => {
        this.missing.add(file);
        if (this.active?.audio === audio) this.active = null;
      });
    } catch {
      // ignore
    }
    this.cache.set(file, audio);
    return audio;
  }

  private voiceAllowed(): { allowed: boolean; volume: number } {
    try {
      const settings = this.getSettings();
      const volume = Number.isFinite(settings.voiceVolume)
        ? Math.min(1, Math.max(0, settings.voiceVolume))
        : 0;
      return { allowed: settings.avatarVoice === true && volume > 0, volume };
    } catch {
      return { allowed: false, volume: 0 };
    }
  }

  play(
    cue: AvatarVoiceCueId,
    personality: AvatarPersonality = "playful",
    options: { volumeScale?: number; ambient?: boolean } = {},
  ): VoicePlayResult {
    if (this.disposed) return { played: false, reason: "unavailable" };
    const lines = VOICE_MANIFEST[cue];
    if (!lines || lines.length === 0) return { played: false, reason: "no-cue" };
    const pick = Math.min(lines.length - 1, Math.max(0, Math.floor(this.rng() * lines.length)));
    const entry = lines[pick]!;

    if (entry.placeholder && !this.allowPlaceholderAudio) {
      return { played: false, reason: "placeholder", line: entry };
    }

    const { allowed, volume } = this.voiceAllowed();
    if (!allowed) return { played: false, reason: "muted", line: entry };

    const now = this.now();
    if (options.ambient) {
      let ambientEnabled = true;
      try {
        ambientEnabled = this.getSettings().ambientSounds === true;
      } catch {
        ambientEnabled = false;
      }
      if (!ambientEnabled) return { played: false, reason: "muted", line: entry };
    }

    if (now < (this.cooldownUntil.get(cue) ?? -Infinity)) {
      return { played: false, reason: "cooldown", line: entry };
    }

    const active = this.active;
    const activeRunning = Boolean(active && now - active.startedAt < active.line.durationMs);
    if (activeRunning && active && entry.priority < active.line.priority) {
      return { played: false, reason: "preempted", line: entry };
    }
    if (
      now - this.lastAnyPlay < GLOBAL_COOLDOWN_MS &&
      (!activeRunning || !active || entry.priority <= active.line.priority)
    ) {
      return { played: false, reason: "cooldown", line: entry };
    }
    if (activeRunning) this.stop();

    const audio = this.getAudio(entry.file);
    if (!audio) return { played: false, reason: "missing", line: entry };

    const delivery = VOICE_PERSONALITY_PROFILES[personality] ?? VOICE_PERSONALITY_PROFILES.playful;
    const effectiveVolume =
      volume *
      delivery.voiceVolumeScale *
      (options.ambient ? 0.32 : 0.9) *
      (options.volumeScale ?? 1);
    try {
      audio.pause();
      audio.currentTime = 0;
      audio.volume = Math.min(1, Math.max(0, effectiveVolume));
      audio.playbackRate = delivery.voiceRate;
      if ("preservesPitch" in audio) audio.preservesPitch = false;
      audio.muted = false;
    } catch {
      // Keep going: play may still work.
    }

    this.lastAnyPlay = now;
    this.cooldownUntil.set(cue, now + entry.cooldownMs);
    this.active = { line: entry, audio, startedAt: now };

    try {
      const result = audio.play();
      if (result && typeof (result as Promise<void>).catch === "function") {
        (result as Promise<void>).catch((error: unknown) => {
          const name = (error as { name?: string } | null)?.name;
          if (this.active?.audio === audio) this.active = null;
          if (name === "NotAllowedError") {
            this.unlocked = false;
            return;
          }
          this.missing.add(entry.file);
        });
      }
    } catch (error) {
      this.active = null;
      const name = (error as { name?: string } | null)?.name;
      if (name === "NotAllowedError") {
        this.unlocked = false;
        return { played: false, reason: "autoplay", line: entry };
      }
      this.missing.add(entry.file);
      return { played: false, reason: "missing", line: entry };
    }
    return { played: true, reason: "played", line: entry };
  }

  playAmbient(personality: AvatarPersonality = "playful"): VoicePlayResult {
    return this.play("ambient", personality, { ambient: true });
  }

  stop(): void {
    const active = this.active;
    this.active = null;
    if (!active) return;
    try {
      active.audio.pause();
      active.audio.currentTime = 0;
    } catch {
      // ignore
    }
  }

  get activeLine(): VoiceLine | null {
    return this.active?.line ?? null;
  }

  get isUnlocked(): boolean {
    return this.unlocked;
  }

  get missingFiles(): readonly string[] {
    return [...this.missing];
  }

  onReady(listener: (() => void) | null): void {
    this.readyListener = listener;
  }

  notifyReady(): void {
    this.readyListener?.();
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    for (const audio of this.cache.values()) {
      if (!audio) continue;
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // ignore
      }
    }
    this.cache.clear();
    this.cooldownUntil.clear();
  }
}

let singleton: AvatarVoiceManager | null = null;

export function getAvatarVoiceManager(): AvatarVoiceManager {
  if (!singleton) {
    singleton = new AvatarVoiceManager();
    if (typeof window !== "undefined") {
      const unlock = () => {
        singleton?.unlock();
        if (singleton?.isUnlocked) {
          window.removeEventListener("pointerdown", unlock);
          window.removeEventListener("keydown", unlock);
        }
      };
      window.addEventListener("pointerdown", unlock, { passive: true });
      window.addEventListener("keydown", unlock);
    }
  }
  return singleton;
}

export function playAvatarVoice(
  cue: AvatarVoiceCueId,
  personality: AvatarPersonality = "playful",
  options?: { volumeScale?: number; ambient?: boolean },
): VoicePlayResult {
  try {
    return getAvatarVoiceManager().play(cue, personality, options);
  } catch {
    return { played: false, reason: "unavailable" };
  }
}

/** Installs the first-gesture unlock listener without downloading any clips. */
export function armAvatarVoice(): void {
  try {
    getAvatarVoiceManager();
  } catch {
    // Best effort only.
  }
}

/** Explicit preload for tools/tests; normal play preloads on the first gesture. */
export function preloadAvatarVoice(): void {
  try {
    getAvatarVoiceManager().preload();
  } catch {
    // Best effort only.
  }
}

export function stopAvatarVoice(): void {
  try {
    getAvatarVoiceManager().stop();
  } catch {
    // Best effort only.
  }
}
