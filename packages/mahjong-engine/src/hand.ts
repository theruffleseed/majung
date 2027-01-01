import type { Ruleset } from "@maju-ng/rulesets";
import {
  DOT_KINDS,
  FEI,
  NATURAL_KINDS,
  bonusNumber,
  countTiles,
  isBonus,
  isDot,
  isFei,
  isHonor,
  isNatural,
  isNumberedBonus,
  kindFromIndex,
  naturalIndex,
  type TileKind,
} from "./tiles";
import type { Meld } from "./types";

export interface FormedSet {
  type: "CHOW" | "PONG" | "KONG";
  /** Naturalized tiles (Fei already assigned). Kongs have four tiles. */
  tiles: TileKind[];
  /** True if declared on the table (exposed) or a declared Kong. */
  open: boolean;
  fromMeld?: Meld;
}

export interface StandardCandidate {
  shape: "STANDARD";
  sets: FormedSet[];
  pair: [TileKind, TileKind];
  tiles: TileKind[];
}

export interface SevenPairsCandidate {
  shape: "SEVEN_PAIRS";
  pairs: Array<[TileKind, TileKind]>;
  tiles: TileKind[];
}

export interface ThirteenOrphansCandidate {
  shape: "THIRTEEN_ORPHANS";
  tiles: TileKind[];
}

export type HandCandidate = StandardCandidate | SevenPairsCandidate | ThirteenOrphansCandidate;

export interface ConcealedSet {
  type: "CHOW" | "PONG";
  tiles: TileKind[];
}

export interface ConcealedDecomposition {
  sets: ConcealedSet[];
  pair: [TileKind, TileKind];
}

function countsOf(tiles: TileKind[]): number[] {
  const counts = new Array<number>(16).fill(0);
  for (const t of tiles) {
    if (isNatural(t)) counts[naturalIndex(t)]++;
  }
  return counts;
}

function signatureOf(sets: Array<{ type: string; tiles: TileKind[] }>, pair: [TileKind, TileKind]): string {
  const strings = sets.map((s) => `${s.type}:${s.tiles.join(",")}`).sort();
  const p = [...pair].sort().join(",");
  return `${strings.join("|")}=${p}`;
}

/**
 * Enumerate every structural decomposition of a concealed hand into sets + pair,
 * using Fei as wildcards. Deterministic order. A set may be a triplet or a Dots
 * sequence; concealed Kongs are never formed here (Kongs must be declared).
 */
