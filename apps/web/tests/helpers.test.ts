import assert from "node:assert/strict";
import test from "node:test";
import type { LobbySeat, LobbyView } from "@maju-ng/shared-types";
import {
  canHostStart,
  fanEntries,
  inviteText,
  joinUrl,
  matchWinner,
  previewLines,
  relativeSeat,
  windLabel,
} from "../src/lib/gameText.ts";
import {
  clearSession,
  clampNextHandSeconds,
  DEFAULT_SETTINGS,
  loadPlayerId,
  loadProfile,
  loadSession,
  loadSettings,
  normalizeRoomInput,
  saveProfile,
  saveSession,
  saveSettings,
} from "../src/lib/storage.ts";
import { clipSwayDrive, idleSwayDrive } from "../src/lib/swayDrive.ts";
import {
  conditionForOutfit,
  OUTFIT_PALETTES,
  OUTFIT_STYLES,
  outfitColorAt,
  outfitGarmentAt,
  outfitStyleForCondition,
  type OutfitMetrics,
} from "../src/lib/outfits.ts";

const memory = new Map<string, string>();
const fakeStorage = {
  getItem: (key: string) => (memory.has(key) ? memory.get(key)! : null),
  setItem: (key: string, value: string) => {
    memory.set(key, String(value));
  },
  removeItem: (key: string) => {
    memory.delete(key);
  },
};

function installWindow() {
  memory.clear();
  (globalThis as Record<string, unknown>).window = { localStorage: fakeStorage };
}

function removeWindow() {
  delete (globalThis as Record<string, unknown>).window;
}

function seat(seatNumber: 0 | 1 | 2, overrides: Partial<LobbySeat> = {}): LobbySeat {
  return {
    seat: seatNumber,
    playerId: `player_${seatNumber}_0001`,
    name: `Player ${seatNumber + 1}`,
    avatar: {
      body: "average",
      skin: "tan",
      hairStyle: "short",
      hairColor: "jet",
      topColor: "teal",
      bottomColor: "charcoal",
      accentColor: "gold",
      accessory: "none",
      hat: "none",
    },
    isHost: seatNumber === 0,
    ready: seatNumber !== 0,
    connected: true,
    ...overrides,
  };
}

function lobby(seats: Array<LobbySeat | null>): LobbyView {
  return {
    code: "ABC234",
    status: "LOBBY",
    hostPlayerId: "player_0_0001",
    seats,
    ruleset: { id: "my-3p-kl", name: "KL", version: "1.0.0", minimumFan: 5, maximumPaidFan: 10, stake: 1 },
    settings: { turnSeconds: 25, nextHandSeconds: 12 },
    createdAt: 0,
  };
}

test("relative seats: next player sits on the right, previous on the left", () => {
  assert.equal(relativeSeat(0, 0), 0);
  assert.equal(relativeSeat(0, 1), 1);
  assert.equal(relativeSeat(0, 2), 2);
  assert.equal(relativeSeat(1, 0), 2);
  assert.equal(relativeSeat(1, 2), 1);
  assert.equal(relativeSeat(2, 0), 1);
});

test("matchWinner finds the top score and flags ties", () => {
  assert.deepEqual(matchWinner([12, 4, -16]), { seat: 0, tied: false });
  assert.deepEqual(matchWinner([-5, 18, 2]), { seat: 1, tied: false });
  assert.deepEqual(matchWinner([7, 7, -14]), { seat: 0, tied: true });
  assert.deepEqual(matchWinner([0, 0, 0]), { seat: 0, tied: true });
});

test("canHostStart needs three connected, ready players", () => {
  assert.equal(canHostStart(null).ok, false);
  assert.equal(canHostStart(lobby([seat(0), seat(1), null])).reason, "Waiting for 1 more player");
  assert.equal(canHostStart(lobby([seat(0), null, null])).reason, "Waiting for 2 more players");
  assert.equal(canHostStart(lobby([seat(0), seat(1), seat(2)])).ok, true);
  const notReady = lobby([seat(0), seat(1, { ready: false }), seat(2)]);
  assert.equal(canHostStart(notReady).ok, false);
  assert.match(canHostStart(notReady).reason, /Player 2/);
  const offline = lobby([seat(0), seat(1), seat(2, { connected: false })]);
  assert.equal(canHostStart(offline).reason, "Waiting for a player to reconnect");
});

