/**
 * Versioned Malaysian 3-player mahjong rulesets.
 *
 * The default ruleset implements the "KL Edition" documented by Jom Mahjong
 * (https://jommahjong.com/rules/malaysian-three-player-mahjong, checked 2026-10-21)
 * cross-checked against Straits Mahjong's "3 Kaki" guide. Every place where
 * Malaysian tables differ is a named option here rather than hidden in engine code.
 * See docs/GAME_RULES.md and docs/RULESET_DECISIONS.md.
 */

export type RoundWind = "E" | "S" | "W" | "N";

export interface Ruleset {
  id: string;
  version: string;
  name: string;
  description: string;
  sources: string[];
  players: 3;
  tiles: {
    suits: ["dot"];
    includeWinds: boolean;
    includeDragons: boolean;
    includeFlowers: boolean;
    includeSeasons: boolean;
    includeAnimals: boolean;
    includeFaces: boolean;
    feiCount: number;
  };
  deal: {
    dealerTiles: number;
    otherTiles: number;
  };
  wall: {
    /** Tiles left untouched by normal wall draws (tail replacements may still use them). */
    reserveForDraws: number;
  };
  minimumFan: number;
  maximumPaidFan: number;
  stake: number;
  claims: {
    allowChow: boolean;
    chowFromNextPlayerOnly: boolean;
    allowPong: boolean;
    allowKong: boolean;
    /** A meld shown on the table may hold up to this many Fei. */
    maxFeiInExposedPong: number;
    maxFeiInExposedChow: number;
    /** Jom KL app rule: cannot use Fei to Pong a tile type you already have exposed as a Pong. */
    forbidFeiPongOfOwnExposedPong: boolean;
    /** Optional house rule: after Chi/Pong, may not discard a tile from the claimed set. */
    forbidDiscardOfClaimedSet: boolean;
    /** Pong/Kong beats Chi; among Pong/Kong natural beats Fei then closer seat wins. */
    naturalPongBeatsFeiPong: boolean;
  };
  fei: {
    offeredFan: number;
    canCompletePair: boolean;
    canFormKong: boolean;
    /** Discarding a Fei offers it as a bonus and draws a replacement instead of entering the discard pile. */
    discardOffersFei: boolean;
    /** Drawing the natural tile represented by a Fei in an exposed meld swaps it back into the hand. */
    autoRaiseExposedFei: boolean;
    /** Two Fei may complete a sequence in a concealed hand (win validation). */
    allowTwoFeiConcealedChow: boolean;
  };
  kong: {
    /** Stake multipliers paid immediately when a Kong is declared. */
    concealedEachPays: number;
    addedEachPays: number;
    claimedDiscarderPays: number;
    allowRobbingAddedKong: boolean;
  };
  bonus: {
    /** Bonus tiles drawn from wall or tail are exposed and replaced from the tail. */
    replaceBonuses: boolean;
    flowerSeatFan: number;
    flowerFourFan: number;
    faceFan: number;
    animalFan: number;
    offeredFeiFan: number;
    completeFlowersSetFan: number;
    completeSeasonsSetFan: number;
    completeFacesSetFan: number;
    completeAnimalsSetFan: number;
  };
  scoring: {
    selfDrawFan: number;
    fullyConcealedDiscardWinFan: number;
    bonusReplacementWinFan: number;
    kongReplacementWinFan: number;
    robAddedKongFan: number;
    /**
     * Full Flush (all Dots, no honours) is not listed in the KL guidebook but is
     * 3 fan in Straits Mahjong's 3 Kaki table. Off by default (KL default), can be enabled.
     */
    fullFlushFan: number;
    mixedOneSuitFan: number;
    allSequencesFan: number;
    allTripletsFan: number;
    allOnesAndNinesFan: number;
    sevenPairsFan: number;
    allDotsSevenPairsFan: number;
    smallThreeFundamentalsFan: number;
    /** Honor set bonuses. */
    dragonSetFan: number;
    seatWindSetFan: number;
    roundWindSetFan: number;
    northSetFan: number;
    /** Every Bomb is worth this many raw fan. Raw fan can exceed the paid cap. */
    bombFan: number;
    /** Masked hands (three fundamental sets / four wind sets). */
    immediateEightFlowers: boolean;
    immediateSevenRobsOne: boolean;
    immediateOpeningFourFei: boolean;
    dangerousBombDiscardEnabled: boolean;
    dangerousBombMinOpenHonorSets: number;
    dangerousBombDiscardMultiplier: number;
    /** Rule for which seat number scores which flower/season. 4 always scores. */
    alwaysScoreFlowerFour: boolean;
  };
  payments: {
    /** Win payment per payer = paidFan * winMultiplier * stake. */
    winMultiplier: number;
    selfDrawEachOpponentPays: boolean;
    /** Immediate bombs (Opening Four Fei, Eight Flowers, Seven Robs One): each opponent pays this * stake. */
    immediateBombEachPaysMultiplier: number;
  };
  dealer: {
    repeatOnDealerWin: boolean;
    repeatOnDraw: boolean;
    /** Match winds in order. The KL app plays East, South, West and then ends. */
    rounds: RoundWind[];
  };
  /**
   * Rules that the researched sources leave uncertain. Values are explicit and
   * documented in docs/RULESET_DECISIONS.md. Engine reads these only through
   * the switches they control, never as hidden defaults.
   */
  decisionFlags: Record<string, string>;
}

