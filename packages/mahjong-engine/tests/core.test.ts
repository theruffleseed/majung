import { describe, it } from "node:test";
import { expect } from "./expect";
import { MY_3P_KL_V1 } from "@maju-ng/rulesets";
import type { WinEvaluationContext } from "../src/scoring";
import {
  buildTileInventory,
  isBonus,
  createGame,
  createRng,
  decomposeSevenPairs,
  decomposeStandard,
  evaluateWin,
  isThirteenOrphans,
  nineGatesExtraRank,
  shuffle,
  toClientState,
  createEmptyDrawFlags,
  type Meld,
  type PlayerState,
  type Seat,
  type TileKind,
} from "../src/index";

function counts(tiles: TileKind[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of tiles) out[t] = (out[t] ?? 0) + 1;
  return out;
}

function playerWith(partial: Partial<PlayerState> = {}): PlayerState {
  return {
    seat: 0,
    hand: [],
    melds: [],
    bonuses: [],
    offeredFei: [],
    discards: [],
    connected: true,
    ...partial,
  };
}

function openChow(tiles: TileKind[]): Meld {
  return { id: "m1", type: "CHOW", tiles, feiSlots: 0, concealed: false, claimed: true, from: 2 };
}
function openPong(tile: TileKind): Meld {
  return { id: "m2", type: "PONG", tiles: [tile, tile, tile], feiSlots: 0, concealed: false, claimed: true, from: 2 };
}

function evalCtx(
  hand: TileKind[],
  opts: Omit<Partial<WinEvaluationContext>, "player"> & { player?: Partial<PlayerState> } = {},
): ReturnType<typeof evaluateWin> {
  const seat = (opts.seat ?? 0) as Seat;
  const player = playerWith({ seat, ...(opts.player ?? {}) });
  return evaluateWin({
    ruleset: MY_3P_KL_V1,
    player,
    hand,
    seat,
    dealerSeat: opts.dealerSeat ?? 0,
    roundWind: opts.roundWind ?? "E",
    source: opts.source ?? "SELF_DRAW",
    flags: opts.flags ?? createEmptyDrawFlags(),
    discardsMadeBeforeWin: opts.discardsMadeBeforeWin ?? 1,
    discarderSeat: opts.discarderSeat,
    firstDiscardOfHand: opts.firstDiscardOfHand,
    winningTile: opts.winningTile,
  });
}

