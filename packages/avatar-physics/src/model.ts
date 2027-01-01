/**
 * TypeScript port of NatuPy's reduced-order soft-body model (MIT License,
 * Copyright (c) 2026 るー, https://github.com/.../NatuPy — see NATUPY_LICENSE).
 *
 * Units are SI (m, s, rad). Thorax frame: x = body's left, y = up, z = forward.
 * The model describes and may only be attached to adult bodies. Callers must
 * pass `adult: true`; anything else throws NotAdultError.
 *
 * This file is a numerical port: arithmetic order follows the reference
 * implementation in /tmp/NatuPy/src/natupy/model.py so outputs match the
 * Python golden fixtures within 1e-6 mm.
 */

export const GRAVITY = 9.80665;
export const VOLUMES_ML = [100, 200, 300, 400, 534.21, 635.07, 743.54, 859.93, 984.55] as const;
export const MAX_VOLUME_ML = VOLUMES_ML[VOLUMES_ML.length - 1];
export const CONDITIONS = ["none", "bra", "sports", "bikini"] as const;
export const POINTS = [
  "T1", "T2", "U1", "U2", "U3", "U4", "U5", "M1", "M2", "M3", "M4", "M5",
  "N1", "N2", "N3", "N4", "N5", "B2", "B3",
] as const;
export const AT_REST = [0.0, -GRAVITY, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0] as const;
export const SOFTNESS_RANGE = [1.0, 2.0] as const;
export const DAMPING_RANGE = [0.25, 1.0] as const;

export type Point = (typeof POINTS)[number];
export type Condition = (typeof CONDITIONS)[number];
export type Side = "L" | "R";
export type VolumeMl = (typeof VOLUMES_ML)[number];
export type Vec3 = [number, number, number];
export type Displacement = Record<Point, Vec3>;

const ALIASES: Record<string, Condition> = {
  "なし": "none",
  "ブラ": "bra",
  "スポブラ": "sports",
  "ビキニ": "bikini",
};

const DOF = 5;
const MAX_STEP = 0.002;
const REFERENCE_ML = 743.54;

export class NotAdultError extends Error {
  constructor(message = "This model is for adult bodies only. Pass adult: true to confirm.") {
    super(message);
    this.name = "NotAdultError";
  }
}

export interface StrapCoefficients {
  direction: number[];
  slack: number;
  damping: number;
}

export interface DynamicsCoefficients {
  center: number[];
  force: number[][];
  spin: number[][];
  spin_squared: number[][];
  arm: number[];
  stiffness: number[][];
  damping: number[][];
  straps: StrapCoefficients[];
  corner: number;
  stop: { radius: number; stiffness: number };
}

export interface ReadoutPoint {
  rest: number[];
  limit: number;
  weights: number[][];
}

export interface Readout400BraCoefficients {
  tau?: number[];
  memory: { tau: number[]; level: number; arm_weight: number };
  memory_weights: number[][];
  state_weights: number[][];
  vertical: number[];
  vertical_level: number;
  vertical_soften: number;
  energy_lag?: number;
  [key: string]: unknown;
}

export interface SwayCoefficients {
  volume_ml: number;
  condition: string;
  dynamics: DynamicsCoefficients;
  readout: {
    bend_limit: number;
    points: Record<string, ReadoutPoint>;
  };
  history: {
    weights: number[][];
    cap_mm: number;
  };
  readout400?: Readout400BraCoefficients;
}

export interface SwayOptions {
  /** Must be literally true. The model may only be attached to adult bodies. */
  adult: boolean;
  side?: Side;
  softness?: number;
  damping?: number;
}

export type Drive = ReadonlyArray<number> & { length: 9 };

function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

function cross(a: ArrayLike<number>, b: ArrayLike<number>): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function saturate(x: number): number {
  return x / Math.sqrt(1.0 + x * x);
}

function hinge(x: number, w: number): number {
  return 0.5 * (x + Math.sqrt(x * x + w * w));
}