export function decomposeStandard(hand: TileKind[], setsNeeded: number): ConcealedDecomposition[] {
  if (setsNeeded < 0 || setsNeeded > 4) return [];
  const wilds = countTiles(hand, FEI);
  const counts = countsOf(hand);
  const totalNatural = counts.reduce((a, b) => a + b, 0);
  if (totalNatural + wilds !== setsNeeded * 3 + 2) return [];

  const results = new Map<string, ConcealedDecomposition>();

  type PairChoice = { kind: TileKind; wildsUsed: number };
  const pairChoices: PairChoice[] = [];
  for (let i = 0; i < NATURAL_KINDS.length; i++) {
    const kind = NATURAL_KINDS[i];
    if (counts[i] >= 2) pairChoices.push({ kind, wildsUsed: 0 });
    if (counts[i] >= 1 && wilds >= 1) pairChoices.push({ kind, wildsUsed: 1 });
  }
  if (wilds >= 2) {
    for (const kind of NATURAL_KINDS) pairChoices.push({ kind, wildsUsed: 2 });
  }

  for (const pairChoice of pairChoices) {
    const c = [...counts];
    let w = wilds - pairChoice.wildsUsed;
    if (pairChoice.wildsUsed === 0) {
      c[naturalIndex(pairChoice.kind)] -= 2;
    } else if (pairChoice.wildsUsed === 1) {
      c[naturalIndex(pairChoice.kind)] -= 1;
    } else {
      // two wildcards form the pair
    }
    if (w < 0 || c.some((x) => x < 0)) continue;

    const acc: ConcealedSet[] = [];
    const search = (countsNow: number[], wildsNow: number, setsLeft: number) => {
      if (setsLeft === 0) {
        if (wildsNow === 0 && countsNow.every((x) => x === 0)) {
          const sets = acc.map((s) => ({ type: s.type, tiles: [...s.tiles] }));
          const pair: [TileKind, TileKind] = [pairChoice.kind, pairChoice.kind];
          const sig = signatureOf(sets, pair);
          if (!results.has(sig)) results.set(sig, { sets, pair });
        }
        return;
      }
      const first = countsNow.findIndex((x) => x > 0);
      if (first === -1) {
        // Only wildcards remain. They must fill the remaining sets alone.
        if (wildsNow !== setsLeft * 3) return;
        if (wildsNow === 3) {
          for (const kind of NATURAL_KINDS) {
            acc.push({ type: "PONG", tiles: [kind, kind, kind] });
            search(countsNow, 0, setsLeft - 1);
            acc.pop();
          }
          for (let start = 1; start <= 7; start++) {
            const seq = [start, start + 1, start + 2].map((r) => `${r}d` as TileKind);
            acc.push({ type: "CHOW", tiles: seq });
            search(countsNow, 0, setsLeft - 1);
            acc.pop();
          }
          return;
        }
        // More than 6 wildcards cannot occur in this ruleset (4 Fei), but handle generically.
        const combos = pureWildSets(wildsNow / 3);
        for (const combo of combos) {
          acc.push(...combo);
          search(countsNow, 0, 0);
          acc.splice(acc.length - combo.length, combo.length);
        }
        return;
      }

      const kind = kindFromIndex(first);
      const rank = isDot(kind) ? Number(kind[0]) : null;

      // Triplet using as many natural copies as possible (up to 3) plus Fei.
      {
        const naturalUse = Math.min(3, countsNow[first]);
        const wildsUse = 3 - naturalUse;
        if (wildsUse <= wildsNow) {
          const next = [...countsNow];
          next[first] -= naturalUse;
          acc.push({ type: "PONG", tiles: [kind, kind, kind] });
          search(next, wildsNow - wildsUse, setsLeft - 1);
          acc.pop();
        }
      }

      // Dots sequence containing this kind.
      if (rank !== null) {
        const minStart = Math.max(1, rank - 2);
        const maxStart = Math.min(7, rank);
        for (let start = minStart; start <= maxStart; start++) {
          const ranks = [start, start + 1, start + 2];
          const others = ranks.filter((r) => r !== rank);
          const indexes = others.map((r) => naturalIndex(`${r}d` as TileKind));
          // Each other rank is supplied by a natural tile if available, otherwise a Fei.
          // Enumerate the choice when both are possible; dedupe removes identical structures.
          const options: Array<{ useNatural: boolean; idx: number }>[] = indexes.map((idx) => {
            const opts: Array<{ useNatural: boolean; idx: number }> = [];
            if (countsNow[idx] > 0) opts.push({ useNatural: true, idx });
            if (wildsNow > 0) opts.push({ useNatural: false, idx });
            return opts;
          });
          const walk = (i: number, next: number[], wildsLeft: number) => {
            if (i === options.length) {
              const seq = ranks.map((r) => `${r}d` as TileKind);
              const sig = signatureOf([...acc, { type: "CHOW", tiles: seq }], [pairChoice.kind, pairChoice.kind]);
              if (!results.has(sig)) {
                acc.push({ type: "CHOW", tiles: seq });
                search(next, wildsLeft, setsLeft - 1);
                acc.pop();
              }
              return;
            }
            for (const opt of options[i]) {
              const n2 = [...next];
              let w2 = wildsLeft;
              if (opt.useNatural) n2[opt.idx] -= 1;
              else w2 -= 1;
              if (w2 < 0 || n2[opt.idx] < 0) continue;
              walk(i + 1, n2, w2);
            }
          };
          // Consume one natural copy of the current kind for this sequence.
          const next = [...countsNow];
          next[first] -= 1;
          walk(0, next, wildsNow);
        }
      }
    };

    search(c, w, setsNeeded);
  }

  return [...results.values()];
}

function pureWildSets(setCount: number): ConcealedSet[][] {
  if (setCount === 0) return [[]];
  const singles: ConcealedSet[] = [];
  for (const kind of NATURAL_KINDS) singles.push({ type: "PONG", tiles: [kind, kind, kind] });
  for (let start = 1; start <= 7; start++) {
    singles.push({
      type: "CHOW",
      tiles: [start, start + 1, start + 2].map((r) => `${r}d` as TileKind),
    });
  }
  if (setCount === 1) return singles.map((s) => [s]);
  // Not reachable with four Fei, but keeps the function total.
  const out: ConcealedSet[][] = [];
  for (const a of singles) for (const b of singles) out.push([a, b]);
  return out;
}