export const MY_3P_KL_V1: Ruleset = {
  id: "my-3p-kl",
  version: "1.0.0",
  name: "Malaysian 3-Player — KL Edition",
  description:
    "84-tile three-player Malaysian mahjong: Dots, four winds, three Fundamentals, 16 bonus tiles and four Fei wildcards. 5 fan minimum, 10 paid fan cap.",
  sources: [
    "https://jommahjong.com/rules/malaysian-three-player-mahjong (KL Edition, checked 2026-10-21)",
    "https://straitsmahjong.com/guide/tables/three-player-mahjong (3 Kaki overview)",
    "https://en.wikipedia.org/wiki/Three-player_mahjong",
  ],
  players: 3,
  tiles: {
    suits: ["dot"],
    includeWinds: true,
    includeDragons: true,
    includeFlowers: true,
    includeSeasons: true,
    includeAnimals: true,
    includeFaces: true,
    feiCount: 4,
  },
  deal: { dealerTiles: 14, otherTiles: 13 },
  wall: { reserveForDraws: 7 },
  minimumFan: 5,
  maximumPaidFan: 10,
  stake: 1,
  claims: {
    allowChow: true,
    chowFromNextPlayerOnly: true,
    allowPong: true,
    allowKong: true,
    maxFeiInExposedPong: 2,
    maxFeiInExposedChow: 1,
    forbidFeiPongOfOwnExposedPong: true,
    forbidDiscardOfClaimedSet: false,
    naturalPongBeatsFeiPong: true,
  },
  fei: {
    offeredFan: 1,
    canCompletePair: true,
    canFormKong: false,
    discardOffersFei: true,
    autoRaiseExposedFei: true,
    allowTwoFeiConcealedChow: true,
  },
  kong: {
    concealedEachPays: 4,
    addedEachPays: 2,
    claimedDiscarderPays: 4,
    allowRobbingAddedKong: true,
  },
  bonus: {
    replaceBonuses: true,
    flowerSeatFan: 1,
    flowerFourFan: 1,
    faceFan: 1,
    animalFan: 1,
    offeredFeiFan: 1,
    completeFlowersSetFan: 1,
    completeSeasonsSetFan: 1,
    completeFacesSetFan: 1,
    completeAnimalsSetFan: 1,
  },
  scoring: {
    selfDrawFan: 0,
    fullyConcealedDiscardWinFan: 4,
    bonusReplacementWinFan: 1,
    kongReplacementWinFan: 1,
    robAddedKongFan: 1,
    fullFlushFan: 0,
    mixedOneSuitFan: 1,
    allSequencesFan: 2,
    allTripletsFan: 3,
    allOnesAndNinesFan: 1,
    sevenPairsFan: 4,
    allDotsSevenPairsFan: 5,
    smallThreeFundamentalsFan: 6,
    dragonSetFan: 1,
    seatWindSetFan: 1,
    roundWindSetFan: 1,
    northSetFan: 1,
    bombFan: 10,
    immediateEightFlowers: true,
    immediateSevenRobsOne: true,
    immediateOpeningFourFei: true,
    dangerousBombDiscardEnabled: true,
    dangerousBombMinOpenHonorSets: 2,
    dangerousBombDiscardMultiplier: 2,
    alwaysScoreFlowerFour: true,
  },
  payments: {
    winMultiplier: 2,
    selfDrawEachOpponentPays: true,
    immediateBombEachPaysMultiplier: 20,
  },
  dealer: {
    repeatOnDealerWin: true,
    repeatOnDraw: true,
    rounds: ["E", "S", "W"],
  },
  decisionFlags: {
    "D-01":
      "Primary ruleset is Jom Mahjong KL Edition (84 tiles, Dots only, 4 winds incl. North, 3 Fundamentals, 16 bonus tiles, 4 Fei).",
    "D-02":
      "Full Flush is not listed in the KL guidebook; default 0 fan. Set scoring.fullFlushFan=3 for Straits/3 Kaki tables.",
    "D-03":
      "KL guidebook allows Pong with two Fei (claims.maxFeiInExposedPong=2) while Straits says exposed sets hold at most one; configurable.",
    "D-04":
      "Pong/Kong priority tie between different seats resolves by natural-before-Fei then seat distance from discarder. No source ranks Kong over Pong.",
    "D-05":
      "Discarding a tile from a claimed set in the same turn is allowed by default (KL guidebook silent); enable claims.forbidDiscardOfClaimedSet for Straits style.",
    "D-06":
      "Scoring picks the highest-paying valid decomposition of the winning hand. Ties keep the first deterministic decomposition.",
    "D-07":
      "The last 7 tiles are never drawn normally (wall.reserveForDraws=7 per Straits). Tail replacement draws consume from the end.",
    "D-08":
      "Offer-Fei replacement win does not itself score the +1 bonus-replacement condition unless a bonus tile was also replaced (KL A1 says Flower / bonus replacement).",
    "D-09":
      "Dangerous-discard double liability applies only when the win scores at least one Bomb, the winning discard is an honour, and the winner has at least two open honour Pong/Kong melds before the win.",
    "D-10":
      "Kong bonus payments and win payments are settled separately and both appear in the settlement ledger.",
    "D-11":
      "Dealer repeats on dealer win and on drawn hands; otherwise dealership passes to the next seat. Match ends after East, South and West rounds.",
    "D-12":
      "Seven Pairs scoring does not combine with All Sequences/All Triplets but does combine with bonus, honour-set, Mixed One Suit and All Ones and Nines patterns where applicable.",
    "D-13":
      "All honour set bonuses stack for a seat wind that is also the round wind (KL guidebook explicit). North scores once in the round/North category.",
    "D-14":
      "A winning hand must reach minimumFan raw fan; Bombs add 10 raw fan each and paid fan is capped at maximumPaidFan.",
  },
};

