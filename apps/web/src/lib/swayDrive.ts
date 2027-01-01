import { driveFromPoses, type Mat3 } from "@maju-ng/avatar-physics";

/**
 * Builds one looping nine-value thorax drive for the local avatar's idle
 * breathing motion. The drive is derived from sampled thorax positions and
 * orientation matrices exactly like an animated body would be.
 */
export function idleSwayDrive(frames = 48, fps = 30): number[][] {
  const positions: Array<[number, number, number]> = [];
  const rotations: Mat3[] = [];
  for (let i = 0; i < frames; i++) {
    const t = (i / frames) * Math.PI * 2;
    positions.push([0.008 * Math.sin(t), 1.12 + 0.003 * Math.sin(2 * t + 0.4), 0.005 * Math.cos(t)]);
    // Small roll (lean left/right) and pitch (breathing forward/back).
    const roll = 0.025 * Math.sin(t);
    const pitch = 0.014 * Math.sin(2 * t + 0.6);
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    // Columns are body left, up and forward expressed in world space.
    rotations.push([
      [cr, sr, 0],
      [-sr * cp, cr * cp, sp],
      [sr * sp, -cr * sp, cp],
    ]);
  }
  return driveFromPoses(positions, rotations, fps, true);
}

export type SwayPointPositions = Record<string, [number, number, number]>;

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
