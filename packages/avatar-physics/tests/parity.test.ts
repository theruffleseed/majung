import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AT_REST, CONDITIONS, GRAVITY, POINTS, SwayModel, VOLUMES_ML } from "../src/index";
import { createSwayModel, loadCoefficientsFromDisk } from "../src/node-loader";
import { armSwing, driveFromPoses, type Mat3 } from "../src/drive";

const here = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN = JSON.parse(readFileSync(path.join(here, "fixtures", "golden.json"), "utf8")) as Record<string, number[][]>;
const DT = 1 / 120;
const STEPS = 160;

/** Same made-up test motion as NatuPy's tests/motion.py (MIT). */
function synthetic(t: number): [number[], number] {
  const s = (hz: number, phase = 0.0) => Math.sin(2 * Math.PI * hz * t + phase);
  const ramp = Math.pow(Math.min(1.0, t / 0.3), 2);
  const drive = [
    3 * s(1.4),
    9 * s(2.8, 0.4),
    4 * s(2.8, 1.1),
    0.8 * s(2.8),
    2.2 * s(1.4, 0.7),
    0.7 * s(1.4, 2.0),
    14 * s(2.8, 1.6),
    19 * s(1.4, 2.2),
    6 * s(1.4, 3.5),
  ].map((x) => ramp * x);
  drive[1] -= GRAVITY;
  return [drive, ramp * 0.9 * s(1.4, 0.2)];
}

describe("NatuPy parity (adult-only optional physics)", () => {
  for (const volume of VOLUMES_ML) {
    for (const condition of CONDITIONS) {
      it(`${volume} mL ${condition} matches the Python golden fixture`, () => {
        const model = createSwayModel(volume, condition, { adult: true });
        const rows: number[][] = [];
        for (let i = 0; i < STEPS; i++) {
          const [drive, arm] = synthetic(i * DT);
          const moved = model.step(DT, drive, arm);
          if (i % 20 === 19) {
            const flat: number[] = [];
            for (const k of POINTS) for (const x of moved[k]) flat.push(1000 * x);
            rows.push(flat);
          }
        }
        const expected = GOLDEN[`${volume}_${condition}`];
        assert.equal(rows.length, expected.length);
        assert.equal(rows.length, 8);
        let maxDiff = 0;
        for (let r = 0; r < rows.length; r++) {
          for (let c = 0; c < rows[r].length; c++) {
            maxDiff = Math.max(maxDiff, Math.abs(rows[r][c] - expected[r][c]));
          }
        }
        assert.ok(maxDiff < 1e-6, `max diff ${maxDiff} mm`);
      });
    }
  }

  it("requires explicit adult confirmation", () => {
    const coefficients = loadCoefficientsFromDisk(100, "none");
    assert.throws(() => new SwayModel(100, "none", { adult: false }, coefficients), /adult/i);
    // @ts-expect-error runtime guard
    assert.throws(() => new SwayModel(100, "none", {}, coefficients), /adult/i);
  });

  it("rejects unsupported volumes and conditions, accepts condition aliases", () => {
    const coefficients = loadCoefficientsFromDisk(100, "none");
    assert.throws(() => new SwayModel(1000, "none", { adult: true }, coefficients), /largest 984\.55/);
    assert.throws(() => new SwayModel(100, "silk", { adult: true }, coefficients), /condition/);
    const aliased = new SwayModel(100, "なし", { adult: true }, coefficients);
    assert.equal(aliased.condition, "none");
  });

  it("standing still does not move", () => {
    for (const volume of VOLUMES_ML) {
      for (const condition of CONDITIONS) {
        const model = createSwayModel(volume, condition, { adult: true });
        let moved = model.step(1 / 60, AT_REST);
        for (let i = 0; i < 29; i++) moved = model.step(1 / 60, AT_REST);
        const maxAbs = Math.max(...POINTS.flatMap((k) => moved[k].map(Math.abs)));
        assert.ok(maxAbs < 1e-9, `${volume}/${condition}: ${maxAbs}`);
      }
    }
  });

  it("right side is the mirror image", () => {
    const left = createSwayModel(400, "none", { adult: true });
    const right = createSwayModel(400, "none", { adult: true, side: "R" });
    let a = left.step(DT, synthetic(0)[0], synthetic(0)[1]);
    let b = right.step(DT, mirrorDrive(synthetic(0)[0]), -synthetic(0)[1]);
    for (let i = 1; i < 60; i++) {
      const [d, p] = synthetic(i * DT);
      a = left.step(DT, d, p);
      b = right.step(DT, mirrorDrive(d), -p);
    }
    for (const k of POINTS) {
      assert.ok(Math.abs(b[k][0] - -a[k][0]) < 1e-15);
      assert.ok(Math.abs(b[k][1] - a[k][1]) < 1e-15);
      assert.ok(Math.abs(b[k][2] - a[k][2]) < 1e-15);
      assert.ok(Math.abs(right.rest[k][0] - -left.rest[k][0]) < 1e-15);
      assert.equal(right.rest[k][1], left.rest[k][1]);
      assert.equal(right.rest[k][2], left.rest[k][2]);
    }
  });

  it("reset repeats the same motion", () => {
    const model = createSwayModel(200, "bra", { adult: true });
    const run = () => {
      const out = [];
      for (let i = 0; i < 40; i++) {
        const [d, p] = synthetic(i * DT);
        out.push(model.step(DT, d, p));
      }
      return out;
    };
    const first = run();
    model.reset();
    assert.deepEqual(run(), first);
  });

  it("violent input stays bounded and finite", () => {
    for (const volume of VOLUMES_ML) {
      for (const condition of CONDITIONS) {
        const model = createSwayModel(volume, condition, { adult: true, softness: 2, damping: 0.25 });
        for (let i = 0; i < 120; i++) {
          const s = Math.floor(i / 6) % 2 ? 1 : -1;
          const moved = model.step(
            1 / 60,
            [60 * s, -9.8 + 80 * s, 60 * s, 12 * s, 12, -12 * s, 300 * s, 300, 300 * s],
            s,
          );
          for (const k of POINTS) {
            for (const x of moved[k]) {
              assert.ok(Number.isFinite(x) && Math.abs(x) < 0.3);
            }
          }
        }
      }
    }
  });

  it("tuning limits reject out-of-range and NaN values", () => {
    for (const knobs of [
      { softness: 0.9 },
      { softness: 2.1 },
      { damping: 0.2 },
      { damping: 1.1 },
      { softness: Number.NaN },
    ]) {
      assert.throws(() => createSwayModel(400, "none", { adult: true, ...knobs }));
      const model = createSwayModel(400, "none", { adult: true });
      assert.throws(() => model.tune(knobs));
    }
  });

  it("softness and damping increase the sway range", () => {
    const tipRange = (knobs: { softness?: number; damping?: number } = {}) => {
      const model = createSwayModel(400, "bra", { adult: true, ...knobs });
      const y: number[] = [];
      for (let i = 0; i < 480; i++) {
        const [d, p] = synthetic(i * DT);
        y.push(model.step(DT, d, p).N3[1]);
      }
      const tail = y.slice(240);
      return Math.max(...tail) - Math.min(...tail);
    };
    const standard = tipRange();
    assert.equal(tipRange({ softness: 1.0, damping: 1.0 }), standard);
    assert.ok(standard < tipRange({ softness: 1.3 }));
    assert.ok(tipRange({ softness: 1.3 }) < tipRange({ softness: 2 }));
    assert.ok(standard < tipRange({ damping: 0.5 }));
    assert.ok(tipRange({ damping: 0.5 }) < tipRange({ damping: 0.25 }));
  });

  it("tuning during motion does not jump and reset matches a fresh model", () => {
    const a = createSwayModel(400, "none", { adult: true });
    const b = createSwayModel(400, "none", { adult: true });
    for (let i = 0; i < 60; i++) {
      const [d, p] = synthetic(i * DT);
      a.step(DT, d, p);
      b.step(DT, d, p);
    }
    b.tune({ softness: 2 });
    b.tune({ damping: 0.25 });
    assert.equal(b.softness, 2);
    assert.equal(b.damping, 0.25);
    const [d60, p60] = synthetic(60 * DT);
    const x = a.step(1e-4, d60, p60);
    const y = b.step(1e-4, d60, p60);
    for (const k of POINTS) {
      for (let i = 0; i < 3; i++) assert.ok(Math.abs(x[k][i] - y[k][i]) < 1e-4);
    }
    b.reset();
    const c = createSwayModel(400, "none", { adult: true, softness: 2, damping: 0.25 });
    for (let i = 0; i < 20; i++) {
      const [d, p] = synthetic(i * DT);
      assert.deepEqual(b.step(DT, d, p), c.step(DT, d, p));
    }
  });
});

