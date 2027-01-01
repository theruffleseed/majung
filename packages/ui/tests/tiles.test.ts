import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DOT_LAYOUTS, isBonusTile, tileGlyph, tileGroupLabel, tileName } from "../src/tiles";

describe("tile helpers", () => {
  it("maps dots, winds, dragons, bonuses and fei to groups and glyphs", () => {
    assert.deepEqual(
      { group: tileGlyph("5d").group, text: tileGlyph("5d").text },
      { group: "dot", text: "5" },
    );
    assert.equal(tileGlyph("E").text, "東");
    assert.equal(tileGlyph("Rd").ink, "#b3261e");
    assert.equal(tileGlyph("F2").group, "flower");
    assert.equal(tileGlyph("S3").group, "season");
    assert.equal(tileGlyph("A4").group, "animal");
    assert.equal(tileGlyph("P2").group, "face");
    assert.equal(tileGlyph("FEI").group, "fei");
  });

  it("names every tile and labels every group", () => {
    assert.equal(tileName("1d"), "1 Dot");
    assert.equal(tileName("Rd"), "Red");
    assert.equal(tileName("FEI"), "Fei");
    assert.equal(tileGroupLabel("dot"), "Dot");
    assert.equal(tileGroupLabel("fei"), "Fei");
    assert.equal(tileGroupLabel("face"), "Face");
  });

  it("identifies bonus tiles", () => {
    for (const tile of ["F1", "F4", "S1", "S4", "A1", "A4", "P1", "P4"] as const) {
      assert.equal(isBonusTile(tile), true, tile);
    }
    for (const tile of ["1d", "9d", "E", "N", "Rd", "Wh", "FEI"] as const) {
      assert.equal(isBonusTile(tile), false, tile);
    }
  });

  it("has dot layouts for 1 through 9 with matching counts", () => {
    for (let rank = 1; rank <= 9; rank++) {
      assert.equal(DOT_LAYOUTS[rank].length, rank, `rank ${rank}`);
    }
  });
});