/** Naturalize a declared meld: replace Fei slots with the represented natural tile. */
export function naturalizeMeld(meld: Meld): FormedSet {
  if (meld.type === "CHOW") {
    if (meld.feiSlots === 0) {
      return { type: "CHOW", tiles: [...meld.tiles], open: !meld.concealed, fromMeld: meld };
    }
    // Reconstruct the ordered sequence with Fei substituted by representKind.
    const rep = meld.representKind;
    if (!rep) throw new Error("Fei Chow is missing representKind");
    const tiles = meld.tiles.map((t) => (t === FEI ? rep : t));
    const sorted = [...tiles].sort((a, b) => Number(a[0]) - Number(b[0]));
    return { type: "CHOW", tiles: sorted, open: !meld.concealed, fromMeld: meld };
  }
  const kind = meld.type === "PONG" && meld.feiSlots > 0 ? meld.representKind : meld.tiles[0];
  if (!kind) throw new Error("Meld has no tiles");
  const count = meld.type === "KONG" ? 4 : 3;
  return {
    type: meld.type,
    tiles: new Array<TileKind>(count).fill(kind),
    open: !meld.concealed,
    fromMeld: meld,
  };
}

export function hasOpenMeld(melds: Meld[]): boolean {
  return melds.some((m) => !m.concealed);
}

/** Enumerate seven-pairs decompositions (with Fei assigned to natural kinds). */
export function decomposeSevenPairs(hand: TileKind[]): SevenPairsCandidate[] {
  if (hand.length !== 14) return [];
  const wilds = countTiles(hand, FEI);
  const counts = countsOf(hand);
  const oddIndexes: number[] = [];
  for (let i = 0; i < counts.length; i++) if (counts[i] % 2 === 1) oddIndexes.push(i);
  if (oddIndexes.length > wilds) return [];
  const remainingWilds = wilds - oddIndexes.length;
  if (remainingWilds < 0 || remainingWilds % 2 !== 0) return [];

  const basePairs: Array<[TileKind, TileKind]> = [];
  for (let i = 0; i < counts.length; i++) {
    const kind = NATURAL_KINDS[i];
    const pairs = Math.floor(counts[i] / 2);
    for (let p = 0; p < pairs; p++) basePairs.push([kind, kind]);
  }
  for (const i of oddIndexes) {
    const kind = NATURAL_KINDS[i];
    basePairs.push([kind, kind]); // paired with one Fei
  }

  const wildPairCount = remainingWilds / 2;
  const results: SevenPairsCandidate[] = [];
  const seen = new Set<string>();

  const chooseWildPairs = (start: number, chosen: TileKind[]) => {
    if (chosen.length === wildPairCount) {
      const pairs = [...basePairs, ...chosen.map((k) => [k, k] as [TileKind, TileKind])];
      pairs.sort((a, b) => naturalIndex(a[0]) - naturalIndex(b[0]));
      const sig = pairs.map((p) => p[0]).join(",");
      if (!seen.has(sig)) {
        seen.add(sig);
        results.push({ shape: "SEVEN_PAIRS", pairs, tiles: pairs.flat() });
      }
      return;
    }
    for (let i = start; i < NATURAL_KINDS.length; i++) {
      chosen.push(NATURAL_KINDS[i]);
      chooseWildPairs(i, chosen);
      chosen.pop();
    }
  };
  chooseWildPairs(0, []);
  return results;
}

export const ORPHAN_KINDS: TileKind[] = [
  "1d", "9d", "E", "S", "W", "N", "Rd", "Gn", "Wh",
];

export function isThirteenOrphans(hand: TileKind[], meldCount: number): boolean {
  if (meldCount !== 0 || hand.length !== 14) return false;
  if (countTiles(hand, FEI) !== 4) return false;
  const counts = countsOf(hand);
  const orphanIndexes = new Set(ORPHAN_KINDS.map((k) => naturalIndex(k)));
  let totalNatural = 0;
  let allPresentOnce = true;
  let extra = 0;
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] === 0) continue;
    if (!orphanIndexes.has(i)) return false;
    totalNatural += counts[i];
    if (counts[i] < 1) allPresentOnce = false;
    if (counts[i] > 1) extra += counts[i] - 1;
  }
  if (totalNatural !== 10) return false;
  for (const k of ORPHAN_KINDS) if (counts[naturalIndex(k)] < 1) allPresentOnce = false;
  return allPresentOnce && extra === 1;
}

