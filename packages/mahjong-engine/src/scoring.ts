import type { RoundWind, Ruleset } from "@maju-ng/rulesets";
import {
  FEI,
  bonusNumber,
  countTiles,
  isAnimal,
  isDot,
  isFace,
  isFei,
  isFlower,
  isHonor,
  isNumberedBonus,
  isSeason,
  seatNumberFor,
  seatWindFor,
  sortTiles,
  type TileKind,
} from "./tiles";
import {
  ORPHAN_KINDS,
  countOpenHonorSets,
  decomposeSevenPairs,
  decomposeStandard,
  hasAnyBonus,
  hasOpenMeld,
  isSevenFlowers,
  isThirteenOrphans,
  naturalizeMeld,
  nineGatesExtraRank,
  ownedFeiCount,
  type FormedSet,
  type HandCandidate,
  type StandardCandidate,
} from "./hand";
import type {
  DrawFlags,
  FanItem,
  PlayerState,
  Seat,
  Settlement,
  WinPreview,
} from "./types";

export interface WinEvaluationContext {
  ruleset: Ruleset;
  player: PlayerState;
  /** Complete concealed hand including the winning tile. */
  hand: TileKind[];
  seat: Seat;
  dealerSeat: Seat;
  roundWind: RoundWind;
  source: "SELF_DRAW" | "DISCARD";
  flags: DrawFlags;
  discardsMadeBeforeWin: number;
  discarderSeat?: Seat;
  firstDiscardOfHand?: boolean;
  winningTile?: TileKind;
}

export interface WinEvaluation extends WinPreview {
  validForShape: boolean;
  meetsMinimum: boolean;
  /** Raw fan is below the minimum but the shape is complete. */
  belowMinimum: boolean;
  settlements: Settlement[];
  dangerousDiscard: boolean;
  setBonuses: FanItem[];
}

function emptyFlags(): DrawFlags {
  return {
    bonusReplacement: false,
    kongReplacement: false,
    kongChain: 0,
    bonusAfterKong: false,
    lastTileDraw: false,
    robAddedKong: false,
  };
}

function addItem(items: FanItem[], code: string, label: string, fan: number): void {
  if (fan > 0) items.push({ code, label, fan });
}

function naturalTilesForMeld(meld: ReturnType<typeof naturalizeMeld>): TileKind[] {
  return meld.tiles;
}

function honorSetItems(
  ruleset: Ruleset,
  sets: FormedSet[],
  seat: Seat,
  dealerSeat: Seat,
  roundWind: RoundWind,
): FanItem[] {
  const items: FanItem[] = [];
  const seatWind = seatWindFor(seat, dealerSeat);
  for (const set of sets) {
    if (set.type !== "PONG" && set.type !== "KONG") continue;
    const kind = set.tiles[0];
    if (isHonor(kind) && kind !== "E" && kind !== "S" && kind !== "W" && kind !== "N") {
      // dragon
      addItem(items, `DRAGON_SET_${kind}`, "Fundamental set", ruleset.scoring.dragonSetFan);
      continue;
    }
    if (kind === seatWind) {
      addItem(items, "SEAT_WIND_SET", "Seat wind set", ruleset.scoring.seatWindSetFan);
    }
    if (kind === roundWind) {
      addItem(items, "ROUND_WIND_SET", "Round wind set", ruleset.scoring.roundWindSetFan);
    }
    if (kind === "N" && roundWind !== "N") {
      addItem(items, "NORTH_SET", "North set", ruleset.scoring.northSetFan);
    }
  }
  return items;
}