export const RULESETS: Record<string, Ruleset> = {
  [MY_3P_KL_V1.id]: MY_3P_KL_V1,
};

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonicalize((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

/** FNV-1a 32-bit hash of canonical JSON, used to pin ruleset versions in saved games. */
export function hashRuleset(ruleset: Ruleset): string {
  const text = JSON.stringify(canonicalize(ruleset));
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function validateRuleset(ruleset: Ruleset): string[] {
  const errors: string[] = [];
  if (ruleset.players !== 3) errors.push("players must be 3");
  if (!ruleset.tiles.suits.includes("dot")) errors.push("Dots suit is required for the 3P tile set");
  if (ruleset.deal.dealerTiles !== 14) errors.push("dealer must receive 14 tiles");
  if (ruleset.deal.otherTiles !== 13) errors.push("non-dealers must receive 13 tiles");
  if (ruleset.minimumFan < 1) errors.push("minimumFan must be >= 1");
  if (ruleset.maximumPaidFan < ruleset.minimumFan)
    errors.push("maximumPaidFan must be >= minimumFan");
  if (!(ruleset.stake > 0)) errors.push("stake must be > 0");
  if (!ruleset.dealer.rounds.length) errors.push("dealer.rounds must not be empty");
  if (!ruleset.claims.allowChow && ruleset.claims.maxFeiInExposedChow > 0) {
    // harmless, but note for operators
  }
  return errors;
}

export function getRuleset(id: string): Ruleset {
  const ruleset = RULESETS[id];
  if (!ruleset) throw new Error(`Unknown ruleset: ${id}`);
  const errors = validateRuleset(ruleset);
  if (errors.length) throw new Error(`Invalid ruleset ${id}: ${errors.join("; ")}`);
  return ruleset;
}

export function listRulesets(): Array<{ id: string; version: string; name: string }> {
  return Object.values(RULESETS).map((r) => ({ id: r.id, version: r.version, name: r.name }));
}