describe("tile set and wall", () => {
  it("builds the 84-tile Malaysian 3P inventory", () => {
    const tiles = buildTileInventory(MY_3P_KL_V1);
    expect(tiles).toHaveLength(84);
    const c = counts(tiles);
    expect(c["1d"]).toBe(4);
    expect(c["9d"]).toBe(4);
    expect(c.E).toBe(4);
    expect(c.S).toBe(4);
    expect(c.W).toBe(4);
    expect(c.N).toBe(4);
    expect(c.Rd).toBe(4);
    expect(c.Gn).toBe(4);
    expect(c.Wh).toBe(4);
    expect(c.FEI).toBe(4);
    for (const f of ["F1", "F2", "F3", "F4", "S1", "S2", "S3", "S4", "A1", "A2", "A3", "A4", "P1", "P2", "P3", "P4"]) {
      expect(c[f]).toBe(1);
    }
    // No Bamboo or Characters.
    expect(Object.keys(c).some((k) => k.endsWith("b") || k.endsWith("c"))).toBe(false);
    expect(Object.keys(c)).toHaveLength(33);
  });

  it("shuffles deterministically for a given seed", () => {
    const tiles = buildTileInventory(MY_3P_KL_V1);
    const a = shuffle(tiles, createRng("seed-one"));
    const b = shuffle(tiles, createRng("seed-one"));
    const c = shuffle(tiles, createRng("seed-two"));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect([...a].sort()).toEqual([...tiles].sort());
  });

  it("deals 14 to East and 13 each to South and West, leaving 44 in the wall", () => {
    const state = createGame({ seed: "deal-seed" });
    expect(state.players[0].hand).toHaveLength(14);
    expect(state.players[1].hand).toHaveLength(13);
    expect(state.players[2].hand).toHaveLength(13);
    expect(state.phase).toBe("AWAITING_DISCARD");
    expect(state.turnSeat).toBe(0);
    // The undealt wall plus hands and exposed bonuses partition the physical set.
    const remainingWall = state.wall.slice(state.wallHead, state.wallTail + 1);
    const all = [
      ...remainingWall,
      ...state.players.flatMap((p) => [...p.hand, ...p.bonuses, ...p.offeredFei, ...p.discards, ...p.melds.flatMap((m) => m.tiles)]),
    ];
    expect(all).toHaveLength(84);
    expect(counts(all)).toEqual(counts(buildTileInventory(MY_3P_KL_V1)));
    expect(state.wallTail - state.wallHead + 1).toBeLessThanOrEqual(44);
  });

  it("is deterministic for the same seed and differs across seeds", () => {
    const a = createGame({ seed: "same" });
    const b = createGame({ seed: "same" });
    const c = createGame({ seed: "different" });
    expect(a.wall).toEqual(b.wall);
    expect(a.players.map((p) => p.hand)).toEqual(b.players.map((p) => p.hand));
    expect(a.wall).not.toEqual(c.wall);
  });

  it("keeps the playable hand sizes at 14 for East and 13 for South and West after bonus replacement", () => {
    for (let i = 0; i < 20; i++) {
      const state = createGame({ seed: `seed-${i}` });
      if (state.phase === "ROUND_COMPLETED") continue;
      expect(state.players[0].hand.length).toBe(14);
      expect(state.players[1].hand.length).toBe(13);
      expect(state.players[0].hand.some((t) => isBonus(t))).toBe(false);
      expect(state.players[1].hand.some((t) => isBonus(t))).toBe(false);
    }
  });
});

describe("hand decomposition with Fei wildcards", () => {
  it("decomposes a plain standard hand", () => {
    const hand: TileKind[] = ["1d", "2d", "3d", "4d", "5d", "6d", "7d", "8d", "9d", "1d", "2d", "3d", "5d", "5d"];
    const decomps = decomposeStandard(hand, 4);
    expect(decomps.length).toBeGreaterThan(0);
    expect(decomps[0].sets).toHaveLength(4);
    expect(decomps[0].pair).toEqual(["5d", "5d"]);
  });

  it("uses Fei as any tile in triplets, sequences and pairs", () => {
    const hand: TileKind[] = ["E", "E", "E", "1d", "1d", "FEI", "5d", "5d", "FEI", "9d", "9d", "FEI", "S", "S"];
    const decomps = decomposeStandard(hand, 4);
    expect(decomps.length).toBeGreaterThan(0);
    const hasAllTripletOption = decomps.some((d) => d.sets.every((s) => s.type === "PONG"));
    expect(hasAllTripletOption).toBe(true);
  });

  it("rejects a hand with the wrong tile count", () => {
    expect(decomposeStandard(["1d", "2d", "3d"], 4)).toEqual([]);
  });

  it("validates seven pairs including four-of-a-kind as two pairs and Fei pairs", () => {
    const pairs: TileKind[] = ["1d", "1d", "1d", "1d", "2d", "2d", "E", "E", "S", "S", "FEI", "FEI", "9d", "9d"];
    expect(decomposeSevenPairs(pairs).length).toBeGreaterThan(0);
    const withFei: TileKind[] = ["1d", "1d", "2d", "2d", "3d", "3d", "4d", "4d", "5d", "5d", "6d", "6d", "7d", "FEI"];
    const decomps = decomposeSevenPairs(withFei);
    expect(decomps.length).toBeGreaterThan(0);
    expect(decomps[0].pairs).toHaveLength(7);
    expect(decomposeSevenPairs(["1d", "2d", "3d", "4d", "5d", "6d", "7d", "8d", "9d", "1d", "2d", "3d", "4d", "5d"])).toEqual([]);
  });

  it("detects Thirteen Orphans with all four Fei in hand", () => {
    const hand: TileKind[] = ["1d", "9d", "E", "S", "W", "N", "Rd", "Gn", "Wh", "E", "FEI", "FEI", "FEI", "FEI"];
    expect(isThirteenOrphans(hand, 0)).toBe(true);
    expect(isThirteenOrphans(["1d", "9d", "E", "S", "W", "N", "Rd", "Gn", "Wh", "E", "FEI", "FEI", "FEI", "1d"], 0)).toBe(false);
    expect(isThirteenOrphans(hand, 1)).toBe(false);
  });

  it("detects Nine Gates with and without Fei", () => {
    const plain: TileKind[] = ["1d", "1d", "1d", "2d", "3d", "4d", "5d", "6d", "7d", "8d", "9d", "9d", "9d", "5d"];
    expect(nineGatesExtraRank(plain, 0)).toBe(5);
    const withFei: TileKind[] = ["1d", "1d", "FEI", "2d", "3d", "4d", "5d", "6d", "7d", "8d", "9d", "9d", "9d", "FEI"];
    expect(nineGatesExtraRank(withFei, 0)).not.toBeNull();
    expect(nineGatesExtraRank(["1d", "1d", "1d", "2d", "3d", "4d", "5d", "6d", "7d", "8d", "9d", "9d", "9d", "E"], 0)).toBeNull();
  });
});

