import {
  MY_3P_KL_V1,
  hashRuleset,
  type RoundWind,
  type Ruleset,
} from "@maju-ng/rulesets";
import {
  FEI,
  buildTileInventory,
  countTiles,
  isBonus,
  isNatural,
  isNumberedBonus,
  isFei,
  removeTiles,
  seatNumberFor,
  seatWindFor,
  sortTiles,
  type TileKind,
} from "./tiles";
import { createRng, shuffle } from "./rng";
import {
  computeClaimOption,
  computeRobberyWin,
  getSelfActions,
  makeChowMeld,
  makePongMeld,
  nextSeat,
  seatsFromDiscarder,
} from "./claims";
import { createEmptyDrawFlags, evaluateWin } from "./scoring";
import { isSevenFlowers, numberedBonusSummary, ownedFeiCount } from "./hand";
import type {
  ActionErrorCode,
  ActionFailure,
  ActionResult,
  ActionSuccess,
  ChowOption,
  ClaimOption,
  ClaimResponse,
  ClaimWindow,
  ClientGameState,
  DrawFlags,
  FanItem,
  GameAction,
  GameEvent,
  GameState,
  Meld,
  PlayerState,
  PlayerView,
  PublicPlayerView,
  RobberyWindow,
  RoundResult,
  Seat,
  Settlement,
  WinPreview,
} from "./types";

export const ENGINE_VERSION = "0.1.0";

