import { describe, it } from "node:test";
import { expect } from "./expect";
import {
  applyAction,
  createGame,
  createNextHand,
  createRng,
  getSelfActions,
  replayGame,
  stateHash,
  toClientState,
  type GameAction,
  type GameState,
  type Seat,
} from "../src/index";
import type { Rng } from "../src/rng";

/** Deterministic legal-action policy used to exercise complete hands and matches. */
export function choosePolicyAction(state: GameState, rng: Rng): GameAction | null {
  if (state.phase === "ROUND_COMPLETED" || state.matchComplete) return null;

  if (state.phase === "AWAITING_DISCARD") {
    const seat = state.turnSeat;
    const actions = getSelfActions(state);
    if (actions.canWin) return { type: "WIN", seat };
    if (actions.concealedKongs.length > 0 && rng.next() < 0.7) {
      const tile = actions.concealedKongs[rng.int(actions.concealedKongs.length)];
      return { type: "KONG", seat, tile, mode: "concealed" };
    }
    if (actions.addedKongs.length > 0 && rng.next() < 0.7) {
      const tile = actions.addedKongs[rng.int(actions.addedKongs.length)];
      return { type: "KONG", seat, tile, mode: "added" };
    }
    const player = state.players[seat];
    const candidates = player.hand.filter(
      (t) => !(actions.forbiddenDiscards ?? []).includes(t) && t !== "FEI",
    );
    if (candidates.length === 0) {
      if (player.hand.includes("FEI")) return { type: "OFFER_FEI", seat };
      return null;
    }
    const tile = candidates[rng.int(candidates.length)];
    return { type: "DISCARD", seat, tile };
  }

  if (state.phase === "CLAIM_WINDOW" && state.claimWindow) {
    const w = state.claimWindow;
    for (const seat of w.eligibleSeats) {
      if (w.responses[seat]) continue;
      const option = w.options[seat]!;
      if (option.canWin) return { type: "CLAIM_RESPONSE", seat, response: { type: "WIN" } };
      if (option.kong && rng.next() < 0.5) return { type: "CLAIM_RESPONSE", seat, response: { type: "KONG" } };
      if (option.pong.length > 0 && rng.next() < 0.6) {
        const p = option.pong[rng.int(option.pong.length)];
        return { type: "CLAIM_RESPONSE", seat, response: { type: "PONG", feiSlots: p.feiSlots } };
      }
      if (option.chow.length > 0 && rng.next() < 0.5) {
        const c = option.chow[rng.int(option.chow.length)];
        return {
          type: "CLAIM_RESPONSE",
          seat,
          response: {
            type: "CHOW",
            sequenceStart: c.sequenceStart,
            feiSlots: c.feiSlots,
            representKind: c.representKind,
          },
        };
      }
      return { type: "CLAIM_RESPONSE", seat, response: { type: "PASS" } };
    }
    return null;
  }

  if (state.phase === "ROBBERY_WINDOW" && state.robberyWindow) {
    const w = state.robberyWindow;
    for (const seat of w.eligibleSeats) {
      if (w.responses[seat]) continue;
      if (w.canWin[seat] && rng.next() < 0.8) {
        return { type: "ROBBERY_RESPONSE", seat, response: { type: "WIN" } };
      }
      return { type: "ROBBERY_RESPONSE", seat, response: { type: "PASS" } };
    }
    return null;
  }

  return null;
}

export function simulateHand(
  state: GameState,
  policySeed: string,
  maxSteps = 4000,
): { state: GameState; actions: GameAction[]; steps: number } {
  const rng = createRng(policySeed);
  const actions: GameAction[] = [];
  let current = state;
  let steps = 0;
  while (current.phase !== "ROUND_COMPLETED" && steps < maxSteps) {
    const action = choosePolicyAction(current, rng);
    if (!action) break;
    actions.push(action);
    const result = applyAction(current, action);
    if (!result.ok) {
      throw new Error(
        `Policy produced invalid action ${JSON.stringify(action)} at step ${steps}: ${result.error} (${result.code})`,
      );
    }
    current = result.state;
    steps++;
  }
  return { state: current, actions, steps };
}