function bonusItems(ruleset: Ruleset, player: PlayerState, seat: Seat, dealerSeat: Seat): FanItem[] {
  const items: FanItem[] = [];
  const seatNum = seatNumberFor(seat, dealerSeat);
  let flowers = 0;
  let seasons = 0;
  let animals = 0;
  let faces = 0;
  for (const b of player.bonuses) {
    if (isFlower(b) || isSeason(b)) {
      const n = bonusNumber(b);
      if (n === seatNum) {
        addItem(
          items,
          isFlower(b) ? "SEAT_FLOWER" : "SEAT_SEASON",
          isFlower(b) ? "Seat flower" : "Seat season",
          ruleset.bonus.flowerSeatFan,
        );
      } else if (n === 4 && ruleset.scoring.alwaysScoreFlowerFour) {
        addItem(items, "FLOWER_FOUR", "Flower/season 4", ruleset.bonus.flowerFourFan);
      }
      if (isFlower(b)) flowers++;
      else seasons++;
    } else if (isFace(b)) {
      faces++;
      addItem(items, `FACE_${b}`, "Face tile", ruleset.bonus.faceFan);
    } else if (isAnimal(b)) {
      animals++;
      addItem(items, `ANIMAL_${b}`, "Animal tile", ruleset.bonus.animalFan);
    } else if (isFei(b)) {
      addItem(items, "OFFERED_FEI", "Offered Fei", ruleset.bonus.offeredFeiFan);
    }
  }
  if (flowers >= 4) addItem(items, "FLOWERS_SET", "Four flowers", ruleset.bonus.completeFlowersSetFan);
  if (seasons >= 4) addItem(items, "SEASONS_SET", "Four seasons", ruleset.bonus.completeSeasonsSetFan);
  if (faces >= 4) addItem(items, "FACES_SET", "Four faces", ruleset.bonus.completeFacesSetFan);
  if (animals >= 4) addItem(items, "ANIMALS_SET", "Four animals", ruleset.bonus.completeAnimalsSetFan);
  return items;
}

function shapeRequired(sets: FormedSet[]): boolean {
  return sets.length === 4;
}