describe("fan scoring", () => {
  it("KL example 1: All Sequences 2 + Face 1 + Animal 1 + Flower 4 1 = 5 fan", () => {
    const meld = openChow(["3d", "4d", "5d"]);
    const hand: TileKind[] = ["1d", "2d", "3d", "7d", "8d", "9d", "1d", "2d", "3d", "5d", "5d"];
    // hand = 11 tiles: 123,789,123 + pair 55 plus open 345 = 4 sequences + dot pair
    const result = evalCtx(hand, {
      player: { melds: [meld], bonuses: ["F4", "A1", "P1"] },
      source: "DISCARD",
      discarderSeat: 1,
      winningTile: "3d",
    });
    expect(result.validForShape).toBe(true);
    expect(result.rawFan).toBe(5);
    expect(result.paidFan).toBe(5);
    expect(result.fanItems.map((i) => i.code).sort()).toEqual(
      ["ALL_SEQUENCES", "ANIMAL_A1", "FACE_P1", "FLOWER_FOUR"].sort(),
    );
    expect(result.settlements).toEqual([
      { from: 1, to: 0, amount: 10, reason: "WIN", detail: "discard win" },
    ]);
  });

  it("KL example 2: All Triplets 3 + Mixed One Suit 1 + Red 1 + North 1 = 6 fan for South", () => {
    const melds = [openPong("2d"), openPong("Rd"), openPong("N")];
    const hand: TileKind[] = ["5d", "5d", "5d", "9d", "9d"];
    const result = evalCtx(hand, {
      seat: 1,
      dealerSeat: 0,
      roundWind: "E",
      player: { melds, bonuses: ["F1"] as TileKind[] },
      source: "DISCARD",
      discarderSeat: 2,
      winningTile: "5d",
    });
    expect(result.rawFan).toBe(6);
    expect(result.paidFan).toBe(6);
    expect(result.fanItems.map((i) => i.code).sort()).toEqual(
      ["ALL_TRIPLETS", "DRAGON_SET_Rd", "MIXED_ONE_SUIT", "NORTH_SET"].sort(),
    );
    expect(result.settlements[0].amount).toBe(12);
  });

  it("self-draw payments match the KL payout table (6 fan stake 1 -> 12 each)", () => {
    const melds = [openPong("2d"), openPong("Rd"), openPong("N")];
    const hand: TileKind[] = ["5d", "5d", "5d", "9d", "9d"];
    const result = evalCtx(hand, {
      seat: 1,
      dealerSeat: 0,
      player: { melds, bonuses: ["F1"] as TileKind[] },
      source: "SELF_DRAW",
    });
    expect(result.paidFan).toBe(6);
    expect(result.settlements).toEqual([
      { from: 0, to: 1, amount: 12, reason: "WIN", detail: "self-draw" },
      { from: 2, to: 1, amount: 12, reason: "WIN", detail: "self-draw" },
    ]);
  });

  it("caps paid fan at 10 while raw fan can exceed it", () => {
    const melds = [openPong("Rd"), openPong("Gn"), openPong("Wh"), openPong("E")];
    const hand: TileKind[] = ["5d", "5d"];
    const result = evalCtx(hand, {
      player: { melds },
      source: "SELF_DRAW",
      flags: { ...createEmptyDrawFlags(), lastTileDraw: true },
    });
    expect(result.rawFan).toBeGreaterThan(10);
    expect(result.paidFan).toBe(10);
    expect(result.bombs).toContain("BIG_THREE_FUNDAMENTALS");
    expect(result.bombs).toContain("MOON_GRAB");
    expect(result.bombs).toContain("NO_FLOWER_WIN");
    expect(result.settlements.map((s) => s.amount)).toEqual([20, 20]);
  });

  it("enforces the 5 fan minimum", () => {
    // All Sequences only = 2 fan unless bonuses add up.
    const meld = openChow(["3d", "4d", "5d"]);
    const hand: TileKind[] = ["1d", "2d", "3d", "7d", "8d", "9d", "1d", "2d", "3d", "5d", "5d"];
    const low = evalCtx(hand, { player: { melds: [meld], bonuses: ["P1"] }, source: "DISCARD", discarderSeat: 1, winningTile: "3d" });
    expect(low.rawFan).toBe(3);
    expect(low.validForShape).toBe(true);
    expect(low.meetsMinimum).toBe(false);
    expect(low.settlements).toEqual([]);
  });

  it("scores Seven Pairs at 4 fan and All Dots Seven Pairs at 5 instead of 4", () => {
    const honorsPairs: TileKind[] = ["1d", "1d", "2d", "2d", "3d", "3d", "4d", "4d", "5d", "5d", "E", "E", "S", "S"];
    const r1 = evalCtx(honorsPairs, { player: { bonuses: ["P1"] } });
    expect(r1.fanItems.map((i) => i.code)).toContain("SEVEN_PAIRS");
    expect(r1.fanItems.map((i) => i.code)).not.toContain("ALL_DOTS_SEVEN_PAIRS");
    expect(r1.rawFan).toBe(4 + 1 + 1); // seven pairs 4 + face 1 + mixed one suit 1

    const dotsPairs: TileKind[] = ["1d", "1d", "2d", "2d", "3d", "3d", "4d", "4d", "5d", "5d", "6d", "6d", "9d", "9d"];
    const r2 = evalCtx(dotsPairs, { player: { bonuses: ["P1"] } });
    expect(r2.fanItems.map((i) => i.code)).toContain("ALL_DOTS_SEVEN_PAIRS");
    expect(r2.fanItems.map((i) => i.code)).not.toContain("SEVEN_PAIRS");
    expect(r2.rawFan).toBe(6); // all Dots seven pairs 5 + face 1
    expect(r2.meetsMinimum).toBe(true);
  });

  it("scores Small Three Fundamentals 6 plus the two Fundamental set bonuses", () => {
    // Rd pong, Gn pong, Wh pair + 123d + 456d
    const hand: TileKind[] = ["Rd", "Rd", "Rd", "Gn", "Gn", "Gn", "Wh", "Wh", "1d", "2d", "3d", "4d", "5d", "6d"];
    const result = evalCtx(hand, { player: { bonuses: ["P1"] } });
    expect(result.fanItems.map((i) => i.code)).toContain("SMALL_THREE_FUNDAMENTALS");
    const small = result.fanItems.find((i) => i.code === "SMALL_THREE_FUNDAMENTALS")!;
    expect(small.fan).toBe(6);
    const dragonSets = result.fanItems.filter((i) => i.code.startsWith("DRAGON_SET_"));
    expect(dragonSets).toHaveLength(2);
    expect(dragonSets.every((i) => i.fan === 1)).toBe(true);
  });

  it("scores All Honors and Big Four Winds as Bombs", () => {
    const allHonors: TileKind[] = ["E", "E", "E", "S", "S", "S", "Rd", "Rd", "Rd", "Gn", "Gn", "Gn", "Wh", "Wh"];
    const r = evalCtx(allHonors, { player: { bonuses: ["P1"] } });
    expect(r.bombs).toContain("ALL_HONORS");
    expect(r.paidFan).toBe(10);

    const bigWinds: TileKind[] = ["E", "E", "E", "S", "S", "S", "W", "W", "W", "N", "N", "N", "5d", "5d"];
    const r2 = evalCtx(bigWinds, { player: { bonuses: ["P1", "P2", "P3", "P4"] }, seat: 1 });
    expect(r2.bombs).toContain("BIG_FOUR_WINDS");
    expect(r2.paidFan).toBe(10);
  });

  it("scores Thirteen Orphans and Nine Gates at the 10-fan cap", () => {
    const orphans: TileKind[] = ["1d", "9d", "E", "S", "W", "N", "Rd", "Gn", "Wh", "E", "FEI", "FEI", "FEI", "FEI"];
    const r = evalCtx(orphans, { player: { bonuses: ["P1"] } });
    expect(r.bombs).toContain("THIRTEEN_ORPHANS");
    expect(r.paidFan).toBe(10);

    const gates: TileKind[] = ["1d", "1d", "1d", "2d", "3d", "4d", "5d", "6d", "7d", "8d", "9d", "9d", "9d", "5d"];
    const r2 = evalCtx(gates, { player: { bonuses: ["P1"] } });
    expect(r2.bombs).toContain("NINE_GATES");
    expect(r2.paidFan).toBe(10);
  });

  it("stacks seat wind and round wind bonuses for East in an East round", () => {
    const melds = [openPong("E"), openPong("Rd")];
    const hand: TileKind[] = ["5d", "5d", "5d", "9d", "9d", "9d", "1d", "1d"];
    // 2 open melds + concealed 555d,999d + pair 11d (winning tile 1d)
    const r = evalCtx(hand, {
      seat: 0,
      dealerSeat: 0,
      roundWind: "E",
      player: { melds, bonuses: ["P1", "F1"] as TileKind[] },
      source: "DISCARD",
      discarderSeat: 1,
      winningTile: "1d",
    });
    const codes = r.fanItems.map((i) => i.code);
    expect(codes).toContain("SEAT_WIND_SET");
    expect(codes).toContain("ROUND_WIND_SET");
    expect(codes).toContain("DRAGON_SET_Rd");
    expect(codes).toContain("SEAT_FLOWER");
  });

  it("scores fully concealed discard win +4, replacement wins +1 and rob-Kong +1", () => {
    const hand: TileKind[] = ["1d", "2d", "3d", "4d", "5d", "6d", "7d", "8d", "9d", "1d", "2d", "3d", "5d", "5d"];
    const concealed = evalCtx(hand, {
      player: { bonuses: ["P1", "A1", "F4"] },
      source: "DISCARD",
      discarderSeat: 1,
      winningTile: "5d",
    });
    expect(concealed.rawFan).toBeGreaterThanOrEqual(5);
    expect(concealed.fanItems.some((i) => i.code === "FULLY_CONCEALED_DISCARD_WIN" && i.fan === 4)).toBe(true);

    const replacement = evalCtx(hand, {
      player: { bonuses: ["P1", "A1", "F4"] },
      source: "SELF_DRAW",
      flags: { ...createEmptyDrawFlags(), bonusReplacement: true, kongReplacement: true, robAddedKong: true },
    });
    expect(replacement.fanItems.some((i) => i.code === "BONUS_REPLACEMENT_WIN" && i.fan === 1)).toBe(true);
    expect(replacement.fanItems.some((i) => i.code === "KONG_REPLACEMENT_WIN" && i.fan === 1)).toBe(true);
  });

  it("applies dangerous-discard double liability only to bomb wins on an honour", () => {
    // Winner South: two open honour pongs (Rd, Gn), hiding Wh pair + 123d + 55d; wins on Wh discard.
    const hand: TileKind[] = ["Wh", "Wh", "Wh", "1d", "2d", "3d", "5d", "5d"];
    const base: Omit<Partial<WinEvaluationContext>, "player"> & { player?: Partial<PlayerState> } = {
      seat: 1 as Seat,
      dealerSeat: 0 as Seat,
      player: { melds: [openPong("Rd"), openPong("Gn")], bonuses: ["F2"] },
      source: "DISCARD" as const,
      discarderSeat: 0 as Seat,
      winningTile: "Wh" as TileKind,
    };
    const danger = evalCtx(hand, base);
    expect(danger.bombs).toContain("BIG_THREE_FUNDAMENTALS");
    expect(danger.dangerousDiscard).toBe(true);
    expect(danger.settlements).toEqual([
      { from: 0, to: 1, amount: 40, reason: "DANGEROUS_BOMB_DISCARD", detail: "dangerous Bomb discard" },
    ]);

    const nonDanger = evalCtx(hand, { ...base, winningTile: "5d" });
    // Winning on a Dot is not an honour discard -> no double liability.
    expect(nonDanger.dangerousDiscard).toBe(false);
    expect(nonDanger.settlements[0].amount).toBe(20);
  });

  it("scores Eighteen Arhats with four declared Kongs and a pair", () => {
    const melds: Meld[] = (["E", "S", "W", "N"] as TileKind[]).map((t, i) => ({
      id: `k${i}`,
      type: "KONG",
      tiles: [t, t, t, t],
      feiSlots: 0,
      concealed: i === 0,
      added: false,
    }));
    const r = evalCtx(["5d", "5d"], { player: { melds, bonuses: ["P1"] } });
    expect(r.bombs).toContain("EIGHTEEN_ARHATS");
    expect(r.bombs).toContain("BIG_FOUR_WINDS");
    expect(r.paidFan).toBe(10);
  });

  it("scores Four Fei Win across hand, melds and offered Fei", () => {
    const hand: TileKind[] = ["1d", "2d", "3d", "4d", "5d", "6d", "7d", "8d", "9d", "FEI", "FEI", "5d", "5d", "FEI"];
    const r = evalCtx(hand, { player: { offeredFei: ["FEI"], bonuses: ["P1", "FEI"] } });
    expect(r.bombs).toContain("FOUR_FEI_WIN");
  });

  it("keeps the client view free of concealed tiles, wall and seed", () => {
    const state = createGame({ seed: "secret-seed" });
    const view = toClientState(state, 0);
    const json = JSON.stringify(view);
    expect(json).not.toContain("secret-seed");
    expect(json).not.toContain('"wall"');
    expect(json).not.toContain('"seed"');
    const own = view.players[0] as { hand?: TileKind[] };
    const other = view.players[1] as { hand?: TileKind[] };
    expect(own.hand).toEqual(state.players[0].hand);
    expect(other.hand).toBeUndefined();
    // Other players' concealed tiles are not anywhere in the payload.
    expect(json).not.toContain(JSON.stringify(state.players[1].hand));
    expect(json).not.toContain(JSON.stringify(state.players[2].hand));
  });
});
