/**
 * TypeScript port of NatuPy's drive.py (MIT License, Copyright (c) 2026 るー).
 * Turns an animated thorax into the nine-value drive of SwayModel.
 */
import { GRAVITY } from "./model";

export const ARM_SWING_DEG = 62.0;

export type Mat3 = [number[], number[], number[]];
export type Vec3Like = ArrayLike<number>;

/** Arm input from the upper-arm angles seen from the thorax (degrees, hanging = 0, forward = +). */
export function armSwing(leftDeg: number, rightDeg: number): number {
  return Math.max(-1.0, Math.min(1.0, (leftDeg - rightDeg) / ARM_SWING_DEG));
}

/**
 * Return one nine-number drive per frame.
 *
 * positions: world position of the thorax origin (m, y up).
 * rotations: 3x3 matrices whose columns are the body's left, up and forward axes in the world.
 * loop: the frame after the last one is the first one again (in-place cycle).
 */
export function driveFromPoses(
  positions: ArrayLike<Vec3Like>,
  rotations: ArrayLike<Mat3>,
  fps: number,
  loop = false,
): number[][] {
  const n = positions.length;
  if (n !== rotations.length || n < 3 || !(fps > 0)) {
    throw new Error("need at least 3 frames, as many rotations as positions, and fps > 0");
  }
  if (loop) {
    const pad = 12;
    const index: number[] = [];
    for (let i = -pad; i < n + pad; i++) index.push(((i % n) + n) % n);
    const pos = index.map((i) => positions[i]);
    const rot = index.map((i) => rotations[i]);
    const full = driveFromPoses(pos, rot, fps, false);
    return full.slice(pad, pad + n);
  }
  const h = 1.0 / fps;
  const axes: number[][] = [0, 1, 2].map((axis) =>
    splineSecondDerivative(Array.from({ length: n }, (_, i) => Number(positions[i][axis])), h),
  );
  const acc: number[][] = Array.from({ length: n }, (_, i) => [axes[0][i], axes[1][i], axes[2][i]]);

  const turn: number[][] = [];
  for (let i = 0; i < n - 1; i++) {
    const rel = relative(rotations[i], rotations[i + 1]);
    const rv = rotationVector(rel);
    turn.push(rv.map((x) => x / h));
  }

  const omega: number[][] = [];
  omega.push(turn[0]);
  for (let i = 0; i < turn.length - 1; i++) {
    omega.push([0, 1, 2].map((k) => (turn[i][k] + turn[i + 1][k]) / 2));
  }
  omega.push(turn[turn.length - 1]);

  const alphaRaw: number[][] = [];
  for (let i = 0; i < turn.length - 1; i++) {
    alphaRaw.push([0, 1, 2].map((k) => (turn[i + 1][k] - turn[i][k]) / h));
  }
  const alpha: number[][] = [alphaRaw[0], ...alphaRaw, alphaRaw[alphaRaw.length - 1]];

  const out: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = acc[i];
    const r = rotations[i];
    const w = omega[i];
    const dw = alpha[i];
    const world = [-a[0], -a[1] - GRAVITY, -a[2]];
    const body: number[] = [];
    for (let axis = 0; axis < 3; axis++) {
      let sum = 0;
      for (let j = 0; j < 3; j++) sum += r[j][axis] * world[j];
      body.push(sum);
    }
    out.push([...body, ...w, ...dw]);
  }
  return out;
}

/** a^T b: the rotation from frame a to frame b, seen from the body. */
function relative(a: Mat3, b: Mat3): Mat3 {
  const out: Mat3 = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let sum = 0;
      for (let k = 0; k < 3; k++) sum += a[k][i] * b[k][j];
      out[i][j] = sum;
    }
  }
  return out;
}

function rotationVector(r: Mat3): number[] {
  const axis = [r[2][1] - r[1][2], r[0][2] - r[2][0], r[1][0] - r[0][1]];
  const sine = Math.sqrt(axis.reduce((s, t) => s + t * t, 0)) / 2;
  const angle = Math.atan2(sine, (r[0][0] + r[1][1] + r[2][2] - 1) / 2);
  const k = angle < 1e-6 ? 0.5 : angle / (2 * sine);
  return axis.map((t) => k * t);
}

/** Second derivatives of the cubic spline through y; the end frames repeat their neighbours. */
function splineSecondDerivative(y: number[], h: number): number[] {
  const n = y.length;
  const c = new Array<number>(n).fill(0);
  const d = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const m = 4 - c[i - 1];
    c[i] = 1 / m;
    d[i] = (6 * (y[i + 1] - 2 * y[i] + y[i - 1]) / (h * h) - d[i - 1]) / m;
  }
  const s = new Array<number>(n).fill(0);
  for (let i = n - 2; i > 0; i--) {
    s[i] = d[i] - c[i] * s[i + 1];
  }
  s[0] = s[1];
  s[n - 1] = s[n - 2];
  return s;
}