test("labels and invite helpers", () => {
  assert.equal(windLabel("E"), "East");
  assert.equal(windLabel("N"), "North");
  assert.equal(inviteText("ABC234", "https://play.example/join?code=ABC234"), "Join my Maju-ng mahjong table. Room code ABC234. https://play.example/join?code=ABC234");
  assert.equal(joinUrl("ABC234", "https://play.example/"), "https://play.example/join?code=ABC234");
  assert.deepEqual(
    previewLines({
      rawFan: 14,
      paidFan: 10,
      fanItems: [
        { code: "ALL_TRIPLETS", label: "All Triplets", fan: 4 },
        { code: "EIGHT_FLOWERS", label: "Eight Flowers", fan: 10 },
      ],
      bombs: ["EIGHT_FLOWERS"],
    }),
    ["All Triplets +4", "Eight Flowers +10"],
  );
  // Engine-consistent fan items already carry Bomb rows, so they must not appear twice.
  const entries = fanEntries(
    [
      { code: "MOON_GRAB", label: "Moon Grab", fan: 10 },
      { code: "ALL_TRIPLETS", label: "All Triplets", fan: 4 },
    ],
    ["MOON_GRAB"],
    10,
  );
  assert.equal(entries.length, 2);
  assert.deepEqual(
    fanEntries([], ["SEVEN_FLOWERS", "MOON_GRAB"], 10),
    [
      { code: "SEVEN_FLOWERS", label: "Bomb · SEVEN_FLOWERS", fan: 10 },
      { code: "MOON_GRAB", label: "Bomb · MOON_GRAB", fan: 10 },
    ],
  );
});

test("storage: room code input and next-hand clamp", () => {
  assert.equal(normalizeRoomInput("ab-c2 34"), "ABC234");
  assert.equal(normalizeRoomInput("toolongcode"), "TOOLON");
  assert.equal(clampNextHandSeconds("999"), 120);
  assert.equal(clampNextHandSeconds("1"), 5);
  assert.equal(clampNextHandSeconds("abc"), 12);
  assert.equal(clampNextHandSeconds(17.6), 18);
});

test("storage: settings default safely and adult physics needs confirmation", () => {
  installWindow();
  try {
    const defaults = loadSettings();
    assert.deepEqual(defaults, DEFAULT_SETTINGS);
    assert.equal(defaults.adultPhysics, false);

    saveSettings({ ...DEFAULT_SETTINGS, adultConfirmed: false, adultPhysics: true, physicsSoftness: 9, physicsDamping: 0 });
    const gated = loadSettings();
    assert.equal(gated.adultConfirmed, false);
    assert.equal(gated.adultPhysics, false);
    assert.equal(gated.physicsSoftness, 2);
    assert.equal(gated.physicsDamping, 0.25);

    saveSettings({ ...DEFAULT_SETTINGS, adultConfirmed: true, adultPhysics: true, physicsCondition: "sports" });
    const confirmed = loadSettings();
    assert.equal(confirmed.adultPhysics, true);
    assert.equal(confirmed.physicsCondition, "sports");

    // Unknown values fall back to defaults rather than being trusted.
    memory.set("majung.settings.v1", JSON.stringify({ tableMode: "vr", quality: "ultra", physicsCondition: "x", adultConfirmed: "yes", adultPhysics: true }));
    const sanitized = loadSettings();
    assert.equal(sanitized.tableMode, "3d");
    assert.equal(sanitized.quality, "medium");
    assert.equal(sanitized.physicsCondition, "none");
    assert.equal(sanitized.adultConfirmed, false);
    assert.equal(sanitized.adultPhysics, false);

    // Phase 8 expressive avatar settings persist independently and clamp safely.
    assert.equal(defaults.avatarAnimations, true);
    assert.equal(defaults.avatarVoice, true);
    assert.equal(defaults.voiceCaptions, true);
    assert.equal(defaults.voiceVolume, 0.7);
    assert.equal(defaults.reactionFrequency, "normal");
    assert.equal(defaults.ambientSounds, true);
    saveSettings({
      ...DEFAULT_SETTINGS,
      avatarAnimations: false,
      avatarVoice: false,
      voiceCaptions: false,
      voiceVolume: 9,
      reactionFrequency: "extreme" as never,
      ambientSounds: false,
    });
    const expressive = loadSettings();
    assert.equal(expressive.avatarAnimations, false);
    assert.equal(expressive.avatarVoice, false);
    assert.equal(expressive.voiceCaptions, false);
    assert.equal(expressive.voiceVolume, 1);
    assert.equal(expressive.reactionFrequency, "normal");
    assert.equal(expressive.ambientSounds, false);
    memory.set("majung.settings.v1", JSON.stringify({ voiceVolume: "loud", reactionFrequency: "high" }));
    const clamped = loadSettings();
    assert.equal(clamped.voiceVolume, 0.7);
    assert.equal(clamped.reactionFrequency, "high");
  } finally {
    removeWindow();
  }
});

