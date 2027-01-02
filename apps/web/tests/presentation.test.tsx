import assert from "node:assert/strict";
import React from "react";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
import { createGame, toClientState } from "@maju-ng/mahjong-engine";
import { DEFAULT_AVATAR } from "@maju-ng/avatar-system";
import { REACTIONS, type GameSnapshot, type LobbyView, type ReactionMessage, type Seat } from "@maju-ng/shared-types";
import {
  activeReactionsBySeat,
  avatarClipForSeat,
  REACTION_DISPLAY_MS,
  reactionClip,
  resultStageDelayMs,
  settlementNetBySeat,
  turnTimerFraction,
} from "../src/lib/presentation.ts";
import { hapticPattern, playHaptic } from "../src/lib/haptics.ts";
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from "../src/lib/storage.ts";
import { useGameStore } from "../src/lib/store.ts";
import { ResultBanner } from "../src/components/ResultBanner.tsx";
import { ResultPanel } from "../src/components/ResultPanel.tsx";
import { ResultSummary } from "../src/components/ResultSummary.tsx";
import { TableHud } from "../src/components/TableHud.tsx";
import { Table2D } from "../src/components/Table2D.tsx";
import { TableBoundary } from "../src/components/TableBoundary.tsx";

(globalThis as Record<string, unknown>).React = React;

const memory = new Map<string, string>();
const fakeStorage = {
  getItem: (key: string) => (memory.has(key) ? memory.get(key)! : null),
  setItem: (key: string, value: string) => {
    memory.set(key, String(value));
  },
  removeItem: (key: string) => {
    memory.delete(key);
  },
};

function stripComments(html: string): string {
  return html.replace(/<!-- -->/g, "");
}

function reaction(seat: Seat, id: ReactionMessage["id"], ts: number): ReactionMessage {
  return { seat, id, label: id, playerId: `p_${seat}_0001`, ts };
}

function seatInfo(seat: Seat, name: string) {
  return {
    seat,
    playerId: `p_${seat}_0001`,
    name,
    avatar: { ...DEFAULT_AVATAR },
    isHost: seat === 0,
    ready: true,
    connected: true,
  };
}

function lobby(): LobbyView {
  return {
    code: "ABC234",
    status: "PLAYING",
    hostPlayerId: "p_0_0001",
    seats: [seatInfo(0, "Host"), seatInfo(1, "Aisyah"), seatInfo(2, "Bala")],
    ruleset: { id: "my-3p-kl", name: "KL", version: "1.0.0", minimumFan: 5, maximumPaidFan: 10, stake: 1 },
    settings: { turnSeconds: 25, nextHandSeconds: 12 },
    createdAt: 0,
  };
}

