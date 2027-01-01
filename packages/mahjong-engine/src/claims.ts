import type { Ruleset } from "@maju-ng/rulesets";
import {
  DOT_KINDS,
  FEI,
  countTiles,
  dotRank,
  isDot,
  isNatural,
  type TileKind,
} from "./tiles";
import {
  createEmptyDrawFlags,
  evaluateWin,
  type WinEvaluation,
} from "./scoring";
import type {
  ChowOption,
  ClaimOption,
  GameState,
  PongOption,
  Seat,
  SelfActions,
} from "./types";

export function nextSeat(seat: Seat): Seat {
  return ((seat + 1) % 3) as Seat;
}

export function prevSeat(seat: Seat): Seat {
  return ((seat + 2) % 3) as Seat;
}

/** Seats in claim-priority order: closer to the discarder first, following play order. */
export function seatsFromDiscarder(discarder: Seat): Seat[] {
  return [nextSeat(discarder), prevSeat(discarder)];
}

export interface ClaimEvaluation {
  option?: ClaimOption;
  winEvaluation?: WinEvaluation;
}

export function computeClaimOption(
  state: GameState,
  seat: Seat,
  discarder: Seat,
  tile: TileKind,
  firstDiscardOfHand: boolean,
): ClaimEvaluation {
  const ruleset = state.ruleset;
  const player = state.players[seat];
  if (seat === discarder) return {};
  if (tile === FEI || !isNatural(tile)) return {};

  let winEvaluation: WinEvaluation | undefined;
  let canWin = false;
  if (player.hand.length + 1 === 14 - 3 * player.melds.length) {
    winEvaluation = evaluateWin({
      ruleset,
      player,
      hand: [...player.hand, tile],
      seat,
      dealerSeat: state.dealerSeat,
      roundWind: state.roundWind,
      source: "DISCARD",
      flags: createEmptyDrawFlags(),
      discardsMadeBeforeWin: state.discardsMade,
      discarderSeat: discarder,
      firstDiscardOfHand,
      winningTile: tile,
    });
    canWin = winEvaluation.validForShape && winEvaluation.meetsMinimum;
  }

  const pong: PongOption[] = [];
  if (ruleset.claims.allowPong) {
    const naturalCount = countTiles(player.hand, tile);
    const feiCount = countTiles(player.hand, FEI);
    const maxFei = ruleset.claims.maxFeiInExposedPong;
    for (let feiSlots = 0; feiSlots <= maxFei; feiSlots++) {
      const naturalNeeded = 2 - feiSlots;
      if (naturalNeeded < 0) continue;
      if (naturalCount < naturalNeeded || feiCount < feiSlots) continue;
      if (
        feiSlots > 0 &&
        ruleset.claims.forbidFeiPongOfOwnExposedPong &&
        player.melds.some(
          (m) => m.type === "PONG" && !m.concealed && (m.feiSlots === 0 ? m.tiles[0] === tile : m.representKind === tile),
        )
      ) {
        continue;
      }
      const fromHand: TileKind[] = [];
      for (let i = 0; i < naturalNeeded; i++) fromHand.push(tile);
      for (let i = 0; i < feiSlots; i++) fromHand.push(FEI);
      pong.push({ feiSlots, fromHand });
    }
  }

  const kong =
    ruleset.claims.allowKong && isNatural(tile) && countTiles(player.hand, tile) >= 3;

  const chow: ChowOption[] = [];
  const canChow =
    ruleset.claims.allowChow &&
    isDot(tile) &&
    (!ruleset.claims.chowFromNextPlayerOnly || seat === nextSeat(discarder));
  if (canChow) {
    const rank = dotRank(tile)!;
    const feiCount = countTiles(player.hand, FEI);
    const maxFei = Math.min(1, ruleset.claims.maxFeiInExposedChow);
    const minStart = Math.max(1, rank - 2);
    const maxStart = Math.min(7, rank);
    for (let start = minStart; start <= maxStart; start++) {
      const ranks = [start, start + 1, start + 2];
      const others = ranks.filter((r) => r !== rank);
      const choicesPerOther = others.map((r) => {
        const kind = `${r}d` as TileKind;
        const opts: Array<{ kind: TileKind; fei: boolean }> = [];
        if (countTiles(player.hand, kind) > 0) opts.push({ kind, fei: false });
        if (feiCount > 0) opts.push({ kind, fei: true });
        return opts;
      });
      if (choicesPerOther.some((o) => o.length === 0)) continue;
      for (const firstChoice of choicesPerOther[0]) {
        for (const secondChoice of choicesPerOther[1]) {
          const chosen = [firstChoice, secondChoice];
          const feiUse = chosen.filter((c) => c.fei).length;
          if (feiUse > maxFei || feiUse > feiCount) continue;
          // Both other ranks cannot need the same natural copy; ranks are distinct.
          const tiles: TileKind[] = ranks.map((r) => `${r}d` as TileKind);
          let representKind: TileKind | undefined;
          for (let i = 0; i < 2; i++) {
            if (chosen[i].fei) {
              const idx = tiles.indexOf(chosen[i].kind);
              if (idx >= 0) tiles[idx] = FEI;
              representKind = chosen[i].kind;
            }
          }
          const fromHand = chosen.map((c) => (c.fei ? FEI : c.kind));
          chow.push({
            sequenceStart: start,
            tiles,
            feiSlots: feiUse,
            representKind: feiUse === 1 ? representKind : undefined,
            fromHand,
          });
        }
      }
    }
  }

  if (!canWin && pong.length === 0 && !kong && chow.length === 0) {
    return { winEvaluation };
  }

  return {
    winEvaluation,
    option: {
      seat,
      canWin,
      winPreview: canWin && winEvaluation ? winEvaluation : undefined,
      pong,
      kong,
      chow,
    },
  };
}