class EngineError extends Error {
  code: ActionErrorCode;
  constructor(code: ActionErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

function fail(code: ActionErrorCode, message: string): never {
  throw new EngineError(code, message);
}

function emit(
  state: GameState,
  event: Omit<GameEvent, "seq">,
): GameEvent {
  const full: GameEvent = { seq: state.events.length + 1, ...event };
  state.events.push(full);
  return full;
}

function emptyFlags(): DrawFlags {
  return createEmptyDrawFlags();
}

function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

function makePlayer(seat: Seat): PlayerState {
  return {
    seat,
    hand: [],
    melds: [],
    bonuses: [],
    offeredFei: [],
    discards: [],
    connected: true,
  };
}

function sortHand(player: PlayerState): void {
  player.hand = sortTiles(player.hand);
}

function wallRemaining(state: GameState): number {
  return Math.max(0, state.wallTail - state.wallHead + 1);
}

function canDrawNormal(state: GameState): boolean {
  return wallRemaining(state) > state.ruleset.wall.reserveForDraws;
}

function canDrawTail(state: GameState): boolean {
  return state.wallTail >= state.wallHead;
}

function nextMeldId(state: GameState): string {
  return `m${state.events.length + 1}`;
}

function netFromSettlements(settlements: Settlement[]): [number, number, number] {
  const net: [number, number, number] = [0, 0, 0];
  for (const s of settlements) {
    net[s.from] -= s.amount;
    net[s.to] += s.amount;
  }
  return net;
}

function addSettlement(state: GameState, settlement: Settlement): void {
  state.settlements.push(settlement);
  emit(state, {
    type: "PAYMENT_SETTLED",
    from: settlement.from,
    to: settlement.to,
    amount: settlement.amount,
    data: { reason: settlement.reason, detail: settlement.detail },
  });
}

function addSettlements(state: GameState, settlements: Settlement[]): void {
  for (const s of settlements) addSettlement(state, s);
}

function updateMatchScores(state: GameState): void {
  const net = netFromSettlements(state.settlements);
  for (let i = 0; i < 3; i++) state.matchScores[i] += net[i];
}

interface DealerTransition {
  nextDealerSeat: Seat;
  nextRoundWind: RoundWind;
  nextRoundStartDealer: Seat;
  dealerChanged: boolean;
  roundAdvanced: boolean;
  matchComplete: boolean;
}

export function computeDealerTransition(state: GameState): DealerTransition {
  if (!state.result) throw new Error("Cannot compute dealer transition before round completion");
  const ruleset = state.ruleset;
  let nextDealer = state.dealerSeat;
  let dealerChanged = false;
  if (state.result.outcome === "DRAW") {
    if (!ruleset.dealer.repeatOnDraw) {
      nextDealer = nextSeat(state.dealerSeat);
      dealerChanged = true;
    }
  } else if (state.result.winnerSeat !== undefined) {
    const winner = state.result.winnerSeat;
    if (winner === state.dealerSeat && ruleset.dealer.repeatOnDealerWin) {
      // dealer keeps the seat
    } else {
      nextDealer = nextSeat(state.dealerSeat);
      dealerChanged = true;
    }
  }

  let nextRoundWind = state.roundWind;
  let nextRoundStartDealer = state.roundStartDealer;
  let roundAdvanced = false;
  let matchComplete = false;

  if (dealerChanged && nextDealer === state.roundStartDealer) {
    const rounds = ruleset.dealer.rounds;
    const idx = rounds.indexOf(state.roundWind);
    if (idx === -1 || idx >= rounds.length - 1) {
      matchComplete = true;
    } else {
      nextRoundWind = rounds[idx + 1];
      nextRoundStartDealer = nextDealer;
      roundAdvanced = true;
    }
  }

  return {
    nextDealerSeat: nextDealer,
    nextRoundWind,
    nextRoundStartDealer,
    dealerChanged,
    roundAdvanced,
    matchComplete,
  };
}

function emitBombs(state: GameState, seat: Seat, bombs: string[]): void {
  for (const code of bombs) {
    emit(state, { type: "BOMB_DECLARED", seat, data: { code, fan: state.ruleset.scoring.bombFan } });
  }
}

function finalizeDrawRound(state: GameState): void {
  if (state.phase === "ROUND_COMPLETED") return;
  state.phase = "ROUND_COMPLETED";
  state.claimWindow = undefined;
  state.robberyWindow = undefined;
  state.lastDiscard = undefined;
  state.forbiddenDiscardKinds = undefined;
  const result: RoundResult = {
    outcome: "DRAW",
    fanItems: [],
    bombs: [],
    settlementStartIndex: 0,
  };
  state.result = result;
  updateMatchScores(state);
  const transition = computeDealerTransition(state);
  if (transition.matchComplete) state.matchComplete = true;
  emit(state, { type: "ROUND_COMPLETED", data: { outcome: "DRAW", matchComplete: state.matchComplete } });
  if (state.matchComplete) emit(state, { type: "MATCH_COMPLETED" });
}

function finalizeImmediateBomb(state: GameState, winnerSeat: Seat, code: string, label: string): void {
  const ruleset = state.ruleset;
  const fan = ruleset.scoring.bombFan;
  const paidFan = Math.min(fan, ruleset.maximumPaidFan);
  const fanItems: FanItem[] = [{ code, label, fan }];
  const each = ruleset.payments.immediateBombEachPaysMultiplier * ruleset.stake;
  const settlements: Settlement[] = [];
  for (let other = 0 as Seat; other < 3; other = (other + 1) as Seat) {
    if (other === winnerSeat) continue;
    settlements.push({
      from: other,
      to: winnerSeat,
      amount: each,
      reason: "IMMEDIATE_BOMB",
      detail: code,
    });
  }
  state.phase = "ROUND_COMPLETED";
  state.claimWindow = undefined;
  state.robberyWindow = undefined;
  state.lastDiscard = undefined;
  state.result = {
    outcome: "WIN",
    winnerSeat,
    source: "IMMEDIATE",
    rawFan: fan,
    paidFan,
    fanItems,
    bombs: [code],
    winningHand: [...state.players[winnerSeat].hand],
    settlementStartIndex: 0,
  };
  emit(state, { type: "BOMB_DECLARED", seat: winnerSeat, data: { code, label, fan } });
  addSettlements(state, settlements);
  emit(state, {
    type: "WIN_DECLARED",
    seat: winnerSeat,
    data: { source: "IMMEDIATE", code, rawFan: fan, paidFan, fanItems, bombs: [code] },
  });
  updateMatchScores(state);
  const transition = computeDealerTransition(state);
  if (transition.matchComplete) state.matchComplete = true;
  emit(state, {
    type: "ROUND_COMPLETED",
    seat: winnerSeat,
    data: { outcome: "WIN", source: "IMMEDIATE", code, matchComplete: state.matchComplete },
  });
  if (state.matchComplete) emit(state, { type: "MATCH_COMPLETED" });
}

function finalizeWin(
  state: GameState,
  params: {
    winnerSeat: Seat;
    loserSeat?: Seat;
    source: "SELF_DRAW" | "DISCARD";
    evaluation: ReturnType<typeof evaluateWin>;
    winningTile?: TileKind;
  },
): void {
  const { winnerSeat, loserSeat, source, evaluation, winningTile } = params;
  const winner = state.players[winnerSeat];
  state.phase = "ROUND_COMPLETED";
  state.claimWindow = undefined;
  state.robberyWindow = undefined;
  state.lastDiscard = undefined;
  state.forbiddenDiscardKinds = undefined;
  state.result = {
    outcome: "WIN",
    winnerSeat,
    loserSeat,
    source,
    rawFan: evaluation.rawFan,
    paidFan: evaluation.paidFan,
    fanItems: evaluation.fanItems,
    bombs: evaluation.bombs,
    winningHand: evaluation.winningHand ?? [...winner.hand],
    settlementStartIndex: 0,
  };
  emitBombs(state, winnerSeat, evaluation.bombs);
  addSettlements(state, evaluation.settlements);
  emit(state, {
    type: "WIN_DECLARED",
    seat: winnerSeat,
    tile: winningTile,
    data: {
      source,
      loserSeat,
      rawFan: evaluation.rawFan,
      paidFan: evaluation.paidFan,
      fanItems: evaluation.fanItems,
      bombs: evaluation.bombs,
      dangerousDiscard: evaluation.dangerousDiscard,
    },
  });
  updateMatchScores(state);
  const transition = computeDealerTransition(state);
  if (transition.matchComplete) state.matchComplete = true;
  emit(state, {
    type: "ROUND_COMPLETED",
    seat: winnerSeat,
    data: { outcome: "WIN", source, rawFan: evaluation.rawFan, paidFan: evaluation.paidFan, matchComplete: state.matchComplete },
  });
  if (state.matchComplete) emit(state, { type: "MATCH_COMPLETED" });
}

function autoRaiseExposedFei(state: GameState, seat: Seat, drawnTile: TileKind): boolean {
  if (!state.ruleset.fei.autoRaiseExposedFei) return false;
  if (!isNatural(drawnTile)) return false;
  const player = state.players[seat];
  for (const meld of player.melds) {
    if (meld.concealed || meld.feiSlots <= 0) continue;
    if (meld.type !== "PONG" && meld.type !== "CHOW") continue;
    if (meld.representKind !== drawnTile) continue;
    const feiIdx = meld.tiles.indexOf(FEI);
    if (feiIdx === -1) continue;
    meld.tiles[feiIdx] = drawnTile;
    meld.feiSlots -= 1;
    if (meld.feiSlots === 0) delete meld.representKind;
    if (meld.type === "CHOW") {
      meld.tiles = [...meld.tiles].sort((a, b) => Number(a[0]) - Number(b[0]));
    }
    player.hand.push(FEI);
    sortHand(player);
    emit(state, {
      type: "FEI_RAISED",
      seat,
      tile: drawnTile,
      data: { meldId: meld.id, meldType: meld.type },
    });
    return true;
  }
  return false;
}

/** Add a bonus tile to a player's exposed bonuses and check the immediate flower bombs. */
function exposeBonusTile(
  state: GameState,
  seat: Seat,
  tile: TileKind,
): { ended: boolean; immediate?: { winner: Seat; code: "EIGHT_FLOWERS" | "SEVEN_ROBS_ONE" } } {
  const player = state.players[seat];
  player.bonuses.push(tile);
  let transferredTo: Seat | undefined;
  let immediate: { winner: Seat; code: "EIGHT_FLOWERS" | "SEVEN_ROBS_ONE" } | undefined;

  if (isNumberedBonus(tile)) {
    const summary = numberedBonusSummary(player.bonuses);
    if (summary.flowers === 4 && summary.seasons === 4) {
      immediate = { winner: seat, code: "EIGHT_FLOWERS" };
    } else {
      for (let other = 0 as Seat; other < 3; other = (other + 1) as Seat) {
        if (other === seat) continue;
        const otherSummary = numberedBonusSummary(state.players[other].bonuses);
        if (otherSummary.flowers + otherSummary.seasons === 7 && !state.players[other].bonuses.includes(tile)) {
          // The missing numbered tile transfers to the player holding the other seven.
          const idx = player.bonuses.indexOf(tile);
          if (idx >= 0) player.bonuses.splice(idx, 1);
          state.players[other].bonuses.push(tile);
          transferredTo = other;
          immediate = { winner: other, code: "SEVEN_ROBS_ONE" };
          break;
        }
      }
    }
  }

  emit(state, {
    type: "BONUS_REVEALED",
    seat: transferredTo ?? seat,
    tile,
    data: { originalSeat: seat, transferredTo },
  });

  if (immediate) {
    if (immediate.code === "EIGHT_FLOWERS") {
      finalizeImmediateBomb(state, immediate.winner, "EIGHT_FLOWERS", "Eight Flowers");
    } else {
      finalizeImmediateBomb(state, immediate.winner, "SEVEN_ROBS_ONE", "Seven Robs One");
    }
    return { ended: true, immediate };
  }
  return { ended: false };
}

function drawTailTile(state: GameState): TileKind | null {
  if (!canDrawTail(state)) return null;
  const tile = state.wall[state.wallTail];
  state.wallTail -= 1;
  return tile;
}

type DrawOutcome = "OK" | "ROUND_DRAW" | "IMMEDIATE";

/**
 * Handle a non-bonus or bonus tile drawn into a hand during play, including
 * automatic continuing replacement draws for bonus tiles.
 */
function resolveDrawnTile(
  state: GameState,
  seat: Seat,
  tile: TileKind,
  source: "WALL" | "BONUS" | "KONG" | "OFFER_FEI",
): DrawOutcome {
  const player = state.players[seat];
  if (isBonus(tile)) {
    if (state.ruleset.bonus.replaceBonuses) {
      const exposed = exposeBonusTile(state, seat, tile);
      if (exposed.ended) return "IMMEDIATE";
      if (source === "WALL" || source === "OFFER_FEI") state.drawFlags.bonusReplacement = true;
      if (source === "KONG") {
        state.drawFlags.kongReplacement = true;
        state.drawFlags.bonusAfterKong = true;
      }
      const nextTile = drawTailTile(state);
      if (nextTile === null) {
        finalizeDrawRound(state);
        return "ROUND_DRAW";
      }
      emit(state, {
        type: "BONUS_REPLACED",
        seat,
        tile: nextTile,
        data: { source: source === "WALL" ? "BONUS" : source },
      });
      return resolveDrawnTile(state, seat, nextTile, source === "WALL" ? "BONUS" : source);
    }
    player.bonuses.push(tile);
    return "OK";
  }
  if (!autoRaiseExposedFei(state, seat, tile)) {
    player.hand.push(tile);
    sortHand(player);
  }
  return "OK";
}

/** Draw a normal wall tile for the active player's turn. */
function startTurnDraw(state: GameState, seat: Seat): DrawOutcome {
  state.drawFlags = emptyFlags();
  if (!canDrawNormal(state)) {
    finalizeDrawRound(state);
    return "ROUND_DRAW";
  }
  const remainingBefore = wallRemaining(state);
  const tile = state.wall[state.wallHead];
  state.wallHead += 1;
  if (remainingBefore === state.ruleset.wall.reserveForDraws + 1) {
    state.drawFlags.lastTileDraw = true;
  }
  emit(state, { type: "TILE_DRAWN", seat, tile, data: { source: "WALL" } });
  return resolveDrawnTile(state, seat, tile, "WALL");
}

/** Draw a tail replacement tile (Kong, offered Fei, or bonus chain). */
function startTailDraw(
  state: GameState,
  seat: Seat,
  source: "KONG" | "OFFER_FEI",
): DrawOutcome {
  state.drawFlags.lastTileDraw = false;
  if (source === "OFFER_FEI") {
    state.drawFlags.bonusReplacement = false;
    state.drawFlags.kongReplacement = false;
    state.drawFlags.kongChain = 0;
    state.drawFlags.bonusAfterKong = false;
  }
  if (source === "KONG") {
    state.drawFlags.bonusReplacement = false;
    state.drawFlags.kongReplacement = true;
    state.drawFlags.kongChain += 1;
    state.drawFlags.bonusAfterKong = false;
  }
  const tile = drawTailTile(state);
  if (tile === null) {
    finalizeDrawRound(state);
    return "ROUND_DRAW";
  }
  emit(state, { type: "BONUS_REPLACED", seat, tile, data: { source } });
  return resolveDrawnTile(state, seat, tile, source);
}

function advanceTurnToNext(state: GameState, fromSeat: Seat): void {
  if (state.phase === "ROUND_COMPLETED") return;
  state.claimWindow = undefined;
  state.lastDiscard = undefined;
  state.forbiddenDiscardKinds = undefined;
  state.phase = "AWAITING_DISCARD";
  state.turnSeat = nextSeat(fromSeat);
  startTurnDraw(state, state.turnSeat);
}

function computeClaimWindow(
  state: GameState,
  discarder: Seat,
  tile: TileKind,
  firstDiscardOfHand: boolean,
): ClaimWindow | null {
  const options: Partial<Record<Seat, ClaimOption>> = {};
  const eligibleSeats: Seat[] = [];
  for (const seat of seatsFromDiscarder(discarder)) {
    const evaluation = computeClaimOption(state, seat, discarder, tile, firstDiscardOfHand);
    if (evaluation.option) {
      options[seat] = evaluation.option;
      eligibleSeats.push(seat);
    }
  }
  if (eligibleSeats.length === 0) return null;
  return {
    discarder,
    tile,
    firstDiscardOfHand,
    options,
    eligibleSeats,
    responses: {},
  };
}

function exposedBonusCountForSeat(state: GameState, seat: Seat): number {
  const p = state.players[seat];
  return countTiles(p.bonuses, FEI);
}

function applyDiscard(state: GameState, seat: Seat, tile: TileKind): void {
  const player = state.players[seat];
  const idx = player.hand.indexOf(tile);
  if (idx === -1) fail("INVALID_TILE", "Tile is not in your hand");
  if (state.forbiddenDiscardKinds?.includes(tile)) {
    fail("ILLEGAL_ACTION", "That tile cannot be discarded after the claim");
  }
  player.hand.splice(idx, 1);
  sortHand(player);
  player.discards.push(tile);
  state.discardsMade += 1;
  const firstDiscardOfHand = state.discardsMade === 1;
  state.lastDiscard = { seat, tile, firstDiscardOfHand };
  state.forbiddenDiscardKinds = undefined;
  emit(state, { type: "TILE_DISCARDED", seat, tile, data: { firstDiscardOfHand } });

  const window = computeClaimWindow(state, seat, tile, firstDiscardOfHand);
  if (!window) {
    advanceTurnToNext(state, seat);
    return;
  }
  state.claimWindow = window;
  state.phase = "CLAIM_WINDOW";
  emit(state, {
    type: "CLAIM_WINDOW_OPENED",
    seat,
    tile,
    data: { eligibleSeats: window.eligibleSeats, firstDiscardOfHand },
  });
}

function applyOfferFei(state: GameState, seat: Seat): void {
  const player = state.players[seat];
  const idx = player.hand.indexOf(FEI);
  if (idx === -1) fail("INVALID_TILE", "You do not hold a Fei");
  player.hand.splice(idx, 1);
  player.offeredFei.push(FEI);
  emit(state, { type: "FEI_OFFERED", seat, tile: FEI, data: { bonus: true } });
  const exposed = exposeBonusTile(state, seat, FEI);
  if (exposed.ended) return;
  startTailDraw(state, seat, "OFFER_FEI");
}

function applyClaimResponse(state: GameState, seat: Seat, response: ClaimResponse): void {
  const window = state.claimWindow;
  if (!window) fail("WRONG_PHASE", "There is no claim window");
  if (!window.eligibleSeats.includes(seat)) fail("NOT_ELIGIBLE", "You cannot claim that discard");
  if (window.responses[seat]) fail("ALREADY_RESPONDED", "You already responded");
  const option = window.options[seat];
  if (!option) fail("NOT_ELIGIBLE", "You cannot claim that discard");

  if (response.type === "PASS") {
    // always valid
  } else if (response.type === "WIN") {
    if (!option.canWin) fail("INVALID_CLAIM", "You cannot win on that discard");
  } else if (response.type === "PONG") {
    if (!option.pong.some((p) => p.feiSlots === response.feiSlots)) {
      fail("INVALID_CLAIM", "That Pong is not available");
    }
  } else if (response.type === "KONG") {
    if (!option.kong) fail("INVALID_CLAIM", "That Kong is not available");
  } else if (response.type === "CHOW") {
    const match = option.chow.some(
      (c) =>
        c.sequenceStart === response.sequenceStart &&
        c.feiSlots === response.feiSlots &&
        (response.feiSlots === 0 || c.representKind === response.representKind),
    );
    if (!match) fail("INVALID_CLAIM", "That Chow is not available");
  } else {
    fail("INVALID_CLAIM", "Unknown claim response");
  }

  window.responses[seat] = response;
  if (window.eligibleSeats.every((s) => window.responses[s])) {
    resolveClaimWindow(state);
  }
}

function resolveClaimWindow(state: GameState): void {
  const window = state.claimWindow;
  if (!window) return;
  const order = seatsFromDiscarder(window.discarder);
  const responseOf = (seat: Seat) => window.responses[seat];

  // 1. Win (closest to discarder in turn order wins ties).
  for (const seat of order) {
    if (responseOf(seat)?.type === "WIN") {
      applyDiscardWin(state, seat, window);
      return;
    }
  }

  // 2. Pong / Kong: natural beats Fei, then closest seat.
  const pongKongSeats = order.filter((seat) => {
    const t = responseOf(seat)?.type;
    return t === "PONG" || t === "KONG";
  });
  if (pongKongSeats.length > 0) {
    const feiUsed = (seat: Seat): number => {
      const r = responseOf(seat)!;
      if (r.type === "PONG") return r.feiSlots;
      return 0; // Kong is always natural
      void r;
    };
    const sorted = [...pongKongSeats].sort((a, b) => {
      const diff = feiUsed(a) - feiUsed(b);
      if (diff !== 0) return diff;
      return order.indexOf(a) - order.indexOf(b);
    });
    const winnerSeat = sorted[0];
    const response = responseOf(winnerSeat)!;
    if (response.type === "KONG") {
      applyClaimedKong(state, winnerSeat, window);
    } else if (response.type === "PONG") {
      applyPongClaim(state, winnerSeat, window, response.feiSlots);
    }
    return;
  }

  // 3. Chow.
  for (const seat of order) {
    const response = responseOf(seat);
    if (response?.type === "CHOW") {
      applyChowClaim(state, seat, window, response);
      return;
    }
  }

  // No claim.
  state.claimWindow = undefined;
  emit(state, { type: "CLAIM_RESOLVED", data: { result: "PASS", discarder: window.discarder, tile: window.tile } });
  advanceTurnToNext(state, window.discarder);
}

function removeClaimedDiscard(state: GameState, discarder: Seat, tile: TileKind): void {
  const discards = state.players[discarder].discards;
  const idx = discards.lastIndexOf(tile);
  if (idx >= 0) discards.splice(idx, 1);
}

function applyDiscardWin(state: GameState, seat: Seat, window: ClaimWindow): void {
  const discarder = window.discarder;
  const tile = window.tile;
  const player = state.players[seat];
  removeClaimedDiscard(state, discarder, tile);
  const hand = [...player.hand, tile];
  const evaluation = evaluateWin({
    ruleset: state.ruleset,
    player,
    hand,
    seat,
    dealerSeat: state.dealerSeat,
    roundWind: state.roundWind,
    source: "DISCARD",
    flags: emptyFlags(),
    discardsMadeBeforeWin: state.discardsMade,
    discarderSeat: discarder,
    firstDiscardOfHand: window.firstDiscardOfHand,
    winningTile: tile,
  });
  state.claimWindow = undefined;
  emit(state, {
    type: "CLAIM_RESOLVED",
    seat,
    data: { result: "WIN", discarder, tile },
  });
  player.hand = sortTiles(hand);
  finalizeWin(state, { winnerSeat: seat, loserSeat: discarder, source: "DISCARD", evaluation, winningTile: tile });
}

function applyPongClaim(
  state: GameState,
  seat: Seat,
  window: ClaimWindow,
  feiSlots: number,
): void {
  const option = window.options[seat];
  if (!option) fail("INVALID_CLAIM", "No claim option");
  const pongOption = option.pong.find((p) => p.feiSlots === feiSlots);
  if (!pongOption) fail("INVALID_CLAIM", "Pong option not found");
  const player = state.players[seat];
  const without = removeTiles(player.hand, pongOption.fromHand);
  if (!without) fail("INVALID_CLAIM", "Hand no longer supports the Pong");
  player.hand = without;
  const meld = makePongMeld(window.tile, pongOption, window.discarder, nextMeldId(state));
  player.melds.push(meld);
  removeClaimedDiscard(state, window.discarder, window.tile);
  state.claimWindow = undefined;
  state.lastDiscard = undefined;
  state.turnSeat = seat;
  state.phase = "AWAITING_DISCARD";
  state.drawFlags = emptyFlags();
  state.forbiddenDiscardKinds = state.ruleset.claims.forbidDiscardOfClaimedSet
    ? [window.tile]
    : undefined;
  emit(state, {
    type: "CLAIM_RESOLVED",
    seat,
    data: { result: "PONG", discarder: window.discarder, tile: window.tile, feiSlots },
  });
  emit(state, {
    type: "PONG_DECLARED",
    seat,
    tile: window.tile,
    data: { meldId: meld.id, from: window.discarder, feiSlots },
  });
}

function applyChowClaim(
  state: GameState,
  seat: Seat,
  window: ClaimWindow,
  response: Extract<ClaimResponse, { type: "CHOW" }>,
): void {
  const option = window.options[seat];
  if (!option) fail("INVALID_CLAIM", "No claim option");
  const chowOption = option.chow.find(
    (c) =>
      c.sequenceStart === response.sequenceStart &&
      c.feiSlots === response.feiSlots &&
      (response.feiSlots === 0 || c.representKind === response.representKind),
  );
  if (!chowOption) fail("INVALID_CLAIM", "Chow option not found");
  const player = state.players[seat];
  const without = removeTiles(player.hand, chowOption.fromHand);
  if (!without) fail("INVALID_CLAIM", "Hand no longer supports the Chow");
  player.hand = without;
  const meld = makeChowMeld(chowOption, window.discarder, nextMeldId(state));
  player.melds.push(meld);
  removeClaimedDiscard(state, window.discarder, window.tile);
  state.claimWindow = undefined;
  state.lastDiscard = undefined;
  state.turnSeat = seat;
  state.phase = "AWAITING_DISCARD";
  state.drawFlags = emptyFlags();
  state.forbiddenDiscardKinds = state.ruleset.claims.forbidDiscardOfClaimedSet
    ? [...new Set(chowOption.tiles.map((t) => (t === FEI ? (chowOption.representKind ?? t) : t)))]
    : undefined;
  emit(state, {
    type: "CLAIM_RESOLVED",
    seat,
    data: { result: "CHOW", discarder: window.discarder, tile: window.tile, sequenceStart: chowOption.sequenceStart },
  });
  emit(state, {
    type: "CHOW_DECLARED",
    seat,
    tile: window.tile,
    data: { meldId: meld.id, from: window.discarder, sequenceStart: chowOption.sequenceStart, feiSlots: chowOption.feiSlots },
  });
}

function payKong(state: GameState, seat: Seat, kind: "concealed" | "added" | "claimed", discarder?: Seat): void {
  const ruleset = state.ruleset;
  const stake = ruleset.stake;
  const settlements: Settlement[] = [];
  if (kind === "claimed") {
    if (discarder !== undefined) {
      settlements.push({
        from: discarder,
        to: seat,
        amount: ruleset.kong.claimedDiscarderPays * stake,
        reason: "KONG",
        detail: "claimed Kong",
      });
    }
  } else {
    const each = kind === "concealed" ? ruleset.kong.concealedEachPays : ruleset.kong.addedEachPays;
    for (let other = 0 as Seat; other < 3; other = (other + 1) as Seat) {
      if (other === seat) continue;
      settlements.push({
        from: other,
        to: seat,
        amount: each * stake,
        reason: "KONG",
        detail: `${kind} Kong`,
      });
    }
  }
  addSettlements(state, settlements);
}

function applyClaimedKong(state: GameState, seat: Seat, window: ClaimWindow): void {
  const player = state.players[seat];
  const tile = window.tile;
  const without = removeTiles(player.hand, [tile, tile, tile]);
  if (!without) fail("INVALID_CLAIM", "Hand no longer supports the Kong");
  player.hand = without;
  const meld: Meld = {
    id: nextMeldId(state),
    type: "KONG",
    tiles: [tile, tile, tile, tile],
    feiSlots: 0,
    concealed: false,
    claimed: true,
    from: window.discarder,
  };
  player.melds.push(meld);
  removeClaimedDiscard(state, window.discarder, tile);
  state.claimWindow = undefined;
  state.lastDiscard = undefined;
  state.turnSeat = seat;
  state.phase = "AWAITING_DISCARD";
  state.drawFlags = emptyFlags();
  emit(state, {
    type: "CLAIM_RESOLVED",
    seat,
    data: { result: "KONG", discarder: window.discarder, tile },
  });
  emit(state, {
    type: "KONG_DECLARED",
    seat,
    tile,
    data: { kind: "claimed", meldId: meld.id, from: window.discarder },
  });
  payKong(state, seat, "claimed", window.discarder);
  startTailDraw(state, seat, "KONG");
}

function applyConcealedKong(state: GameState, seat: Seat, tile: TileKind): void {
  const player = state.players[seat];
  if (!isNatural(tile)) fail("INVALID_TILE", "Kong must use natural tiles");
  const without = removeTiles(player.hand, [tile, tile, tile, tile]);
  if (!without) fail("ILLEGAL_ACTION", "You need four natural copies for a concealed Kong");
  player.hand = without;
  const meld: Meld = {
    id: nextMeldId(state),
    type: "KONG",
    tiles: [tile, tile, tile, tile],
    feiSlots: 0,
    concealed: true,
  };
  player.melds.push(meld);
  state.forbiddenDiscardKinds = undefined;
  emit(state, {
    type: "KONG_DECLARED",
    seat,
    tile,
    data: { kind: "concealed", meldId: meld.id },
  });
  payKong(state, seat, "concealed");
  startTailDraw(state, seat, "KONG");
}

function completeAddedKong(state: GameState, seat: Seat, tile: TileKind, meldIndex: number): void {
  const player = state.players[seat];
  const meld = player.melds[meldIndex];
  if (!meld || meld.type !== "PONG" || meld.concealed || meld.feiSlots > 0) {
    fail("ILLEGAL_ACTION", "No natural exposed Pong to add to");
  }
  const without = removeTiles(player.hand, [tile]);
  if (!without) fail("INVALID_TILE", "The fourth tile is not in your hand");
  player.hand = without;
  meld.type = "KONG";
  meld.tiles = [tile, tile, tile, tile];
  meld.added = true;
  state.phase = "AWAITING_DISCARD";
  state.forbiddenDiscardKinds = undefined;
  emit(state, {
    type: "KONG_DECLARED",
    seat,
    tile,
    data: { kind: "added", meldId: meld.id },
  });
  payKong(state, seat, "added");
  startTailDraw(state, seat, "KONG");
}

function requestKong(state: GameState, seat: Seat, tile: TileKind, mode: "concealed" | "added"): void {
  if (mode === "concealed") {
    applyConcealedKong(state, seat, tile);
    return;
  }
  const player = state.players[seat];
  if (!isNatural(tile)) fail("INVALID_TILE", "Kong must use natural tiles");
  const meldIndex = player.melds.findIndex(
    (m) => m.type === "PONG" && !m.concealed && m.feiSlots === 0 && m.tiles[0] === tile,
  );
  if (meldIndex === -1) fail("ILLEGAL_ACTION", "No natural exposed Pong of that tile");
  if (countTiles(player.hand, tile) < 1) fail("INVALID_TILE", "The fourth tile is not in your hand");

  if (state.ruleset.kong.allowRobbingAddedKong) {
    const eligibleSeats: Seat[] = [];
    const canWin: Partial<Record<Seat, boolean>> = {};
    for (const other of seatsFromDiscarder(seat)) {
      const evaluation = computeRobberyWin(state, other, seat, tile);
      if (evaluation && evaluation.validForShape && evaluation.meetsMinimum) {
        eligibleSeats.push(other);
        canWin[other] = true;
      }
    }
    if (eligibleSeats.length > 0) {
      const robbery: RobberyWindow = {
        declarer: seat,
        tile,
        meldIndex,
        eligibleSeats,
        canWin,
        responses: {},
      };
      state.robberyWindow = robbery;
      state.phase = "ROBBERY_WINDOW";
      emit(state, {
        type: "ROBBERY_WINDOW_OPENED",
        seat,
        tile,
        data: { eligibleSeats },
      });
      return;
    }
  }
  completeAddedKong(state, seat, tile, meldIndex);
}

function resolveRobberyWindow(state: GameState): void {
  const robbery = state.robberyWindow;
  if (!robbery) return;
  const order = seatsFromDiscarder(robbery.declarer);
  for (const seat of order) {
    if (robbery.responses[seat]?.type === "WIN") {
      applyRobberyWin(state, seat, robbery);
      return;
    }
  }
  state.robberyWindow = undefined;
  state.phase = "AWAITING_DISCARD";
  emit(state, {
    type: "CLAIM_RESOLVED",
    data: { result: "PASS", robbery: true, declarer: robbery.declarer, tile: robbery.tile },
  });
  completeAddedKong(state, robbery.declarer, robbery.tile, robbery.meldIndex);
}

function applyRobberyWin(state: GameState, seat: Seat, robbery: RobberyWindow): void {
  const declarer = robbery.declarer;
  const tile = robbery.tile;
  const player = state.players[seat];
  const declarerPlayer = state.players[declarer];
  const idx = declarerPlayer.hand.indexOf(tile);
  if (idx >= 0) declarerPlayer.hand.splice(idx, 1);
  sortHand(declarerPlayer);
  const hand = [...player.hand, tile];
  const evaluation = evaluateWin({
    ruleset: state.ruleset,
    player,
    hand,
    seat,
    dealerSeat: state.dealerSeat,
    roundWind: state.roundWind,
    source: "DISCARD",
    flags: { ...emptyFlags(), robAddedKong: true },
    discardsMadeBeforeWin: state.discardsMade,
    discarderSeat: declarer,
    firstDiscardOfHand: false,
    winningTile: tile,
  });
  state.robberyWindow = undefined;
  emit(state, {
    type: "CLAIM_RESOLVED",
    seat,
    data: { result: "WIN", robbery: true, declarer, tile },
  });
  player.hand = sortTiles(hand);
  finalizeWin(state, { winnerSeat: seat, loserSeat: declarer, source: "DISCARD", evaluation, winningTile: tile });
}

function applySelfWin(state: GameState, seat: Seat): void {
  const player = state.players[seat];
  const actions = getSelfActions(state);
  const evaluation = evaluateWin({
    ruleset: state.ruleset,
    player,
    hand: player.hand,
    seat,
    dealerSeat: state.dealerSeat,
    roundWind: state.roundWind,
    source: "SELF_DRAW",
    flags: state.drawFlags,
    discardsMadeBeforeWin: state.discardsMade,
  });
  if (!evaluation.validForShape) fail("ILLEGAL_ACTION", "Your hand is not a complete winning shape");
  if (!evaluation.meetsMinimum) {
    fail("WIN_TOO_SMALL", `Your hand scores ${evaluation.rawFan} fan; ${state.ruleset.minimumFan} are required`);
  }
  void actions;
  finalizeWin(state, { winnerSeat: seat, source: "SELF_DRAW", evaluation });
}

function applyRobberyResponse(
  state: GameState,
  seat: Seat,
  response: { type: "WIN" | "PASS" },
): void {
  const robbery = state.robberyWindow;
  if (!robbery) fail("WRONG_PHASE", "There is no robbery window");
  if (!robbery.eligibleSeats.includes(seat)) fail("NOT_ELIGIBLE", "You cannot rob that Kong");
  if (robbery.responses[seat]) fail("ALREADY_RESPONDED", "You already responded");
  if (response.type === "WIN" && !robbery.canWin[seat]) fail("INVALID_CLAIM", "You cannot win on that Kong");
  robbery.responses[seat] = response;
  if (robbery.eligibleSeats.every((s) => robbery.responses[s])) {
    resolveRobberyWindow(state);
  }
}

function applyForcePass(state: GameState, seat: Seat): void {
  if (state.phase === "CLAIM_WINDOW" && state.claimWindow) {
    const window = state.claimWindow;
    if (!window.eligibleSeats.includes(seat)) fail("NOT_ELIGIBLE", "Seat has no pending claim");
    if (window.responses[seat]) return;
    window.responses[seat] = { type: "PASS" };
    if (window.eligibleSeats.every((s) => window.responses[s])) resolveClaimWindow(state);
    return;
  }
  if (state.phase === "ROBBERY_WINDOW" && state.robberyWindow) {
    const robbery = state.robberyWindow;
    if (!robbery.eligibleSeats.includes(seat)) fail("NOT_ELIGIBLE", "Seat has no pending robbery claim");
    if (robbery.responses[seat]) return;
    robbery.responses[seat] = { type: "PASS" };
    if (robbery.eligibleSeats.every((s) => robbery.responses[s])) resolveRobberyWindow(state);
    return;
  }
  fail("WRONG_PHASE", "No pending claim window");
}

function dispatch(state: GameState, action: GameAction): void {
  if (state.phase === "ROUND_COMPLETED") fail("WRONG_PHASE", "The round is complete");

  switch (action.type) {
    case "DISCARD": {
      if (state.phase !== "AWAITING_DISCARD") fail("WRONG_PHASE", "The game is not awaiting a discard");
      if (action.seat !== state.turnSeat) fail("NOT_YOUR_TURN", "It is not your turn");
      if (!isNatural(action.tile) && action.tile !== FEI) fail("INVALID_TILE", "Invalid tile");
      if (isBonus(action.tile)) fail("INVALID_TILE", "Bonus tiles cannot be discarded");
      if (action.tile === FEI) {
        if (!state.ruleset.fei.discardOffersFei) fail("ILLEGAL_ACTION", "Fei cannot be discarded");
        const withinHand = state.players[action.seat].hand.includes(FEI);
        if (!withinHand) fail("INVALID_TILE", "Tile is not in your hand");
        applyOfferFei(state, action.seat);
        return;
      }
      applyDiscard(state, action.seat, action.tile);
      return;
    }
    case "OFFER_FEI": {
      if (state.phase !== "AWAITING_DISCARD") fail("WRONG_PHASE", "The game is not awaiting a discard");
      if (action.seat !== state.turnSeat) fail("NOT_YOUR_TURN", "It is not your turn");
      applyOfferFei(state, action.seat);
      return;
    }
    case "KONG": {
      if (state.phase !== "AWAITING_DISCARD") fail("WRONG_PHASE", "The game is not awaiting a discard");
      if (action.seat !== state.turnSeat) fail("NOT_YOUR_TURN", "It is not your turn");
      requestKong(state, action.seat, action.tile, action.mode);
      return;
    }
    case "WIN": {
      if (state.phase !== "AWAITING_DISCARD") fail("WRONG_PHASE", "The game is not awaiting a discard");
      if (action.seat !== state.turnSeat) fail("NOT_YOUR_TURN", "It is not your turn");
      applySelfWin(state, action.seat);
      return;
    }
    case "CLAIM_RESPONSE": {
      if (state.phase !== "CLAIM_WINDOW") fail("WRONG_PHASE", "There is no claim window");
      applyClaimResponse(state, action.seat, action.response);
      return;
    }
    case "ROBBERY_RESPONSE": {
      if (state.phase !== "ROBBERY_WINDOW") fail("WRONG_PHASE", "There is no robbery window");
      applyRobberyResponse(state, action.seat, action.response);
      return;
    }
    case "FORCE_PASS": {
      applyForcePass(state, action.seat);
      return;
    }
    default:
      fail("UNKNOWN_ACTION", "Unknown action type");
  }
}

export function applyAction(original: GameState, action: GameAction): ActionResult {
  const draft = cloneState(original);
  const startEvents = draft.events.length;
  try {
    dispatch(draft, action);
    return {
      ok: true,
      state: draft,
      events: draft.events.slice(startEvents),
    } satisfies ActionSuccess;
  } catch (error) {
    if (error instanceof EngineError) {
      return {
        ok: false,
        error: error.message,
        code: error.code,
        state: original,
      } satisfies ActionFailure;
    }
    throw error;
  }
}

export interface CreateGameOptions {
  ruleset?: Ruleset;
  seed?: string;
  dealerSeat?: Seat;
  roundWind?: RoundWind;
  roundStartDealer?: Seat;
  handNumber?: number;
  matchScores?: [number, number, number];
}

export function createGame(options: CreateGameOptions = {}): GameState {
  const ruleset = options.ruleset ?? MY_3P_KL_V1;
  const seed = options.seed ?? "majung";
  const dealerSeat = options.dealerSeat ?? 0;
  const roundWind = options.roundWind ?? ruleset.dealer.rounds[0] ?? "E";
  const roundStartDealer = options.roundStartDealer ?? dealerSeat;
  const handNumber = options.handNumber ?? 1;
  const matchScores: [number, number, number] = options.matchScores
    ? [...options.matchScores] as [number, number, number]
    : [0, 0, 0];

  const rng = createRng(seed);
  const wall = shuffle(buildTileInventory(ruleset), rng);
  const state: GameState = {
    engineVersion: ENGINE_VERSION,
    ruleset,
    rulesetHash: hashRuleset(ruleset),
    seed,
    handNumber,
    roundWind,
    dealerSeat,
    roundStartDealer,
    matchScores,
    matchComplete: false,
    wall,
    wallHead: 0,
    wallTail: wall.length - 1,
    players: [makePlayer(0), makePlayer(1), makePlayer(2)],
    turnSeat: dealerSeat,
    phase: "AWAITING_DISCARD",
    drawFlags: emptyFlags(),
    discardsMade: 0,
    settlements: [],
    events: [],
  };

  emit(state, {
    type: "GAME_CREATED",
    data: {
      seed,
      rulesetId: ruleset.id,
      rulesetVersion: ruleset.version,
      rulesetHash: state.rulesetHash,
      dealerSeat,
      roundWind,
      handNumber,
    },
  });

  // Deal: 4 tiles each to seats in order starting with the dealer, three rounds,
  // then dealer takes 2 and the other two seats take 1 each (40 tiles total).
  const drawRaw = (): TileKind => {
    const tile = state.wall[state.wallHead];
    state.wallHead += 1;
    return tile;
  };
  for (let round = 0; round < 3; round++) {
    for (let offset = 0; offset < 3; offset++) {
      const seat = ((dealerSeat + offset) % 3) as Seat;
      for (let i = 0; i < 4; i++) state.players[seat].hand.push(drawRaw());
    }
  }
  const dealer = state.players[dealerSeat];
  dealer.hand.push(drawRaw(), drawRaw());
  for (let offset = 1; offset < 3; offset++) {
    const seat = ((dealerSeat + offset) % 3) as Seat;
    state.players[seat].hand.push(drawRaw());
  }
  for (const p of state.players) sortHand(p);

  state.turnSeat = dealerSeat;
  emit(state, {
    type: "GAME_STARTED",
    seat: dealerSeat,
    data: { handNumber, dealerSeat, roundWind },
  });

  // Opening Four Fei is checked before bonus replacement.
  if (ruleset.scoring.immediateOpeningFourFei) {
    let winner: Seat | undefined;
    for (const p of state.players) {
      if (countTiles(p.hand, FEI) === 4) {
        winner = p.seat;
        break;
      }
    }
    if (winner !== undefined) {
      finalizeImmediateBomb(state, winner, "OPENING_FOUR_FEI", "Opening Four Fei");
      return state;
    }
  }

  // Initial bonus replacement, starting with the dealer.
  for (let offset = 0; offset < 3; offset++) {
    const seat = ((dealerSeat + offset) % 3) as Seat;
    const player = state.players[seat];
    if (!ruleset.bonus.replaceBonuses) break;
    while (player.hand.some((t) => isBonus(t))) {
      sortHand(player);
      const bonusIdx = player.hand.findIndex((t) => isBonus(t));
      const bonusTile = player.hand[bonusIdx];
      player.hand.splice(bonusIdx, 1);
      const exposed = exposeBonusTile(state, seat, bonusTile);
      if (exposed.ended) return state;
      const replacement = drawTailTile(state);
      if (replacement === null) {
        finalizeDrawRound(state);
        return state;
      }
      emit(state, {
        type: "BONUS_REPLACED",
        seat,
        tile: replacement,
        data: { source: "BONUS", initial: true },
      });
      player.hand.push(replacement);
      sortHand(player);
    }
  }

  state.phase = "AWAITING_DISCARD";
  state.turnSeat = dealerSeat;
  state.drawFlags = emptyFlags();
  return state;
}

/** Start the next hand of the match from a completed round. */
export function createNextHand(previous: GameState, options: { seed?: string; ruleset?: Ruleset } = {}): GameState {
  if (previous.phase !== "ROUND_COMPLETED" || !previous.result) {
    throw new Error("Cannot start the next hand before the current round is complete");
  }
  if (previous.matchComplete) {
    throw new Error("The match is complete");
  }
  const transition = computeDealerTransition(previous);
  if (transition.matchComplete) {
    throw new Error("The match is complete");
  }
  const ruleset = options.ruleset ?? previous.ruleset;
  const seed = options.seed ?? `${previous.seed}:hand:${previous.handNumber + 1}`;
  const next = createGame({
    ruleset,
    seed,
    dealerSeat: transition.nextDealerSeat,
    roundWind: transition.nextRoundWind,
    roundStartDealer: transition.nextRoundStartDealer,
    handNumber: previous.handNumber + 1,
    matchScores: previous.matchScores,
  });
  emit(next, {
    type: "DEALER_ROTATED",
    seat: transition.nextDealerSeat,
    data: {
      previousDealer: previous.dealerSeat,
      dealerChanged: transition.dealerChanged,
      roundAdvanced: transition.roundAdvanced,
      roundWind: transition.nextRoundWind,
    },
  });
  return next;
}

export function replayGame(config: CreateGameOptions, actions: GameAction[]): GameState {
  let state = createGame(config);
  for (const action of actions) {
    const result = applyAction(state, action);
    if (!result.ok) {
      throw new Error(`Replay failed on ${action.type} for seat ${action.seat}: ${result.error} (${result.code})`);
    }
    state = result.state;
  }
  return state;
}

/** Stable hash of the full authoritative state, used by deterministic tests and replays. */
export function stateHash(state: GameState): string {
  const visibleEvents = state.events.length;
  const payload = {
    seed: state.seed,
    handNumber: state.handNumber,
    roundWind: state.roundWind,
    dealerSeat: state.dealerSeat,
    roundStartDealer: state.roundStartDealer,
    matchScores: state.matchScores,
    matchComplete: state.matchComplete,
    wallHead: state.wallHead,
    wallTail: state.wallTail,
    players: state.players.map((p) => ({
      hand: p.hand,
      melds: p.melds,
      bonuses: p.bonuses,
      offeredFei: p.offeredFei,
      discards: p.discards,
    })),
    turnSeat: state.turnSeat,
    phase: state.phase,
    discardsMade: state.discardsMade,
    drawFlags: state.drawFlags,
    settlements: state.settlements,
    result: state.result,
    events: state.events.slice(0, visibleEvents),
  };
  const text = JSON.stringify(payload);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * Produce a view for one seat. Concealed tiles of other players and the wall are
 * never included. Collection/other players' bonus tiles are public.
 */
export function toClientState(
  state: GameState,
  viewerSeat: Seat,
  options: { turnDeadlineMs?: number; recentEventCount?: number } = {},
): ClientGameState {
  const players: Array<PlayerView | PublicPlayerView> = state.players.map((p) => {
    const base = {
      seat: p.seat,
      handCount: p.hand.length,
      melds: p.melds,
      bonuses: p.bonuses,
      offeredFei: p.offeredFei,
      discards: p.discards,
      connected: p.connected,
      seatWind: seatWindFor(p.seat, state.dealerSeat),
      seatNumber: seatNumberFor(p.seat, state.dealerSeat),
      isDealer: p.seat === state.dealerSeat,
    };
    if (p.seat !== viewerSeat) return base;
    const own: PlayerView = {
      ...base,
      hand: p.hand,
      flowerFan: 0,
    };
    return own;
  });

  let selfActions: ClientGameState["selfActions"];
  let claimOption: ClaimOption | undefined;
  let robberyCanWin: boolean | undefined;
  if (state.phase === "AWAITING_DISCARD" && state.turnSeat === viewerSeat) {
    selfActions = getSelfActions(state);
  }
  if (state.phase === "CLAIM_WINDOW" && state.claimWindow) {
    const option = state.claimWindow.options[viewerSeat];
    if (option && !state.claimWindow.responses[viewerSeat]) claimOption = option;
  }
  if (
    state.phase === "ROBBERY_WINDOW" &&
    state.robberyWindow &&
    state.robberyWindow.eligibleSeats.includes(viewerSeat) &&
    !state.robberyWindow.responses[viewerSeat]
  ) {
    robberyCanWin = state.robberyWindow.canWin[viewerSeat] ?? false;
  }

  const eventsToShow = options.recentEventCount ?? 40;
  const recentEvents = state.events.slice(-eventsToShow).map((event) => sanitizeEventForSeat(event, viewerSeat));

  return {
    rulesetId: state.ruleset.id,
    rulesetVersion: state.ruleset.version,
    rulesetHash: state.rulesetHash,
    handNumber: state.handNumber,
    roundWind: state.roundWind,
    dealerSeat: state.dealerSeat,
    matchScores: state.matchScores,
    matchComplete: state.matchComplete,
    wallRemaining: wallRemaining(state),
    turnSeat: state.turnSeat,
    phase: state.phase,
    lastDiscard: state.lastDiscard,
    claimWindow: state.claimWindow
      ? {
          discarder: state.claimWindow.discarder,
          tile: state.claimWindow.tile,
          eligibleSeats: state.claimWindow.eligibleSeats,
          respondedSeats: Object.keys(state.claimWindow.responses).map((s) => Number(s) as Seat),
        }
      : undefined,
    robberyWindow: state.robberyWindow
      ? {
          declarer: state.robberyWindow.declarer,
          tile: state.robberyWindow.tile,
          eligibleSeats: state.robberyWindow.eligibleSeats,
        }
      : undefined,
    players,
    viewerSeat,
    selfActions,
    claimOption,
    robberyCanWin,
    settlements: state.settlements,
    result: state.result,
    recentEvents,
    turnDeadlineMs: options.turnDeadlineMs,
  };
}

/** Hide private draw/bonus replacement tiles in the event feed for other seats. */
export function sanitizeEventForSeat(event: GameEvent, viewerSeat: Seat): GameEvent {
  if (event.type === "TILE_DRAWN" || event.type === "BONUS_REPLACED") {
    if (event.seat !== viewerSeat) {
      const copy: GameEvent = { ...event, data: { ...(event.data ?? {}), hidden: true } };
      delete copy.tile;
      return copy;
    }
  }
  if (event.type === "GAME_CREATED" && event.data) {
    const data = { ...event.data };
    delete data.seed;
    return { ...event, data };
  }
  return event;
}