describe("phase 5 presentation helpers", () => {
  it("maps reaction ids to available avatar clips and picks the latest active reaction per seat", () => {
    assert.equal(reactionClip("huat"), "win");
    assert.equal(reactionClip("nice"), "win");
    assert.equal(reactionClip("oops"), "lose");
    assert.equal(reactionClip("sakit"), "lose");
    assert.equal(reactionClip("gg"), "react");
    assert.equal(reactionClip("breathe"), "thinking");
    for (const entry of REACTIONS) {
      assert.ok(["idle", "thinking", "draw", "discard", "win", "lose", "react"].includes(reactionClip(entry.id)));
    }

    const now = 10_000;
    const active = activeReactionsBySeat(
      [
        reaction(1, "oops", now - 500),
        reaction(1, "nice", now - 100),
        reaction(2, "gg", now - REACTION_DISPLAY_MS - 10),
      ],
      now,
    );
    assert.equal(active.get(1), "nice");
    assert.equal(active.get(2), undefined);
  });

  it("selects avatar clips from reactions, turn and authoritative result without affecting reduced motion", () => {
    assert.equal(
      avatarClipForSeat({ seat: 1, phase: "AWAITING_DISCARD", turnSeat: 1 }),
      "thinking",
    );
    assert.equal(
      avatarClipForSeat({ seat: 1, phase: "AWAITING_DISCARD", turnSeat: 0, reaction: "huat" }),
      "win",
    );
    assert.equal(
      avatarClipForSeat({ seat: 0, phase: "ROUND_COMPLETED", turnSeat: 0, outcome: "WIN", winnerSeat: 0 }),
      "win",
    );
    assert.equal(
      avatarClipForSeat({ seat: 2, phase: "ROUND_COMPLETED", turnSeat: 0, outcome: "WIN", winnerSeat: 0 }),
      "lose",
    );
    assert.equal(
      avatarClipForSeat({ seat: 0, phase: "ROUND_COMPLETED", turnSeat: 0, outcome: "DRAW" }),
      "idle",
    );
    assert.equal(
      avatarClipForSeat({
        seat: 0,
        phase: "ROUND_COMPLETED",
        turnSeat: 0,
        outcome: "WIN",
        winnerSeat: 0,
        reaction: "huat",
        reducedMotion: true,
      }),
      "idle",
    );
  });

  it("derives timer fractions, result stage delays and zero-sum settlement nets from authoritative data", () => {
    assert.equal(turnTimerFraction({ phase: "ROUND_COMPLETED", deadlineAt: 5000, now: 0 }), null);
    assert.equal(turnTimerFraction({ phase: "AWAITING_DISCARD", deadlineAt: undefined, now: 0 }), null);
    assert.equal(
      turnTimerFraction({ phase: "AWAITING_DISCARD", deadlineAt: 25_000, now: 0, turnSeconds: 25 }),
      1,
    );
    assert.equal(
      turnTimerFraction({ phase: "AWAITING_DISCARD", deadlineAt: 12_500, now: 0, turnSeconds: 25 }),
      0.5,
    );
    assert.equal(turnTimerFraction({ phase: "CLAIM_WINDOW", deadlineAt: 8000, now: 0 }), 8000 / 12000);
    assert.equal(turnTimerFraction({ phase: "CLAIM_WINDOW", deadlineAt: -100, now: 0 }), 0);
    assert.equal(turnTimerFraction({ phase: "ROBBERY_WINDOW", deadlineAt: 5000, now: 0 }), 0.5);

    assert.equal(resultStageDelayMs(0, false), 0);
    assert.equal(resultStageDelayMs(3, false), 210);
    assert.equal(resultStageDelayMs(3, true), 0);

    const net = settlementNetBySeat([
      { from: 1, to: 0, amount: 20, reason: "WIN", detail: "self-draw" },
      { from: 2, to: 0, amount: 20, reason: "WIN", detail: "self-draw" },
      { from: 0, to: 1, amount: 5, reason: "KONG", detail: "E" },
    ]);
    assert.deepEqual(net, [35, -15, -20]);
    assert.equal(net[0] + net[1] + net[2], 0);
  });

  it("exposes haptic patterns and honours the stored haptics setting", () => {
    assert.equal(typeof hapticPattern("discard"), "number");
    assert.ok(Array.isArray(hapticPattern("win")));

    (globalThis as Record<string, unknown>).window = { localStorage: fakeStorage };
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const calls: Array<number | number[]> = [];
    try {
      memory.clear();
      assert.equal(loadSettings().haptics, true);
      memory.set("majung.settings.v1", JSON.stringify({ ...DEFAULT_SETTINGS, haptics: false }));
      assert.equal(loadSettings().haptics, false);
      saveSettings({ ...DEFAULT_SETTINGS, haptics: true });

      Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        value: { vibrate: (pattern: number | number[]) => { calls.push(pattern); return true; } },
      });
      useGameStore.setState({ settings: { ...DEFAULT_SETTINGS, haptics: false } });
      playHaptic("claim");
      assert.equal(calls.length, 0);
      useGameStore.setState({ settings: { ...DEFAULT_SETTINGS, haptics: true } });
      playHaptic("claim");
      assert.deepEqual(calls, [hapticPattern("claim")]);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "navigator", descriptor);
      else delete (globalThis as Record<string, unknown>).navigator;
      delete (globalThis as Record<string, unknown>).window;
      useGameStore.setState({ settings: { ...DEFAULT_SETTINGS } });
    }
  });
});