function evaluateCandidate(
  ctx: WinEvaluationContext,
  candidate: HandCandidate,
): { items: FanItem[]; bombs: string[] } {
  const { ruleset, player, seat, dealerSeat, roundWind, source, flags } = ctx;
  const items: FanItem[] = [];
  const bombs: string[] = [];

  const add = (code: string, label: string, fan: number) => addItem(items, code, label, fan);
  const addBomb = (code: string, label: string, fan = ruleset.scoring.bombFan) => {
    addItem(items, code, label, fan);
    bombs.push(code);
  };

  // Bonuses and winning conditions are independent of the decomposition.
  items.push(...bonusItems(ruleset, player, seat, dealerSeat));

  if (source === "SELF_DRAW") {
    add("SELF_DRAW", "Self draw", ruleset.scoring.selfDrawFan);
  }
  if (source === "DISCARD" && !hasOpenMeld(player.melds)) {
    add("FULLY_CONCEALED_DISCARD_WIN", "Fully concealed discard win", ruleset.scoring.fullyConcealedDiscardWinFan);
  }
  if (flags.bonusReplacement) add("BONUS_REPLACEMENT_WIN", "Bonus replacement win", ruleset.scoring.bonusReplacementWinFan);
  if (flags.kongReplacement) add("KONG_REPLACEMENT_WIN", "Kong replacement win", ruleset.scoring.kongReplacementWinFan);
  if (flags.robAddedKong) add("ROB_ADDED_KONG", "Robbing added Kong", ruleset.scoring.robAddedKongFan);

  const standard = candidate.shape === "STANDARD" ? candidate : null;
  const sets: FormedSet[] = standard ? standard.sets : [];
  const allTiles: TileKind[] = candidate.tiles;
  const hasDotTile = allTiles.some((t) => isDot(t));
  const hasHonorTile = allTiles.some((t) => isHonor(t));

  // Honor set bonuses (triplets/kongs only).
  if (standard) {
    items.push(...honorSetItems(ruleset, sets, seat, dealerSeat, roundWind));
  }

  // Patterns.
  if (standard) {
    const pair = standard.pair;
    const allChow = shapeRequired(sets) && sets.every((s) => s.type === "CHOW");
    const allPong = shapeRequired(sets) && sets.every((s) => s.type === "PONG" || s.type === "KONG");
    if (allChow && isDot(pair[0])) {
      add("ALL_SEQUENCES", "All sequences", ruleset.scoring.allSequencesFan);
    }
    if (allPong) {
      add("ALL_TRIPLETS", "All triplets", ruleset.scoring.allTripletsFan);
    }
    const dragonSetKinds = new Set<TileKind>(
      sets
        .filter((s) => s.type === "PONG" || s.type === "KONG")
        .map((s) => s.tiles[0])
        .filter((k) => k === "Rd" || k === "Gn" || k === "Wh"),
    );
    const windSetKinds = new Set<TileKind>(
      sets
        .filter((s) => s.type === "PONG" || s.type === "KONG")
        .map((s) => s.tiles[0])
        .filter((k) => k === "E" || k === "S" || k === "W" || k === "N"),
    );
    if (dragonSetKinds.size === 3) {
      addBomb("BIG_THREE_FUNDAMENTALS", "Big Three Fundamentals");
    }
    if (windSetKinds.size === 4) {
      addBomb("BIG_FOUR_WINDS", "Big Four Winds");
    }
    if (windSetKinds.size === 3) {
      const pairKind = pair[0];
      const missingWind = (["E", "S", "W", "N"] as TileKind[]).find(
        (w) => !windSetKinds.has(w) && w === pairKind,
      );
      if (missingWind) addBomb("SMALL_FOUR_WINDS", "Small Four Winds");
    }
    if (dragonSetKinds.size === 2 && (pair[0] === "Rd" || pair[0] === "Gn" || pair[0] === "Wh") && !dragonSetKinds.has(pair[0])) {
      add("SMALL_THREE_FUNDAMENTALS", "Small Three Fundamentals", ruleset.scoring.smallThreeFundamentalsFan);
    }
    if (
      player.melds.length === 4 &&
      player.melds.every((m) => m.type === "KONG") &&
      sets.length === 4 &&
      sets.every((s) => s.type === "KONG")
    ) {
      addBomb("EIGHTEEN_ARHATS", "Eighteen Arhats");
    }
    if (source === "DISCARD" && !hasOpenMeld(player.melds) && allPong) {
      addBomb("CONCEALED_HAND_WIN", "Concealed hand win");
    }
    if (player.melds.length === 0 && nineGatesExtraRank(ctx.hand, 0) !== null) {
      addBomb("NINE_GATES", "Nine Gates");
    }
  } else if (candidate.shape === "SEVEN_PAIRS") {
    const allDots = allTiles.every((t) => isDot(t));
    if (allDots) {
      add("ALL_DOTS_SEVEN_PAIRS", "All Dots seven pairs", ruleset.scoring.allDotsSevenPairsFan);
    } else {
      add("SEVEN_PAIRS", "Seven pairs", ruleset.scoring.sevenPairsFan);
    }
  } else {
    // THIRTEEN_ORPHANS
    addBomb("THIRTEEN_ORPHANS", "Thirteen Orphans");
  }

  if (standard || candidate.shape === "SEVEN_PAIRS") {
    if (hasDotTile && hasHonorTile) {
      add("MIXED_ONE_SUIT", "Mixed one suit", ruleset.scoring.mixedOneSuitFan);
    } else if (hasDotTile && !hasHonorTile) {
      add("FULL_FLUSH", "Full flush", ruleset.scoring.fullFlushFan);
    }
    if (allTiles.length > 0 && allTiles.every((t) => t === "1d" || t === "9d" || isHonor(t)) && allTiles.some((t) => t === "1d" || t === "9d")) {
      add("ALL_ONES_AND_NINES", "All ones and nines", ruleset.scoring.allOnesAndNinesFan);
    }
    if (allTiles.length > 0 && allTiles.every((t) => isHonor(t))) {
      addBomb("ALL_HONORS", "All Honors");
    }
  }

  // Rare wins and bonus bombs that apply to any completed hand.
  if (isSevenFlowers(player.bonuses)) addBomb("SEVEN_FLOWERS", "Seven Flowers");
  if (source === "SELF_DRAW" && flags.lastTileDraw) addBomb("MOON_GRAB", "Moon Grab");
  if (
    source === "SELF_DRAW" &&
    flags.kongReplacement &&
    (flags.kongChain >= 2 || flags.bonusAfterKong)
  ) {
    addBomb("DOUBLE_KONG", "Double Kong");
  }
  if (ownedFeiCount(ctx.hand, player.melds, player.offeredFei) === 4) {
    addBomb("FOUR_FEI_WIN", "Four Fei Win");
  }
  if (!hasAnyBonus(player.bonuses)) addBomb("NO_FLOWER_WIN", "No Flower Win");
  if (source === "SELF_DRAW" && seat === dealerSeat && ctx.discardsMadeBeforeWin === 0) {
    addBomb("HEAVENLY_WIN", "Heavenly Win");
  }
  if (
    source === "DISCARD" &&
    ctx.discarderSeat !== undefined &&
    ctx.discarderSeat !== seat &&
    ctx.discarderSeat === dealerSeat &&
    ctx.firstDiscardOfHand
  ) {
    addBomb("EARTHLY_WIN", "Earthly Win");
  }

  return { items, bombs };
}

