import assert from "node:assert/strict";
import React from "react";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
import { createGame, toClientState } from "@maju-ng/mahjong-engine";
import { DEFAULT_AVATAR } from "@maju-ng/avatar-system";
import type { GameSnapshot, LobbySeat, LobbyView, Seat } from "@maju-ng/shared-types";
import { ActionBar } from "../src/components/ActionBar.tsx";
import { AvatarOptions } from "../src/components/AvatarOptions.tsx";
import { CharacterStudio } from "../src/components/CharacterStudio.tsx";
import { AvatarPreview } from "../src/components/AvatarPreview.tsx";
import { HandStrip } from "../src/components/HandStrip.tsx";
import { ResultPanel } from "../src/components/ResultPanel.tsx";
import { Table2D } from "../src/components/Table2D.tsx";

// tsx compiles TSX with the project's "preserve" JSX setting to React.createElement.
// Next supplies the automatic runtime in the app build; in this Node test the
// global keeps the classic transform working for workspace components.
(globalThis as Record<string, unknown>).React = React;

const names = ["Host", "Aisyah", "Bala"];

function stripComments(html: string): string {
  return html.replace(/<!-- -->/g, "");
}

function seat(seatNumber: Seat, ready: boolean, connected = true): LobbySeat {
  return {
    seat: seatNumber,
    playerId: `player_${seatNumber}_0001`,
    name: names[seatNumber],
    avatar: { ...DEFAULT_AVATAR, topColor: seatNumber === 1 ? "teal" : DEFAULT_AVATAR.topColor },
    isHost: seatNumber === 0,
    ready,
    connected,
  };
}

function lobby(seats: Array<LobbySeat | null>, status: LobbyView["status"] = "PLAYING"): LobbyView {
  return {
    code: "ABC234",
    status,
    hostPlayerId: "player_0_0001",
    seats,
    ruleset: { id: "my-3p-kl", name: "Malaysian 3-Player — KL Edition", version: "1.0.0", minimumFan: 5, maximumPaidFan: 10, stake: 1 },
    settings: { turnSeconds: 25, nextHandSeconds: 12 },
    createdAt: 0,
  };
}

function makeGame() {
  const state = createGame({ seed: "render-smoke-seed", dealerSeat: 0 });
  return toClientState(state, 0);
}