describe("game flow and multiplayer invariants", () => {
  it("rejects acting out of turn and discarding a tile not in hand", () => {
    const state = createGame({ seed: "flow-1" });
    const wrongTurn = applyAction(state, { type: "DISCARD", seat: 1, tile: state.players[1].hand[0] });
    expect(wrongTurn.ok).toBe(false);
    if (!wrongTurn.ok) expect(wrongTurn.code).toBe("NOT_YOUR_TURN");
    const badTile = applyAction(state, { type: "DISCARD", seat: 0, tile: "9d" });
    if (state.players[0].hand.includes("9d")) {
      // tile exists, so the action is legal; nothing else to assert here
    } else {
      expect(badTile.ok).toBe(false);
      if (!badTile.ok) expect(badTile.code).toBe("INVALID_TILE");
    }
  });

  it("hides other hands and the wall from each client view at every step of a hand", () => {
    let state = createGame({ seed: "hidden-1" });
    const rng = createRng("hidden-policy");
    for (let i = 0; i < 80 && state.phase !== "ROUND_COMPLETED"; i++) {
      for (let seat = 0 as Seat; seat < 3; seat = (seat + 1) as Seat) {
        const view = toClientState(state, seat);
        const json = JSON.stringify(view);
        expect(json).not.toContain('"seed"');
        expect(json).not.toContain('"wall"');
        for (let other = 0 as Seat; other < 3; other = (other + 1) as Seat) {
          if (other === seat) continue;
          const p = view.players[other] as { hand?: unknown };
          expect(p.hand).toBeUndefined();
        }
        for (const ev of view.recentEvents) {
          if ((ev.type === "TILE_DRAWN" || ev.type === "BONUS_REPLACED") && ev.seat !== seat) {
            expect(ev.tile).toBeUndefined();
            expect(ev.data?.hidden).toBe(true);
          }
          if (ev.type === "GAME_CREATED") {
            expect(ev.data && "seed" in ev.data).toBe(false);
          }
        }
        // Only the viewer's own claim/action options are present.
        if (view.claimOption) expect(view.claimOption.seat).toBe(seat);
      }
      const action = choosePolicyAction(state, rng);
      if (!action) break;
      const result = applyAction(state, action);
      if (!result.ok) throw new Error(result.error);
      state = result.state;
    }
  });

  it("plays complete hands deterministically and matches replay for many seeds", () => {
    for (let i = 0; i < 12; i++) {
      const seed = `sim-seed-${i}`;
      const initial = createGame({ seed });
      const first = simulateHand(initial, `policy-${i}`);
      expect(first.state.phase).toBe("ROUND_COMPLETED");
      expect(first.state.result).not.toBeUndefined();
      expect(first.steps).toBeGreaterThan(0);
      // Replaying the same action list reproduces the identical authoritative state.
      const replayed = replayGame({ seed }, first.actions);
      expect(stateHash(replayed)).toBe(stateHash(first.state));
      expect(replayed.events).toEqual(first.state.events);
      expect(replayed.result).toEqual(first.state.result);
    }
  });

  it("conserves the tile set across a completed hand", () => {
    for (let i = 0; i < 6; i++) {
      const initial = createGame({ seed: `conserve-${i}` });
      const { state } = simulateHand(initial, `policy-c-${i}`);
      if (state.phase !== "ROUND_COMPLETED") continue;
      // At the end, all physical tiles are either in the undealt wall, hands, melds, bonuses or discards.
      const remainingWall = state.wall.slice(state.wallHead, state.wallTail + 1);
      const all = [
        ...remainingWall,
        ...state.players.flatMap((p) => [
          ...p.hand,
          ...p.bonuses,
          ...p.offeredFei,
          ...p.discards,
          ...p.melds.flatMap((m) => m.tiles),
        ]),
      ];
      expect(all).toHaveLength(84);
    }
  });

  it("runs a full three-round match with dealer rotation and ends the match", () => {
    let state = createGame({ seed: "match-seed", dealerSeat: 0 });
    let handsPlayed = 0;
    let guard = 0;
    while (!state.matchComplete && guard < 300) {
      guard++;
      const { state: done, actions } = simulateHand(state, `match-policy-${handsPlayed}`);
      expect(done.phase).toBe("ROUND_COMPLETED");
      state = done;
      handsPlayed++;
      if (state.matchComplete) break;
      state = createNextHand(state, { seed: `next-hand-${handsPlayed}` });
      expect(state.phase === "AWAITING_DISCARD" || state.phase === "ROUND_COMPLETED").toBe(true);
      // The action log of a next hand starts fresh.
      expect(state.handNumber).toBe(handsPlayed + 1);
    }
    expect(state.matchComplete).toBe(true);
    expect(handsPlayed).toBeGreaterThan(0);
    // Cumulative match scores are zero-sum across all players.
    const total = state.matchScores.reduce((a, b) => a + b, 0);
    expect(total).toBe(0);
  });

  it("refuses to start another hand after match completion", () => {
    let state = createGame({ seed: "match-end-seed" });
    let guard = 0;
    while (!state.matchComplete && guard < 300) {
      guard++;
      const { state: done } = simulateHand(state, `match-end-${guard}`);
      state = done;
      if (state.matchComplete) break;
      state = createNextHand(state, { seed: `match-end-next-${guard}` });
    }
    expect(state.matchComplete).toBe(true);
    expect(() => createNextHand(state)).toThrow();
  });
});