function hingeSlope(x: number, w: number): number {
  return 0.5 * (1.0 + x / Math.sqrt(x * x + w * w));
}

/** Accurate exp(x) - 1, avoiding cancellation for small |x|. */
function expm1(x: number): number {
  if (x === 0) return 0;
  if (Math.abs(x) < 1e-5) {
    return x + 0.5 * x * x + (x * x * x) / 6 + (x * x * x * x) / 24;
  }
  return Math.exp(x) - 1;
}

function lag(y: number[], u0: number[], u1: number[], dt: number, tau: number): number[] {
  const q = dt / tau;
  const e = Math.exp(-q);
  const m = -expm1(-q) / q;
  const out = new Array<number>(y.length);
  for (let i = 0; i < y.length; i++) {
    out[i] = e * y[i] + (m - e) * u0[i] + (1.0 - m) * u1[i];
  }
  return out;
}

class Dynamics {
  c: DynamicsCoefficients;
  center: number[];
  force: number[][];
  spin: number[][];
  spinSquared: number[][];
  arm: number[];
  corner: number;
  stopRadius: number;
  stopStiffness: number;
  stiffness: number[][] = [];
  damping: number[][] = [];
  straps: Array<{ direction: number[]; slack: number; damping: number; preload: number }> = [];
  z: number[] = [0, 0, 0, 0, 0];
  v: number[] = [0, 0, 0, 0, 0];

  constructor(c: DynamicsCoefficients) {
    this.c = c;
    this.center = c.center;
    this.force = c.force;
    this.spin = c.spin;
    this.spinSquared = c.spin_squared;
    this.arm = c.arm;
    this.corner = c.corner;
    this.tune(1.0, 1.0);
    this.stopRadius = c.stop.radius;
    this.stopStiffness = c.stop.stiffness;
    this.z = [0, 0, 0, 0, 0];
    this.v = [0, 0, 0, 0, 0];
  }

  tune(softness: number, damping: number): void {
    const c = this.c;
    const k = 1 / Math.sqrt(softness);
    this.stiffness = c.stiffness.map((row) => row.map((x) => x / softness));
    this.damping = c.damping.map((row) => row.map((x) => x * damping));
    this.straps = c.straps.map((s) => ({
      direction: s.direction.map((x) => x * k),
      slack: s.slack,
      damping: s.damping * damping,
      preload: hinge(-s.slack, this.corner),
    }));
  }

  step(dt: number, drive0: number[], drive1: number[], arm0: number, arm1: number): void {
    const n = Math.max(1, Math.ceil(dt / MAX_STEP - 1e-9));
    for (let i = 0; i < n; i++) {
      const q = (i + 0.5) / n;
      const drive: number[] = [];
      for (let k = 0; k < drive0.length; k++) drive.push(drive0[k] + (drive1[k] - drive0[k]) * q);
      this.substep(dt / n, drive, arm0 + (arm1 - arm0) * q);
    }
  }