describe("web components render without a browser", () => {
  it("renders the avatar preview and hand strip", () => {
    const realisticHtml = renderToString(<AvatarPreview avatar={DEFAULT_AVATAR} height={120} />);
    assert.match(realisticHtml, /<img/);
    assert.match(realisticHtml, /avatars\/rocketbox\/thumbs\/Female_Adult_08\.webp/);

    const unknownHtml = renderToString(
      <AvatarPreview avatar={{ ...DEFAULT_AVATAR, model: "procedural" }} height={120} />,
    );
    assert.match(unknownHtml, /avatars\/rocketbox\/thumbs\/Female_Adult_08\.webp/);

    const handHtml = renderToString(
      <HandStrip tiles={["1d", "2d", "3d", "FEI", "E"]} canDiscard forbidden={[]} onDiscard={() => {}} />,
    );
    assert.match(handHtml, /aria-label="Your hand"/);
    assert.equal((handHtml.match(/<button/g) ?? []).length, 5);
    assert.match(handHtml, /tap twice to discard/);
    assert.match(handHtml, /aria-label="Fei"/);

    // Blocked tiles are disabled and hide the discard hint.
    const blockedHtml = renderToString(
      <HandStrip tiles={["1d", "2d"]} canDiscard={false} forbidden={[]} onDiscard={() => {}} />,
    );
    assert.equal((blockedHtml.match(/disabled=""/g) ?? []).length, 2);
    assert.equal(blockedHtml.includes("Tap again to discard"), false);
  });

  it("renders self-turn and claim action buttons from snapshot choices", () => {
    const game = makeGame();
    const selfActions = {
      canWin: true,
      winPreview: { rawFan: 7, paidFan: 7, fanItems: [{ code: "ALL_SEQUENCES", label: "All Sequences", fan: 2 }], bombs: [] },
      canOfferFei: true,
      concealedKongs: ["1d" as const],
      addedKongs: ["E" as const],
      forbiddenDiscards: [],
      mustDiscard: true,
    };
    const selfSnapshot: GameSnapshot = {
      game: { ...game, phase: "AWAITING_DISCARD", turnSeat: 0, selfActions },
      choices: { seat: 0, selfActions },
      serverNow: Date.now(),
      paused: false,
    };
    const selfHtml = stripComments(renderToString(<ActionBar snapshot={selfSnapshot} />));
    assert.match(selfHtml, /Win · 7 fan/);
    assert.match(selfHtml, /Offer Fei/);
    assert.match(selfHtml, /Kong 1 Dot/);
    assert.match(selfHtml, /Add Kong East/);

    const claimSnapshot: GameSnapshot = {
      game: {
        ...game,
        phase: "CLAIM_WINDOW",
        claimWindow: { discarder: 1, tile: "5d", eligibleSeats: [0, 2], respondedSeats: [2] },
      },
      choices: {
        seat: 0,
        claimOption: {
          seat: 0,
          canWin: true,
          winPreview: { rawFan: 5, paidFan: 5, fanItems: [], bombs: [] },
          pong: [
            { feiSlots: 0, fromHand: ["5d", "5d"] },
            { feiSlots: 1, fromHand: ["5d", "FEI"] },
          ],
          kong: true,
          chow: [
            { sequenceStart: 3, feiSlots: 0, tiles: ["3d", "4d", "5d"], fromHand: ["3d", "4d"] },
            {
              sequenceStart: 4,
              feiSlots: 1,
              tiles: ["4d", "5d", "6d"],
              fromHand: ["4d", "FEI"],
              representKind: "6d",
            },
          ],
        },
      },
      serverNow: Date.now(),
      paused: false,
    };
    const claimHtml = stripComments(renderToString(<ActionBar snapshot={claimSnapshot} />));
    assert.match(claimHtml, /Claim 5 Dot\?/);
    assert.match(claimHtml, /Win · 5 fan/);
    assert.match(claimHtml, /Pong/);
    assert.match(claimHtml, /Pong · 1 Fei/);
    assert.match(claimHtml, /Chow 3-4-5/);
    assert.match(claimHtml, /Chow 4-5-6 · 1 Fei/);
    assert.match(claimHtml, />Pass</);

    const robberySnapshot: GameSnapshot = {
      game: { ...game, phase: "ROBBERY_WINDOW", robberyWindow: { declarer: 1, tile: "E", eligibleSeats: [0] } },
      choices: { seat: 0, robberyCanWin: true },
      serverNow: Date.now(),
      paused: false,
    };
    const robberyHtml = stripComments(renderToString(<ActionBar snapshot={robberySnapshot} />));
    assert.match(robberyHtml, /Rob East to win\?/);
    assert.match(robberyHtml, /Rob Kong/);
  });

  it("renders the shared avatar options editor", () => {
    const html = renderToString(<AvatarOptions compact />);
    assert.match(html, />Character</);
    assert.match(html, /aria-label="Mira avatar"/);
    assert.match(html, /aria-label="Adam avatar"/);
    assert.equal(html.includes("Pink shirt avatar"), false);
    assert.equal(html.includes("Purple top avatar"), false);
    assert.equal(html.includes("Blue blouse avatar"), false);
    assert.equal(html.includes("Green top avatar"), false);
    assert.equal(html.includes("Hijab avatar"), false);
    assert.equal(html.includes("Grey blazer avatar"), false);
    assert.equal(html.includes("Custom (procedural)"), false);
    assert.equal(html.includes(">Body<"), false);
    assert.match(html, /aria-pressed="true"/);
    assert.match(html, /Personality/);
    assert.match(html, /aria-label="Playful personality"/);
    assert.match(html, /aria-label="Tsundere personality"/);
    assert.match(html, /aria-label="Elegant personality"/);
    assert.match(html, /aria-pressed="true"[^>]*aria-label="Playful personality"/);
  });

  it("renders the Character Studio categories, actions and capability notes", () => {
    const html = stripComments(
      renderToString(<CharacterStudio initial={DEFAULT_AVATAR} onSave={() => {}} onCancel={() => {}} />),
    );
    assert.match(html, /Build|Character Studio|Starting presets|Body presets|Front|Side|Rear/);
    for (const label of ["Body", "Face", "Skin", "Hair", "Clothing", "Swimwear", "Underwear", "Accessories", "Personality"]) {
      assert.ok(html.includes(label), `category ${label}`);
    }
    assert.match(html, /Save character/);
    assert.match(html, /Cancel/);
    assert.match(html, /Randomise look/);
    assert.match(html, /Random outfit/);
    assert.match(html, /Current preset: Average/);
    assert.match(html, /Proportions/);
    assert.match(html, /Chest volume/);
  });

  it("renders the 2D table with the three seats and public zones", () => {
    const game = makeGame();
    const room = lobby([seat(0, true), seat(1, true), seat(2, true)]);
    const html = renderToString(<Table2D game={game} lobby={room} viewer={0} />);
    assert.match(html, /Host/);
    assert.match(html, /Aisyah/);
    assert.match(html, /Bala/);
    assert.match(html, /in wall/);
    assert.match(html, /No discards yet/);
    assert.match(html, /Dealer/);
  });

  it("renders the result panel without duplicating Bomb fan rows", () => {
    const game = makeGame();
    const resultSnapshot: GameSnapshot = {
      game: {
        ...game,
        phase: "ROUND_COMPLETED",
        turnSeat: 0,
        matchScores: [20, -10, -10],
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
        ],
      },
      choices: { seat: 0 },
      serverNow: Date.now(),
      resultDeadlineAt: Date.now() + 5000,
      paused: false,
    };
    const room = lobby([seat(0, true), seat(1, true), seat(2, true)]);
    const html = stripComments(renderToString(<ResultPanel snapshot={resultSnapshot} lobby={room} viewer={0} />));
    assert.match(html, /You win/);
    assert.match(html, /Self draw/);
    assert.match(html, /Eight Flowers/);
    assert.equal((html.match(/Eight Flowers/g) ?? []).length, 1);
    assert.match(html, /All Triplets/);
    assert.match(html, /Next hand/);
    assert.match(html, /\+20/);
    assert.match(html, /\+20/);
  });
});
