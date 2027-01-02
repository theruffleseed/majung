import { describe, it } from "node:test";
import { expect } from "./expect";
import {
  applyAction,
  createGame,
  createNextHand,
  getSelfActions,
  stateHash,
  type GameAction,
  type GameState,
} from "../src/index";

function soakAction(state: GameState): GameAction | null {
  if (state.phase === "ROUND_COMPLETED" || state.matchComplete) return null;
  if (state.phase === "AWAITING_DISCARD") {
    const seat = state.turnSeat;
    const actions = getSelfActions(state);
    if (actions.canWin) return { type: "WIN", seat };
    if (actions.concealedKongs.length > 0) {
      return { type: "KONG", seat, tile: actions.concealedKongs[0]!, mode: "concealed" };
    }
    if (actions.addedKongs.length > 0) {
      return { type: "KONG", seat, tile: actions.addedKongs[0]!, mode: "added" };
    }
    const forbidden = actions.forbiddenDiscards ?? [];
    const hand = state.players[seat].hand;
    const natural = hand.find((tile) => tile !== "FEI" && !forbidden.includes(tile));
    if (natural) return { type: "DISCARD", seat, tile: natural };
    const any = hand.find((tile) => !forbidden.includes(tile));
    if (any) return { type: "DISCARD", seat, tile: any };
    if (hand.includes("FEI")) return { type: "OFFER_FEI", seat };
    return null;
  }
  if (state.phase === "CLAIM_WINDOW" && state.claimWindow) {
    const window = state.claimWindow;
    for (const seat of window.eligibleSeats) {
      if (window.responses[seat]) continue;
      const option = window.options[seat]!;
      if (option.canWin) return { type: "CLAIM_RESPONSE", seat, response: { type: "WIN" } };
      if (option.kong) return { type: "CLAIM_RESPONSE", seat, response: { type: "KONG" } };
      if (option.pong.length > 0) {
        return { type: "CLAIM_RESPONSE", seat, response: { type: "PONG", feiSlots: option.pong[0]!.feiSlots } };
      }
      if (option.chow.length > 0) {
        const chow = option.chow[0]!;
        return {
          type: "CLAIM_RESPONSE",
          seat,
          response: {
            type: "CHOW",
            sequenceStart: chow.sequenceStart,
            feiSlots: chow.feiSlots,
            representKind: chow.representKind,
          },
        };
      }
      return { type: "CLAIM_RESPONSE", seat, response: { type: "PASS" } };
    }
    return null;
  }
  if (state.phase === "ROBBERY_WINDOW" && state.robberyWindow) {
    const window = state.robberyWindow;
    for (const seat of window.eligibleSeats) {
      if (window.responses[seat]) continue;
      return {
        type: "ROBBERY_RESPONSE",
        seat,
        response: { type: window.canWin[seat] ? "WIN" : "PASS" },
      };
    }
  }
  return null;
}

function tileCount(state: GameState): number {
  const remainingWall = state.wall.slice(state.wallHead, state.wallTail + 1);
  return (
    remainingWall.length +
    state.players.reduce(
      (sum, player) =>
        sum +
        player.hand.length +
        player.bonuses.length +
        player.offeredFei.length +
        player.discards.length +
        player.melds.reduce((meldSum, meld) => meldSum + meld.tiles.length, 0),
      0,
    )
  );
}

describe("engine soak", () => {
  it("runs repeated full matches without stuck states, score drift or tile loss", () => {
    let totalHands = 0;
    let totalActions = 0;
    let totalEvents = 0;
    for (let match = 0; match < 4; match++) {
      let state = createGame({ seed: `soak-match-${match}`, dealerSeat: (match % 3) as 0 | 1 | 2 });
      let hands = 0;
      let guard = 0;
      while (!state.matchComplete && guard < 400) {
        guard++;
        let steps = 0;
        while (state.phase !== "ROUND_COMPLETED" && steps < 5000) {
          const action = soakAction(state);
          if (!action) break;
          const result = applyAction(state, action);
          if (!result.ok) throw new Error(`invalid soak action: ${result.error}`);
          state = result.state;
          steps++;
          totalActions++;
        }
        expect(state.phase).toBe("ROUND_COMPLETED");
        expect(state.result).not.toBeUndefined();
        expect(state.matchScores.reduce((a, b) => a + b, 0)).toBe(0);
        expect(tileCount(state)).toBe(84);
        expect(Number.isFinite(stateHash(state).length)).toBe(true);
        totalHands++;
        totalEvents += state.events.length;
        hands++;
        if (state.matchComplete) break;
        state = createNextHand(state, { seed: `soak-next-${match}-${hands}` });
        expect(state.handNumber).toBe(hands + 1);
        totalEvents += state.events.length;
      }
      expect(state.matchComplete).toBe(true);
      expect(hands).toBeGreaterThan(0);
      expect(state.matchScores.reduce((a, b) => a + b, 0)).toBe(0);
    }
    expect(totalHands).toBeGreaterThanOrEqual(4);
    expect(totalActions).toBeGreaterThan(100);
    expect(totalEvents).toBeGreaterThan(0);
  });
});