describe("drive from poses", () => {
  function yaw(a: number): Mat3 {
    return [
      [Math.cos(a), 0, Math.sin(a)],
      [0, 1, 0],
      [-Math.sin(a), 0, Math.cos(a)],
    ];
  }

  it("arm swing clamps and reports signs", () => {
    assert.equal(armSwing(31, -31), 1);
    assert.equal(armSwing(-31, 31), -1);
    assert.equal(armSwing(90, -90), 1);
    assert.equal(armSwing(5, 5), 0);
  });

  it("poses at rest give the rest drive", () => {
    const positions = Array.from({ length: 5 }, () => [0, 1.2, 0]);
    const rotations = Array.from({ length: 5 }, () => yaw(0));
    for (const d of driveFromPoses(positions, rotations, 60)) {
      for (let i = 0; i < 9; i++) assert.ok(Math.abs(d[i] - AT_REST[i]) < 1e-9);
    }
  });

  it("poses in a loop match the exact derivatives", () => {
    const n = 60;
    const w = 2 * Math.PI;
    const positions = Array.from({ length: n }, (_, i) => [0, 0.05 * Math.cos((w * i) / n), 0]);
    const rotations = Array.from({ length: n }, (_, i) => yaw(0.3 * Math.sin((w * i) / n)));
    const d = driveFromPoses(positions, rotations, n, true);
    for (let i = 0; i < n; i++) {
      const t = (w * i) / n;
      const exact = [
        0,
        0.05 * w * w * Math.cos(t) - GRAVITY,
        0,
        0,
        0.3 * w * Math.cos(t),
        0,
        0,
        -0.3 * w * w * Math.sin(t),
        0,
      ];
      for (let k = 0; k < 9; k++) {
        assert.ok(Math.abs(d[i][k] - exact[k]) < 0.05, `frame ${i} component ${k}: ${d[i][k]} vs ${exact[k]}`);
      }
    }
  });

  it("validates frame counts", () => {
    assert.throws(() => driveFromPoses([[0, 0, 0], [0, 0, 0]], [yaw(0), yaw(0)], 60));
    assert.throws(() => driveFromPoses([[0, 0, 0], [0, 0, 0], [0, 0, 0]], [yaw(0), yaw(0)], 60));
  });
});

function mirrorDrive(d: number[]): number[] {
  return [-d[0], d[1], d[2], d[3], -d[4], -d[5], d[6], -d[7], -d[8]];
}