function candidateKey(candidate: HandCandidate): string {
  if (candidate.shape === "STANDARD") {
    const s = candidate.sets.map((x) => `${x.type}:${x.tiles.join("")}`).sort().join("|");
    return `S:${s}:${candidate.pair.join("")}`;
  }
  if (candidate.shape === "SEVEN_PAIRS") {
    return `7P:${candidate.pairs.map((p) => p.join("")).sort().join("|")}`;
  }
  return `13O:${[...candidate.tiles].sort().join("")}`;
}

export function buildCandidates(hand: TileKind[], player: PlayerState, ruleset: Ruleset): HandCandidate[] {
  const meldSets = player.melds.map((m) => {
    const n = naturalizeMeld(m);
    return { ...n, tiles: naturalTilesForMeld(n) };
  });
  const setsNeeded = 4 - player.melds.length;
  const candidates: HandCandidate[] = [];

  if (setsNeeded >= 0) {
    for (const decomp of decomposeStandard(hand, setsNeeded)) {
      const sets: FormedSet[] = [
        ...meldSets,
        ...decomp.sets.map((s) => ({ type: s.type, tiles: [...s.tiles], open: false })),
      ];
      const pair: [TileKind, TileKind] = [...decomp.pair] as [TileKind, TileKind];
      candidates.push({
        shape: "STANDARD",
        sets,
        pair,
        tiles: [...sets.flatMap((s) => s.tiles), ...pair],
      });
    }
  }

  if (player.melds.length === 0 && hand.length === 14) {
    for (const candidate of decomposeSevenPairs(hand)) candidates.push(candidate);
    if (isThirteenOrphans(hand, 0)) {
      const natural = hand.filter((t) => t !== FEI);
      const duplicate = natural[0] ?? "1d";
      const tiles: TileKind[] = [...ORPHAN_KINDS, duplicate, "1d", "1d", "1d", "1d"];
      candidates.push({ shape: "THIRTEEN_ORPHANS", tiles });
    }
    // Nine Gates should always decompose as a standard hand; fall back to an explicit target if needed.
    if (candidates.length === 0 && nineGatesExtraRank(hand, 0) !== null) {
      const extra = nineGatesExtraRank(hand, 0)!;
      const base = [3, 1, 1, 1, 1, 1, 1, 1, 3];
      const target: TileKind[] = [];
      for (let r = 0; r < 9; r++) {
        const n = base[r] + (r === extra - 1 ? 1 : 0);
        for (let i = 0; i < n; i++) target.push(`${r + 1}d` as TileKind);
      }
      for (const decomp of decomposeStandard(target, 4)) {
        const sets: FormedSet[] = decomp.sets.map((s) => ({ type: s.type, tiles: [...s.tiles], open: false }));
        const pair: [TileKind, TileKind] = [...decomp.pair] as [TileKind, TileKind];
        candidates.push({
          shape: "STANDARD",
          sets,
          pair,
          tiles: [...sets.flatMap((s) => s.tiles), ...pair],
        });
      }
    }
  }

  // Deduplicate while preserving deterministic order.
  const seen = new Set<string>();
  return candidates.filter((c) => {
    const key = candidateKey(c);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function evaluateWin(ctx: WinEvaluationContext): WinEvaluation {
  const { ruleset, player, seat, dealerSeat, source, flags } = ctx;
  const candidates = buildCandidates(ctx.hand, player, ruleset);
  const empty: WinEvaluation = {
    rawFan: 0,
    paidFan: 0,
    fanItems: [],
    bombs: [],
    validForShape: false,
    meetsMinimum: false,
    belowMinimum: false,
    settlements: [],
    dangerousDiscard: false,
    setBonuses: [],
    winningHand: sortTiles(ctx.hand),
  };
  if (candidates.length === 0) return empty;

  let best: { items: FanItem[]; bombs: string[]; rawFan: number; candidate: HandCandidate } | null = null;
  for (const candidate of candidates) {
    const { items, bombs } = evaluateCandidate(ctx, candidate);
    const rawFan = items.reduce((sum, item) => sum + item.fan, 0);
    if (!best || rawFan > best.rawFan) {
      best = { items, bombs, rawFan, candidate };
    }
  }
  if (!best) return empty;

  const rawFan = best.rawFan;
  const paidFan = Math.min(rawFan, ruleset.maximumPaidFan);
  const meetsMinimum = rawFan >= ruleset.minimumFan;
  const dangerousDiscard =
    source === "DISCARD" &&
    best.bombs.length > 0 &&
    ruleset.scoring.dangerousBombDiscardEnabled &&
    !flags.robAddedKong &&
    ctx.discarderSeat !== undefined &&
    ctx.winningTile !== undefined &&
    isHonor(ctx.winningTile) &&
    countOpenHonorSets(player.melds) >= ruleset.scoring.dangerousBombMinOpenHonorSets;

  const settlements: Settlement[] = [];
  if (meetsMinimum) {
    const base = paidFan * ruleset.payments.winMultiplier * ruleset.stake;
    if (source === "SELF_DRAW") {
      for (let other = 0 as Seat; other < 3; other = (other + 1) as Seat) {
        if (other === seat) continue;
        settlements.push({ from: other, to: seat, amount: base, reason: "WIN", detail: "self-draw" });
      }
    } else if (ctx.discarderSeat !== undefined && ctx.discarderSeat !== seat) {
      const multiplier = dangerousDiscard ? ruleset.scoring.dangerousBombDiscardMultiplier : 1;
      settlements.push({
        from: ctx.discarderSeat,
        to: seat,
        amount: base * multiplier,
        reason: dangerousDiscard ? "DANGEROUS_BOMB_DISCARD" : "WIN",
        detail: dangerousDiscard ? "dangerous Bomb discard" : "discard win",
      });
    }
  }

  const setBonuses: FanItem[] = [];
  if (best.candidate.shape === "STANDARD") {
    setBonuses.push(
      ...honorSetItems(ruleset, best.candidate.sets, seat, dealerSeat, ctx.roundWind),
    );
  }

  return {
    rawFan,
    paidFan,
    fanItems: best.items,
    bombs: best.bombs,
    validForShape: true,
    meetsMinimum,
    belowMinimum: !meetsMinimum,
    settlements,
    dangerousDiscard,
    setBonuses,
    winningHand: sortTiles(ctx.hand),
  };
}

export { emptyFlags as createEmptyDrawFlags };