test("storage: profile, player id and session round trips", () => {
  installWindow();
  try {
    saveProfile({ name: "  Ali\t bin Abu  ", avatar: { ...seat(0).avatar, body: "giant", hat: "cap" } });
    const profile = loadProfile();
    assert.equal(profile.name, "Ali bin Abu");
    assert.equal(profile.avatar.body, "average");
    assert.equal(profile.avatar.hat, "cap");

    const id = loadPlayerId();
    assert.match(id, /^[A-Za-z0-9_-]{8,64}$/);
    assert.equal(loadPlayerId(), id);

    saveSession({
      roomCode: "ABC234",
      playerId: id,
      resumeKey: "0123456789abcdef0123456789abcdef",
      reconnectionToken: "abc:token",
      name: "Ali",
      avatar: profile.avatar,
      savedAt: 123,
    });
    const session = loadSession("ABC234");
    assert.ok(session);
    assert.equal(session?.reconnectionToken, "abc:token");
    assert.equal(session?.name, "Ali");
    assert.equal(loadSession("ZZZZZZ"), null);

    saveSession({
      roomCode: "SHORT1",
      playerId: id,
      resumeKey: "tiny",
      name: "Ali",
      avatar: profile.avatar,
      savedAt: 1,
    });
    assert.equal(loadSession("SHORT1"), null);

    clearSession("ABC234");
    assert.equal(loadSession("ABC234"), null);
  } finally {
    removeWindow();
  }
});

test("storage: without window nothing throws", () => {
  removeWindow();
  assert.equal(loadSession("ABC234"), null);
  assert.equal(loadProfile().avatar.body, "average");
  assert.equal(loadSettings().sound, true);
});

test("clip sway drives are finite nine-value loops for every clip", () => {
  for (const clip of ["idle", "thinking", "react", "win", "lose", "draw", "discard"] as const) {
    const drive = clipSwayDrive(clip, 1.7);
    assert.ok(drive.length >= 20, `${clip} has enough frames`);
    for (const frame of drive) {
      assert.equal(frame.length, 9);
      assert.ok(frame.every((value) => Number.isFinite(value)), `${clip} frame finite`);
    }
    assert.notDeepEqual(clipSwayDrive(clip, 1.7), clipSwayDrive(clip, 3.4));
  }
  const win = clipSwayDrive("win", 0);
  const idle = clipSwayDrive("idle", 0);
  assert.notDeepEqual(win, idle);
});

test("idle sway drive produces a looping nine-value frame list", () => {
  const drive = idleSwayDrive(24, 30);
  assert.equal(drive.length, 24);
  for (const frame of drive) {
    assert.equal(frame.length, 9);
    assert.ok(frame.every((value) => Number.isFinite(value)));
  }
  // Breathing/sway must actually move the thorax relative to standing still.
  const magnitude = Math.hypot(...drive[6]);
  assert.ok(magnitude > 0.0001);
});

test("clothing previews map to physics conditions and paint distinct outfits", () => {
  assert.equal(outfitStyleForCondition("none"), "light");
  assert.equal(outfitStyleForCondition("bra"), "bra");
  assert.equal(outfitStyleForCondition("sports"), "sports");
  assert.equal(outfitStyleForCondition("bikini"), "bikini");
  assert.equal(conditionForOutfit("light"), "none");
  assert.equal(conditionForOutfit("bikini"), "bikini");
  for (const style of OUTFIT_STYLES) {
    assert.equal(outfitStyleForCondition(style.condition), style.id);
  }

  const metrics: OutfitMetrics = {
    armSpan: 0.172,
    hipY: 0.923,
    waistY: 1.168,
    chestY: 1.248,
    shoulderY: 1.38,
    neckY: 1.454,
    kneeY: 0.499,
    ankleY: 0.1,
    chestX: 0.074,
    hipHalf: 0.174,
    waistHalf: 0.128,
    chestHalf: 0.188,
  };
  const skin = [199, 145, 111] as const;
  const at = (x: number, y: number, z: number, style: "light" | "bra" | "sports" | "bikini") =>
    outfitColorAt(x, y, z, metrics, style, skin);

  // Chest front shows the selected garment; arms stay bare skin.
  for (const style of ["light", "bra", "sports", "bikini"] as const) {
    assert.deepEqual(at(0.074, 1.248, 0.1, style), OUTFIT_PALETTES[style].top, style);
    assert.deepEqual(at(0.32, 1.38, 0, style), skin, style);
  }
  // Light clothing covers the belly with a tank top, while bra/bikini leave midriff bare.
  assert.deepEqual(at(0, 1.12, 0.1, "light"), OUTFIT_PALETTES.light.top);
  assert.deepEqual(at(0, 1.12, 0.1, "bra"), skin);
  assert.deepEqual(at(0, 1.12, 0.1, "bikini"), skin);
  // Hips are covered in every style and shoes stay dark.
  assert.deepEqual(at(0, 0.9, 0.08, "light"), OUTFIT_PALETTES.light.bottom);
  assert.deepEqual(at(0, 0.9, 0.08, "bra"), OUTFIT_PALETTES.bra.bottom);
  assert.deepEqual(at(0.1, 0.09, 0.08, "sports"), OUTFIT_PALETTES.sports.shoe);
  // Bare arm/wrist is not a garment, and masculine bra/bikini settings omit the top.
  assert.equal(outfitGarmentAt(0.32, 1.38, 0, metrics, "bra"), null);
  assert.equal(outfitGarmentAt(0.074, 1.248, 0.1, metrics, "bra", true), null);
  assert.deepEqual(
    outfitGarmentAt(0.074, 1.248, 0.1, metrics, "sports", true),
    OUTFIT_PALETTES.light.top,
  );
});
