import { driveFromPoses, type Mat3 } from "@maju-ng/avatar-physics";
import type { AvatarClipId } from "@maju-ng/avatar-system";

export const DRIVE_FPS = 30;

export type SwayPointPositions = Record<string, [number, number, number]>;

interface DriveProfile {
  /** Frames in one loop at DRIVE_FPS. */
  frames: number;
  /** Oscillation cycles per loop. */
  cycles: number;
  bob: number;
  swayX: number;
  swayZ: number;
  roll: number;
  pitch: number;
  /** Slow lean offset in radians (not periodic, used for losing/thinking). */
  lean?: number;
}

// The NatuPy model responds to thorax acceleration and rotation, so the drive is
// derived from the same marionette-like body motion that moves the avatar.
const PROFILES: Record<AvatarClipId, DriveProfile> = {
  idle: { frames: 60, cycles: 3, bob: 0.026, swayX: 0.007, swayZ: 0.004, roll: 0.075, pitch: 0.025 },
  thinking: { frames: 60, cycles: 2, bob: 0.016, swayX: 0.004, swayZ: 0.003, roll: 0.06, pitch: 0.055 },
  react: { frames: 36, cycles: 3, bob: 0.03, swayX: 0.006, swayZ: 0.004, roll: 0.05, pitch: 0.03 },
  win: { frames: 45, cycles: 4, bob: 0.045, swayX: 0.008, swayZ: 0.005, roll: 0.06, pitch: 0.03 },
  lose: { frames: 60, cycles: 2, bob: 0.012, swayX: 0.003, swayZ: 0.003, roll: 0.04, pitch: 0.08 },
  draw: { frames: 24, cycles: 1, bob: 0.018, swayX: 0.004, swayZ: 0.003, roll: 0.03, pitch: 0.05 },
  discard: { frames: 24, cycles: 1, bob: 0.025, swayX: 0.004, swayZ: 0.004, roll: 0.04, pitch: 0.09 },
};

function buildDrive(profile: DriveProfile, phase = 0): number[][] {
  const positions: Array<[number, number, number]> = [];
  const rotations: Mat3[] = [];
  for (let i = 0; i < profile.frames; i++) {
    const angle = (Math.PI * 2 * profile.cycles * i) / profile.frames + phase;
    positions.push([
      0.006 * Math.sin(angle + 1.1),
      1.12 + profile.bob * Math.sin(angle + phase * 0.25),
      0.004 * Math.cos(angle + 0.4),
    ]);
    const roll = profile.roll * Math.sin(angle + 0.6) + (profile.lean ?? 0) * 0.35;
    const pitch = profile.pitch * Math.sin(angle - 0.3) + (profile.lean ?? 0);
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    // Columns are the body's left, up and forward axes in world space.
    rotations.push([
      [cr, sr, 0],
      [-sr * cp, cr * cp, sp],
      [sr * sp, -cr * sp, cp],
    ]);
  }
  return driveFromPoses(positions, rotations, DRIVE_FPS, true);
}

const clipDriveCache = new Map<string, number[][]>();

/**
 * Looping nine-value thorax drive for an avatar animation clip. A small phase
 * offset per seed keeps several local animations from looking identical.
 */
export function clipSwayDrive(clip: AvatarClipId, seed = 0): number[][] {
  const phase = (seed * 1.37) % (Math.PI * 2);
  const key = `${clip}:${phase.toFixed(3)}`;
  const cached = clipDriveCache.get(key);
  if (cached) return cached;
  const drive = buildDrive(PROFILES[clip] ?? PROFILES.idle, phase);
  clipDriveCache.set(key, drive);
  return drive;
}

/** Kept for tests/tools: a generic looping breathing drive. */
export function idleSwayDrive(frames = 48, fps = 30): number[][] {
  const positions: Array<[number, number, number]> = [];
  const rotations: Mat3[] = [];
  for (let i = 0; i < frames; i++) {
    const t = (i / frames) * Math.PI * 2;
    positions.push([0.008 * Math.sin(t), 1.12 + 0.012 * Math.sin(2 * t + 0.4), 0.005 * Math.cos(t)]);
    const roll = 0.04 * Math.sin(t);
    const pitch = 0.02 * Math.sin(2 * t + 0.6);
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    rotations.push([
      [cr, sr, 0],
      [-sr * cp, cr * cp, sp],
      [sr * sp, -cr * sp, cp],
    ]);
  }
  return driveFromPoses(positions, rotations, fps, true);
}

/** Difference between a displaced point and its rest position, in metres. */
export function pointOffset(
  positions: SwayPointPositions,
  rest: SwayPointPositions,
  point: string,
): [number, number, number] {
  const p = positions[point];
  const r = rest[point];
  if (!p || !r) return [0, 0, 0];
  return [p[0] - r[0], p[1] - r[1], p[2] - r[2]];
}
