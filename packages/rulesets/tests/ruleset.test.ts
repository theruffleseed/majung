import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MY_3P_KL_V1, RULESETS, getRuleset, hashRuleset, listRulesets, validateRuleset } from "../src/index";

describe("rulesets", () => {
  it("ships a valid default KL Edition ruleset", () => {
    assert.equal(MY_3P_KL_V1.id, "my-3p-kl");
    assert.equal(MY_3P_KL_V1.version, "1.0.0");
    assert.equal(MY_3P_KL_V1.players, 3);
    assert.deepEqual(validateRuleset(MY_3P_KL_V1), []);
    assert.equal(getRuleset("my-3p-kl"), MY_3P_KL_V1);
    assert.equal(RULESETS["my-3p-kl"], MY_3P_KL_V1);
  });

  it("pins the KL tile set, limits and payments", () => {
    assert.deepEqual(MY_3P_KL_V1.tiles.suits, ["dot"]);
    assert.equal(MY_3P_KL_V1.tiles.feiCount, 4);
    assert.equal(MY_3P_KL_V1.minimumFan, 5);
    assert.equal(MY_3P_KL_V1.maximumPaidFan, 10);
    assert.equal(MY_3P_KL_V1.payments.winMultiplier, 2);
    assert.equal(MY_3P_KL_V1.scoring.selfDrawFan, 0);
    assert.equal(MY_3P_KL_V1.scoring.bombFan, 10);
    assert.equal(MY_3P_KL_V1.scoring.fullFlushFan, 0);
    assert.deepEqual(MY_3P_KL_V1.dealer.rounds, ["E", "S", "W"]);
  });

  it("documents every decision flag referenced by the ruleset", () => {
    const keys = Object.keys(MY_3P_KL_V1.decisionFlags);
    assert.equal(keys.length, 14);
    for (let i = 1; i <= 14; i++) {
      const key = `D-${String(i).padStart(2, "0")}`;
      assert.ok(MY_3P_KL_V1.decisionFlags[key], `missing ${key}`);
    }
  });

  it("validates broken rulesets with readable messages", () => {
    const broken = {
      ...MY_3P_KL_V1,
      players: 2 as 3,
      minimumFan: 0,
      maximumPaidFan: -1,
      stake: 0,
      dealer: { ...MY_3P_KL_V1.dealer, rounds: [] as unknown as ["E", "S", "W"] },
    };
    const errors = validateRuleset(broken);
    assert.ok(errors.some((line) => line.includes("players")));
    assert.ok(errors.some((line) => line.includes("minimumFan")));
    assert.ok(errors.some((line) => line.includes("maximumPaidFan")));
    assert.ok(errors.some((line) => line.includes("stake")));
    assert.ok(errors.some((line) => line.includes("rounds")));
  });

  it("hashes rulesets deterministically regardless of key order", () => {
    const a = hashRuleset(MY_3P_KL_V1);
    const reordered = { ...MY_3P_KL_V1, decisionFlags: { ...MY_3P_KL_V1.decisionFlags } };
    assert.match(a, /^[0-9a-f]{8}$/);
    assert.equal(hashRuleset(reordered), a);
    assert.notEqual(hashRuleset({ ...MY_3P_KL_V1, stake: 2 }), a);
  });

  it("lists rulesets and rejects unknown ids", () => {
    assert.deepEqual(listRulesets(), [{ id: "my-3p-kl", version: "1.0.0", name: MY_3P_KL_V1.name }]);
    assert.throws(() => getRuleset("nope"), /Unknown ruleset/);
  });
});