describe("phase 5 result and HUD rendering", () => {
  it("renders authoritative result summary stages, net deltas and an immediately usable action", () => {
    const base = toClientState(createGame({ seed: "phase5-result", dealerSeat: 0 }), 0);
    const snapshot: GameSnapshot = {
      game: {
        ...base,
        phase: "ROUND_COMPLETED",
        turnSeat: 0,
        matchScores: [35, -15, -20],
        result: {
          outcome: "WIN",
          winnerSeat: 0,
          source: "SELF_DRAW",
          rawFan: 14,
          paidFan: 10,
          fanItems: [
            { code: "EIGHT_FLOWERS", label: "Eight Flowers", fan: 10 },
            { code: "ALL_TRIPLETS", label: "All Triplets", fan: 4 },
          ],
          bombs: ["EIGHT_FLOWERS"],
          winningHand: ["1d", "1d", "1d"],
          settlementStartIndex: 0,
        },
        settlements: [
          { from: 1, to: 0, amount: 20, reason: "WIN", detail: "self-draw" },
          { from: 2, to: 0, amount: 20, reason: "WIN", detail: "self-draw" },
          { from: 0, to: 1, amount: 5, reason: "KONG", detail: "E" },
        ],
      },
      choices: { seat: 0 },
      serverNow: Date.now(),
      resultDeadlineAt: Date.now() + 5000,
      paused: false,
    };
    const room = lobby();

    const summaryHtml = stripComments(
      renderToString(<ResultSummary game={snapshot.game} viewer={0} name={(seat) => ["Host", "Aisyah", "Bala"][seat]} />),
    );
    assert.match(summaryHtml, /data-result-outcome="WIN"/);
    assert.match(summaryHtml, /data-result-stage="0"/);
    assert.match(summaryHtml, /data-result-stage="3"/);
    assert.match(summaryHtml, /animation-delay:0ms/);
    assert.match(summaryHtml, /animation-delay:210ms/);
    assert.match(summaryHtml, /\+35/);
    assert.match(summaryHtml, /-15/);
    assert.match(summaryHtml, /-20/);
    assert.match(summaryHtml, /Kong payment/);
    assert.equal((summaryHtml.match(/Eight Flowers/g) ?? []).length, 1);

    const reducedHtml = stripComments(
      renderToString(
        <ResultSummary
          game={snapshot.game}
          viewer={0}
          name={(seat) => ["Host", "Aisyah", "Bala"][seat]}
          reducedMotion
        />,
      ),
    );
    assert.match(reducedHtml, /data-reduced-motion="true"/);
    assert.match(reducedHtml, /animation-delay:0ms/);

    const panelHtml = stripComments(renderToString(<ResultPanel snapshot={snapshot} lobby={room} viewer={0} />));
    assert.match(panelHtml, /Next hand/);
    assert.match(panelHtml, /<button[^>]*>Next hand<\/button>/);
    assert.equal(/<button[^>]*disabled=""[^>]*>Next hand/.test(panelHtml), false);

    const bannerHtml = stripComments(renderToString(<ResultBanner game={snapshot.game} viewer={0} nameOf={(seat) => ["Host", "Aisyah", "Bala"][seat]} />));
    assert.match(bannerHtml, /data-result-banner/);
    assert.match(bannerHtml, /You win/);
    assert.match(bannerHtml, /10 fan/);
    assert.match(bannerHtml, /pointer-events-none/);
  });

  it("renders solo seat labels in the 2D fallback and lets the table boundary render healthy children", () => {
    const game = toClientState(createGame({ seed: "phase6-fallback", dealerSeat: 0 }), 0);
    const html = stripComments(
      renderToString(<Table2D game={game} lobby={null} viewer={0} labels={["You", "Bot 1", "Bot 2"]} />),
    );
    assert.match(html, /You/);
    assert.match(html, /Bot 1/);
    assert.match(html, /Bot 2/);
    assert.match(html, /in wall/);
    assert.equal(html.includes("Seat 1"), false);

    const boundaryHtml = stripComments(
      renderToString(
        <TableBoundary fallback={<span>2D fallback</span>}>
          <span>3D table</span>
        </TableBoundary>,
      ),
    );
    assert.match(boundaryHtml, /3D table/);
    assert.equal(boundaryHtml.includes("2D fallback"), false);
  });

  it("renders the compact HUD with viewer-relative seats, scores, timer and no pointer interception", () => {
    const base = toClientState(createGame({ seed: "phase5-hud", dealerSeat: 0 }), 0);
    const now = 10_000;
    const snapshot: GameSnapshot = {
      game: { ...base, phase: "AWAITING_DISCARD", turnSeat: 0, matchScores: [12, -4, -8], wallRemaining: 31, handNumber: 3, roundWind: "S" },
      choices: { seat: 0 },
      serverNow: now,
      turnDeadlineAt: now + 12_500,
      paused: false,
    };
    const html = stripComments(
      renderToString(
        <TableHud
          snapshot={snapshot}
          lobby={lobby()}
          viewer={0}
          statusLine="Your turn, 13s"
          hint="Tap twice or drag a tile to discard"
          now={now}
        />,
      ),
    );
    assert.match(html, /data-table-hud/);
    assert.match(html, /pointer-events-none/);
    assert.match(html, /Wall 31/);
    assert.match(html, /South round/);
    assert.match(html, /Hand 3/);
    assert.match(html, /Bala/);
    assert.match(html, /Host/);
    assert.match(html, /Aisyah/);
    assert.match(html, /\+12/);
    assert.match(html, /role="progressbar"/);
    assert.match(html, /aria-valuenow="50"/);
    assert.match(html, /Tap twice or drag a tile to discard/);
    // Left-to-right order matches the seat view: previous, viewer, next.
    assert.ok(html.indexOf('data-hud-seat="2"') < html.indexOf('data-hud-seat="0"'));
    assert.ok(html.indexOf('data-hud-seat="0"') < html.indexOf('data-hud-seat="1"'));
  });
});