  private substep(h: number, drive: number[], arm: number): void {
    const z = this.z;
    const v = this.v;
    const f = [drive[0], drive[1], drive[2]];
    const w = [drive[3], drive[4], drive[5]];
    const a = [drive[6], drive[7], drive[8]];

    const r: number[] = [];
    const rv: number[] = [];
    for (let i = 0; i < 3; i++) {
      let ri = this.center[i];
      let rvi = 0;
      for (let k = 0; k < DOF; k++) {
        ri += this.force[k][i] * z[k];
        rvi += this.force[k][i] * v[k];
      }
      r.push(ri);
      rv.push(rvi);
    }
    const euler = cross(a, r);
    const wCrossR = cross(w, r);
    const centrifugal = cross(w, wCrossR);
    const coriolis = cross(w, rv);
    const u: number[] = [0, 0, 0];
    for (let i = 0; i < 3; i++) u[i] = f[i] - euler[i] - centrifugal[i] - 2 * coriolis[i];
    u[1] += GRAVITY;

    const ww = [w[0] * w[0], w[1] * w[1], w[2] * w[2], w[0] * w[1], w[1] * w[2], w[0] * w[2]];
    const g: number[] = [];
    for (let k = 0; k < DOF; k++) {
      let gk = this.arm[k] * arm + dot(this.spinSquared[k], ww);
      for (let i = 0; i < 3; i++) gk += this.force[k][i] * u[i] + this.spin[k][i] * a[i];
      gk -= dot(this.stiffness[k], z);
      g.push(gk);
    }

    const m: number[][] = [];
    for (let k = 0; k < DOF; k++) {
      const row: number[] = [];
      for (let j = 0; j < DOF; j++) row.push((k === j ? 1.0 : 0.0) + h * this.damping[k][j]);
      m.push(row);
    }
    for (const strap of this.straps) {
      const direction = strap.direction;
      const stretch = dot(direction, z) - strap.slack;
      const tension = hinge(stretch, this.corner) - strap.preload;
      const hd = h * strap.damping * hingeSlope(stretch, this.corner);
      for (let k = 0; k < DOF; k++) {
        g[k] -= direction[k] * tension;
        for (let j = 0; j < DOF; j++) m[k][j] += hd * direction[k] * direction[j];
      }
    }

    const size = Math.sqrt(dot(z, z));
    if (size > this.stopRadius) {
      for (let k = 0; k < DOF; k++) {
        g[k] -= (this.stopStiffness * (size - this.stopRadius)) / size * z[k];
      }
    }
    const y = new Array<number>(DOF);
    for (let k = 0; k < DOF; k++) y[k] = v[k] + h * g[k];
    this.v = solve(m, y);
    this.z = z.map((zk, k) => zk + h * this.v[k]);
  }
}