const NINE_GATES_BASE = [3, 1, 1, 1, 1, 1, 1, 1, 3];

/** Nine Gates: Dots-only concealed base 1112345678999 + one extra, with Fei covering gaps. */
export function nineGatesExtraRank(hand: TileKind[], meldCount: number): number | null {
  if (meldCount !== 0 || hand.length !== 14) return null;
  const counts = countsOf(hand);
  // No honours allowed.
  for (let i = 9; i < counts.length; i++) if (counts[i] > 0) return null;
  const wilds = countTiles(hand, FEI);
  for (let extra = 0; extra < 9; extra++) {
    let fits = true;
    let deficit = 0;
    for (let r = 0; r < 9; r++) {
      const target = NINE_GATES_BASE[r] + (r === extra ? 1 : 0);
      if (counts[r] > target) {
        fits = false;
        break;
      }
      deficit += target - counts[r];
    }
    if (fits && deficit === wilds) return extra + 1;
  }
  return null;
}

export function isSevenFlowers(bonuses: TileKind[]): boolean {
  let flowers = 0;
  let seasons = 0;
  for (const b of bonuses) {
    if (b === "F1" || b === "F2" || b === "F3" || b === "F4") flowers++;
    if (b === "S1" || b === "S2" || b === "S3" || b === "S4") seasons++;
  }
  return (flowers === 4 && seasons >= 3) || (seasons === 4 && flowers >= 3);
}

export function numberedBonusSummary(bonuses: TileKind[]): { flowers: number; seasons: number } {
  let flowers = 0;
  let seasons = 0;
  for (const b of bonuses) {
    if (b === "F1" || b === "F2" || b === "F3" || b === "F4") flowers++;
    if (b === "S1" || b === "S2" || b === "S3" || b === "S4") seasons++;
  }
  return { flowers, seasons };
}

export function ownedFeiCount(hand: TileKind[], melds: Meld[], offeredFei: TileKind[]): number {
  let n = countTiles(hand, FEI) + offeredFei.length;
  for (const m of melds) n += countTiles(m.tiles, FEI);
  return n;
}

export function hasAnyBonus(bonuses: TileKind[]): boolean {
  // Offered Fei are allowed for No Flower Win (Jom KL guide): only Flowers,
  // Seasons, Faces and Animals disqualify it.
  return bonuses.some((b) => isBonus(b) && b !== FEI);
}

export function onlyOrphansOrHonors(tiles: TileKind[]): boolean {
  return tiles.every((t) => {
    if (t === "1d" || t === "9d") return true;
    return isHonor(t);
  });
}

/** Count open honour Pong/Kong melds (used for dangerous Bomb discard liability). */
export function countOpenHonorSets(melds: Meld[]): number {
  let count = 0;
  for (const meld of melds) {
    if (meld.concealed) continue;
    if (meld.type !== "PONG" && meld.type !== "KONG") continue;
    const natural = naturalizeMeld(meld);
    const kind = natural.tiles[0];
    if (isHonor(kind)) count++;
  }
  return count;
}

/** Tiles that make a given concealed hand win, for UI hints and tests. Not used to make server decisions. */
export function waitingTiles(hand: TileKind[], melds: Meld[], ruleset: Ruleset): TileKind[] {
  const needed = 14 - melds.length * 3 - hand.length;
  if (needed !== 1) return [];
  const waits: TileKind[] = [];
  for (const kind of NATURAL_KINDS) {
    const candidateHand = [...hand, kind];
    const setsNeeded = 4 - melds.length;
    if (decomposeStandard(candidateHand, setsNeeded).length > 0) waits.push(kind);
    else if (
      melds.length === 0 &&
      (decomposeSevenPairs(candidateHand).length > 0 || isThirteenOrphans(candidateHand, 0))
    ) {
      waits.push(kind);
    }
  }
  if (ruleset.fei.canFormKong) waits.push(FEI);
  return waits;
}

export const _internal = { countsOf, isNumberedBonus, bonusNumber, DOT_KINDS, isFei };