/** Evaluate whether a seat can win on a tile being added to a Kong (rob the Kong). */
export function computeRobberyWin(
  state: GameState,
  seat: Seat,
  declarer: Seat,
  tile: TileKind,
): WinEvaluation | undefined {
  const player = state.players[seat];
  if (seat === declarer) return undefined;
  if (tile === FEI || !isNatural(tile)) return undefined;
  if (player.hand.length + 1 !== 14 - 3 * player.melds.length) return undefined;
  return evaluateWin({
    ruleset: state.ruleset,
    player,
    hand: [...player.hand, tile],
    seat,
    dealerSeat: state.dealerSeat,
    roundWind: state.roundWind,
    source: "DISCARD",
    flags: { ...createEmptyDrawFlags(), robAddedKong: true },
    discardsMadeBeforeWin: state.discardsMade,
    discarderSeat: declarer,
    firstDiscardOfHand: false,
    winningTile: tile,
  });
}

export function getSelfActions(state: GameState): SelfActions {
  const seat = state.turnSeat;
  const player = state.players[seat];
  const ruleset = state.ruleset;
  const winEvaluation = evaluateWin({
    ruleset,
    player,
    hand: player.hand,
    seat,
    dealerSeat: state.dealerSeat,
    roundWind: state.roundWind,
    source: "SELF_DRAW",
    flags: state.drawFlags,
    discardsMadeBeforeWin: state.discardsMade,
  });
  const canWin = winEvaluation.validForShape && winEvaluation.meetsMinimum;

  const concealedKongs: TileKind[] = [];
  for (const kind of DOT_KINDS) if (countTiles(player.hand, kind) >= 4) concealedKongs.push(kind);
  for (const kind of ["E", "S", "W", "N", "Rd", "Gn", "Wh"] as TileKind[]) {
    if (countTiles(player.hand, kind) >= 4) concealedKongs.push(kind);
  }

  const addedKongs: TileKind[] = [];
  for (const meld of player.melds) {
    if (meld.type !== "PONG" || meld.concealed || meld.feiSlots > 0) continue;
    const kind = meld.tiles[0];
    if (isNatural(kind) && countTiles(player.hand, kind) >= 1) addedKongs.push(kind);
  }

  return {
    canWin,
    winPreview: canWin ? winEvaluation : undefined,
    canOfferFei: countTiles(player.hand, FEI) > 0,
    concealedKongs,
    addedKongs,
    forbiddenDiscards: state.forbiddenDiscardKinds ? [...state.forbiddenDiscardKinds] : [],
    mustDiscard: true,
  };
}

export function makePongMeld(tile: TileKind, option: PongOption, discarder: Seat, meldId: string) {
  const tiles: TileKind[] = [tile, ...option.fromHand.filter((t) => t !== FEI), ...option.fromHand.filter((t) => t === FEI)];
  // Keep three tiles; claimed discard is one natural copy of `tile`.
  return {
    id: meldId,
    type: "PONG" as const,
    tiles,
    feiSlots: option.feiSlots,
    representKind: option.feiSlots > 0 ? tile : undefined,
    concealed: false,
    claimed: true,
    from: discarder,
  };
}

export function makeChowMeld(option: ChowOption, discarder: Seat, meldId: string) {
  return {
    id: meldId,
    type: "CHOW" as const,
    tiles: [...option.tiles],
    feiSlots: option.feiSlots,
    representKind: option.feiSlots === 1 ? option.representKind : undefined,
    concealed: false,
    claimed: true,
    from: discarder,
  };
}

export function winEvaluationForDisplay(ruleset: Ruleset): void {
  // Reserved for future preview helpers; keeps the import of Ruleset meaningful for tests.
  void ruleset;
}