function solve(m: number[][], y: number[]): number[] {
  const n = y.length;
  for (let k = 0; k < n; k++) {
    for (let j = k + 1; j < n; j++) {
      const q = m[j][k] / m[k][k];
      for (let i = k; i < n; i++) m[j][i] -= q * m[k][i];
      y[j] -= q * y[k];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let k = n - 1; k >= 0; k--) {
    let sum = 0;
    for (let j = k + 1; j < n; j++) sum += m[k][j] * x[j];
    x[k] = (y[k] - sum) / m[k][k];
  }
  return x;
}

class History {
  static LAGS = [0.018, 0.075, 0.24];
  static CASCADE = 0.030;
  last: number[] | null = null;
  single: number[][] = [];
  triple: number[][] = [];

  static features(d: number[], p: number): number[] {
    const a = saturate(d[0] / 5);
    const b = saturate((d[1] + GRAVITY) / 5);
    const c = saturate(d[2] / 5);
    const u = saturate(d[3] / 2.5);
    const v = saturate(d[4] / 2.5);
    const w = saturate(d[5] / 2.5);
    const x = saturate(d[6] / 25);
    const y = saturate(d[7] / 25);
    const z = saturate(d[8] / 25);
    return [
      a, b, c, p, p * Math.abs(p), p * p, b * Math.abs(b), a * a, c * c, b * p, u, v, w, x, y, z,
      v * v, v * w, u * v, u * u, w * w, y * y, y * v, v * p, y * p, u * p, w * p,
      v * a, v * b, v * c, y * a, y * b, y * c, Math.abs(v) * v, Math.abs(y) * y, y * z, v * z, y * w, x * v,
      v * v * v, v * v * y, y * y * v, b * b, b * c, a * c, a * b, p * a, p * c, p * y * y,
    ];
  }

  step(dt: number, d: number[], p: number): number[] {
    const f = History.features(d, p);
    if (this.last === null) {
      this.single = [f, f, f];
      this.triple = [f, f, f];
    } else {
      this.single = this.single.map((s, i) => lag(s, this.last!, f, dt, History.LAGS[i]));
      let before = this.last;
      let now = f;
      const nextTriple: number[][] = [];
      for (const stage of this.triple) {
        const next = lag(stage, before, now, dt, History.CASCADE);
        before = stage;
        now = next;
        nextTriple.push(now);
      }
      this.triple = nextTriple;
    }
    this.last = f;
    return [...this.single[0], ...this.single[1], ...this.single[2], ...this.triple[2]];
  }
}

class Readout400Bra {
  static ENERGY_LAG = 0.13;
  tau: number[];
  level: number;
  armWeight: number;
  memoryWeights: number[][];
  stateWeights: number[][];
  vertical: number[];
  verticalLevel: number;
  soften: number;
  last: [number[], number] | null = null;
  energy = 0;
  lags: number[][] = [];

  constructor(c: Readout400BraCoefficients) {
    this.tau = c.memory.tau;
    this.level = c.memory.level;
    this.armWeight = c.memory.arm_weight;
    this.memoryWeights = c.memory_weights;
    this.stateWeights = c.state_weights;
    this.vertical = c.vertical;
    this.verticalLevel = c.vertical_level;
    this.soften = c.vertical_soften;
  }

  step(dt: number, d: number[], p: number, z: number[], v: number[], xyz: number[]): number[] {
    const x = [p, d[0], d[1] + GRAVITY, d[2], d[6] * 0.1, d[7] * 0.1, d[8] * 0.1];
    let energyDot = 0;
    for (let i = 1; i < x.length; i++) energyDot += x[i] * x[i];
    const energy = energyDot + this.armWeight * p * p;
    if (this.last === null) {
      this.energy = energy;
      this.lags = [x, x, x];
    } else {
      const [lastX, lastEnergy] = this.last;
      this.energy = lag([this.energy], [lastEnergy], [energy], dt, Readout400Bra.ENERGY_LAG)[0];
      this.lags = this.lags.map((s, i) => lag(s, lastX, x, dt, this.tau[i]));
    }
    this.last = [x, energy];
    const q = this.energy;
    const [a, b, c] = this.lags;

    // 1. Arm swing and slow inputs, faded out for vigorous motion.
    const gate = 1 / (1 + Math.max(0.0, q) / (this.level * this.level));
    const arm = [a[0], b[0], c[0], p - a[0]];
    const f: number[] = [...arm];
    for (const s of this.lags) f.push(s[0] * Math.abs(s[0]));
    for (const s of this.lags) f.push(s[0] * s[0]);
    for (const t of arm) f.push(gate * t);
    for (const s of [a, b]) for (let i = 1; i < s.length; i++) f.push(gate * s[i] * 0.1);
    let out = xyz.map((t, idx) => t + 0.001 * dot(f, this.memoryWeights[idx]));

    // 2. For gentle motion the vertical response becomes a scaled copy of the base model.
    const weight = 1 / (1 + Math.pow(Math.max(0.0, q) / (this.verticalLevel * this.verticalLevel), 2));
    for (let i = 0; i < this.vertical.length; i++) {
      const k = 3 * i + 1;
      out[k] += weight * ((1 + this.vertical[i]) * xyz[k] - out[k]);
    }

    // 3. State-dependent terms.
    const fs: number[] = [];
    for (const t of z) fs.push(saturate(t / 0.009));
    for (const t of v) fs.push(saturate(t / 0.28));
    fs.push(p, a[0], b[0], c[0], Math.abs(p) * p, p * p);
    for (const s of [a, b]) for (let i = 1; i < s.length; i++) fs.push(s[i] * 0.1);
    out = out.map((t, idx) => t + 0.001 * dot(this.stateWeights[idx], fs));
    const ratio = 1 - this.soften / (1 + Math.pow(q / 16, 2));
    return out.map((t, i) => (i % 3 === 1 ? t * ratio : t));
  }
}

export class SwayModel {
  readonly volumeMl: number;
  readonly condition: Condition;
  readonly side: Side;
  readonly rest: Displacement;
  softness = 1.0;
  damping = 1.0;
  private c: SwayCoefficients;
  private sign: number;
  private points: ReadoutPoint[];
  private dynamics!: Dynamics;
  private history!: History;
  private extra: Readout400Bra | null = null;
  private force: number[] = [0, 0, 0];
  private last: [number[], number] | null = null;

  constructor(
    volumeMl: number,
    condition: string,
    options: SwayOptions,
    coefficients: SwayCoefficients,
  ) {
    if (options?.adult !== true) {
      throw new NotAdultError();
    }
    const alias = ALIASES[condition] ?? condition;
    if (!CONDITIONS.includes(alias as Condition)) {
      throw new Error(`condition must be one of ${CONDITIONS.join(", ")}: ${JSON.stringify(condition)}`);
    }
    if (!VOLUMES_ML.includes(volumeMl as VolumeMl)) {
      throw new Error(
        `volume_ml must be one of ${VOLUMES_ML.join(", ")} (one breast, largest ${MAX_VOLUME_ML} mL): ${String(volumeMl)}`,
      );
    }
    const side = options.side ?? "L";
    if (side !== "L" && side !== "R") {
      throw new Error(`side must be 'L' or 'R': ${JSON.stringify(side)}`);
    }
    this.volumeMl = Number(volumeMl);
    this.condition = alias as Condition;
    this.side = side;
    this.c = coefficients;
    if (!this.c || typeof this.c !== "object" || !this.c.dynamics || !this.c.readout || !this.c.history) {
      throw new Error("Invalid SwayModel coefficients");
    }
    this.sign = side === "L" ? 1.0 : -1.0;
    this.points = POINTS.map((k) => {
      const p = this.c.readout.points[k];
      if (!p) throw new Error(`Coefficient file is missing readout point ${k}`);
      return p;
    });
    const rest = {} as Displacement;
    for (let i = 0; i < POINTS.length; i++) {
      const p = this.points[i];
      rest[POINTS[i]] = [this.sign * p.rest[0], p.rest[1], p.rest[2]];
    }
    this.rest = rest;
    this.tune({
      softness: options.softness ?? 1.0,
      damping: options.damping ?? 1.0,
    });
    this.reset();
  }

  /**
   * Change softness and/or damping. Python: tune(softness=None, damping=None).
   * This may be done in the middle of a motion.
   */
  tune(options: { softness?: number; damping?: number } = {}): void {
    const next: [string, number, readonly [number, number]][] = [
      ["softness", options.softness === undefined ? this.softness : options.softness, SOFTNESS_RANGE],
      ["damping", options.damping === undefined ? this.damping : options.damping, DAMPING_RANGE],
    ];
    for (const [name, x, [low, high]] of next) {
      if (!(x >= low && x <= high)) {
        throw new Error(`${name} must be within ${low} to ${high}: ${String(x)}`);
      }
    }
    this.softness = Number(next[0][1]);
    this.damping = Number(next[1][1]);
    if (this.dynamics) this.dynamics.tune(this.softness, this.damping);
  }

  /** Return to standing still. Call before an unrelated motion. */
  reset(): void {
    this.dynamics = new Dynamics(this.c.dynamics);
    this.dynamics.tune(this.softness, this.damping);
    this.history = new History();
    this.extra = this.c.readout400 ? new Readout400Bra(this.c.readout400) : null;
    this.force = [0, 0, 0];
    this.last = null;
  }

  /**
   * Advance by dt seconds and return the displacement of each point from
   * standing, in metres. `drive` is the nine-value thorax drive:
   * specific force (gravity - acceleration), angular velocity, angular acceleration.
   * `arm` is arm swing in [-1, 1]. Input is taken as linear between calls; the
   * first call only sets the starting input.
   */
  step(dt: number, drive: ArrayLike<number>, arm = 0.0): Displacement {
    if (!Array.isArray(drive) && !ArrayBuffer.isView(drive)) {
      throw new Error("step() needs a nine-value drive");
    }
    const d = Array.from(drive as ArrayLike<number>, (x) => Number(x));
    const p = Number(arm);
    if (d.length !== 9 || !(dt > 0) || ![dt, p, ...d].every((x) => Number.isFinite(x))) {
      throw new Error("step() needs dt > 0 and nine finite drive values");
    }
    if (Math.abs(p) > 1.00001) {
      throw new Error(`arm must be within -1 to 1: ${String(arm)}`);
    }
    let dd = d;
    let pp = p;
    if (this.side === "R") {
      dd = [-d[0], d[1], d[2], d[3], -d[4], -d[5], d[6], -d[7], -d[8]];
      pp = -p;
    }
    if (this.last !== null) {
      const [d0, p0] = this.last;
      this.dynamics.step(dt, d0, dd, p0, pp);
      if (!nearlyEqual(this.volumeMl, REFERENCE_ML)) {
        this.force = lag(this.force, this.forceAtRest(d0), this.forceAtRest(dd), dt, 0.015);
      }
    }
    this.last = [dd, pp];
    let out = this.read(pp);
    if (this.extra) {
      out = this.extra.step(dt, dd, pp, this.dynamics.z, this.dynamics.v, out);
    }
    const history = this.history.step(dt, dd, pp);
    const cap = this.c.history.cap_mm;
    const weights = this.c.history.weights;
    out = out.map((x, idx) => x + 0.001 * Math.max(-cap, Math.min(cap, dot(weights[idx], history))));
    const result = {} as Displacement;
    for (let i = 0; i < POINTS.length; i++) {
      result[POINTS[i]] = [this.sign * out[3 * i], out[3 * i + 1], out[3 * i + 2]];
    }
    return result;
  }

  /** Add a displacement returned by step() to the standing shape. */
  positions(displacement: Displacement): Displacement {
    const result = {} as Displacement;
    for (const k of POINTS) {
      result[k] = [
        this.rest[k][0] + displacement[k][0],
        this.rest[k][1] + displacement[k][1],
        this.rest[k][2] + displacement[k][2],
      ];
    }
    return result;
  }

  private forceAtRest(d: number[]): number[] {
    const r = this.dynamics.center;
    const w = d.slice(3, 6);
    const euler = cross(d.slice(6, 9), r);
    const centrifugal = cross(w, cross(w, r));
    return [0, 1, 2].map((i) => d[i] - euler[i] - centrifugal[i] + (i === 1 ? GRAVITY : 0.0));
  }

  private read(p: number): number[] {
    const z = this.dynamics.z;
    const limit = this.c.readout.bend_limit;
    const bent = z.map((t) => t / Math.sqrt(1 + Math.pow(t / limit, 2)));
    const f: number[] = [...z, p];
    for (let i = 0; i < DOF; i++) for (let j = i; j < DOF; j++) f.push(bent[i] * bent[j]);
    if (!nearlyEqual(this.volumeMl, REFERENCE_ML)) {
      f.push(p * Math.abs(p), p * p);
      for (const t of this.dynamics.v) f.push(t / Math.sqrt(1 + Math.pow(t / 0.9, 2)));
      for (const t of this.force) f.push(t / Math.sqrt(1 + Math.pow(t / 23, 2)));
    }
    const out: number[] = [];
    for (const point of this.points) {
      let d = point.weights.map((row) => dot(f, row));
      const size = Math.sqrt(dot(d, d));
      const cap = point.limit;
      if (size > cap) {
        const factor = (cap + 0.5 * cap * (1 - Math.exp(-(size - cap) / (0.5 * cap)))) / size;
        d = d.map((t) => t * factor);
      }
      out.push(...d);
    }
    return out;
  }
}

function nearlyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-9;
}
