import assert from "node:assert/strict";

/** Minimal Vitest-style expect shim backed by node:assert for the Termux test runner. */
export function expect(actual: any) {
  const build = (negate: boolean) => ({
    toBe(expected: any) {
      if (negate) assert.notEqual(actual, expected);
      else assert.equal(actual, expected);
    },
    toEqual(expected: any) {
      if (negate) assert.notDeepEqual(actual, expected);
      else assert.deepEqual(actual, expected);
    },
    toStrictEqual(expected: any) {
      if (negate) assert.notDeepStrictEqual(actual, expected);
      else assert.deepStrictEqual(actual, expected);
    },
    toHaveLength(expected: number) {
      const len = actual?.length;
      if (negate) assert.notEqual(len, expected);
      else assert.equal(len, expected);
    },
    toBeGreaterThan(expected: number) {
      if (negate) assert.ok(!(actual > expected), `expected ${actual} not > ${expected}`);
      else assert.ok(actual > expected, `expected ${actual} > ${expected}`);
    },
    toBeGreaterThanOrEqual(expected: number) {
      if (negate) assert.ok(!(actual >= expected), `expected ${actual} not >= ${expected}`);
      else assert.ok(actual >= expected, `expected ${actual} >= ${expected}`);
    },
    toBeLessThanOrEqual(expected: number) {
      if (negate) assert.ok(!(actual <= expected), `expected ${actual} not <= ${expected}`);
      else assert.ok(actual <= expected, `expected ${actual} <= ${expected}`);
    },
    toBeLessThan(expected: number) {
      if (negate) assert.ok(!(actual < expected), `expected ${actual} not < ${expected}`);
      else assert.ok(actual < expected, `expected ${actual} < ${expected}`);
    },
    toContain(expected: any) {
      const has = typeof actual === "string" || Array.isArray(actual) ? actual.includes(expected) : false;
      if (negate) assert.ok(!has, `expected value not to contain ${String(expected)}`);
      else assert.ok(has, `expected value to contain ${String(expected)}`);
    },
    toBeUndefined() {
      if (negate) assert.notEqual(actual, undefined);
      else assert.equal(actual, undefined);
    },
    toBeNull() {
      if (negate) assert.notEqual(actual, null);
      else assert.equal(actual, null);
    },
    toBeTruthy() {
      if (negate) assert.ok(!actual);
      else assert.ok(actual);
    },
    toBeFalsy() {
      if (negate) assert.ok(actual);
      else assert.ok(!actual);
    },
    toThrow() {
      let threw = false;
      try {
        if (typeof actual === "function") actual();
      } catch {
        threw = true;
      }
      if (negate) assert.ok(!threw, "expected function not to throw");
      else assert.ok(threw, "expected function to throw");
    },
  });
  return { ...build(false), not: build(true) };
}
