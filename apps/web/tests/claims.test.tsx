import assert from "node:assert/strict";
import React from "react";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
import { createGame, toClientState } from "@maju-ng/mahjong-engine";
import type { ClaimOption, GameSnapshot } from "@maju-ng/shared-types";
import { ActionBar } from "../src/components/ActionBar.tsx";
import { ClaimChoices, RobberyChoices } from "../src/components/ClaimChoices.tsx";
import { deadlineSeconds } from "../src/lib/gameText.ts";

(globalThis as Record<string, unknown>).React = React;

const stripComments = (html: string) => html.replace(/<!-- -->/g, "");

describe("phase 4 claim choices", () => {
  it("renders only the sanitized claim option entries with their contributing tiles", () => {
    const option: ClaimOption = {
      seat: 0,
      canWin: false,
      pong: [{ feiSlots: 0, fromHand: ["5d", "5d"] }],
      kong: false,
      chow: [
        { sequenceStart: 3, feiSlots: 0, tiles: ["3d", "4d", "5d"], fromHand: ["3d", "4d"] },
        {
          sequenceStart: 3,
          feiSlots: 1,
          tiles: ["3d", "FEI", "5d"],
          representKind: "4d",
          fromHand: ["3d", "FEI"],
        },
      ],
    };
    const html = stripComments(
      renderToString(
        <ClaimChoices option={option} claimedTile="5d" onResponse={() => {}} />,
      ),
    );
    assert.match(html, /data-claim="pong-0"/);
    assert.match(html, /data-claim="chow-0"/);
    assert.match(html, /data-claim="chow-1"/);
    assert.match(html, /data-claim="pass"/);
    assert.equal(html.includes('data-claim="win"'), false);
    assert.equal(html.includes('data-claim="kong"'), false);
    assert.match(html, /Pong/);
    assert.match(html, /Chow 3-4-5/);
    assert.match(html, /Chow 3-4-5 · 1 Fei/);
    assert.match(html, /Fei as 4 Dot/);
    // Contributing tile faces from the sanitized options: 5d claimed tile and 3d/4d/FEI.
    assert.match(html, /aria-label="5 Dot"/);
    assert.match(html, /aria-label="3 Dot"/);
    assert.match(html, /aria-label="4 Dot"/);
    assert.match(html, /aria-label="Fei"/);
    // Two Chow alternatives with the same sequenceStart stay distinct buttons.
    assert.equal((html.match(/data-claim="chow-/g) ?? []).length, 2);
  });

  it("renders Win fan preview only from the server-supplied winPreview", () => {
    const option: ClaimOption = {
      seat: 0,
      canWin: true,
      winPreview: {
        rawFan: 7,
        paidFan: 6,
        fanItems: [{ code: "ALL_TRIPLETS", label: "All Triplets", fan: 4 }],
        bombs: [],
        winningHand: ["2d", "2d", "3d"],
      },
      pong: [],
      kong: false,
      chow: [],
    };
    const html = stripComments(
      renderToString(
        <ClaimChoices option={option} claimedTile="2d" onResponse={() => {}} />,
      ),
    );
    assert.match(html, /data-claim="win"/);
    assert.match(html, /Win · 6 fan/);
    assert.equal(html.includes('data-claim="pong-'), false);
    assert.equal(html.includes('data-claim="chow-'), false);
    assert.match(html, /data-claim="pass"/);
  });

  it("disables choices when timed out and exposes only server robbery options", () => {
    const option: ClaimOption = {
      seat: 0,
      canWin: true,
      winPreview: { rawFan: 5, paidFan: 5, fanItems: [], bombs: [] },
      pong: [],
      kong: false,
      chow: [],
    };
    const disabledHtml = stripComments(
      renderToString(
        <ClaimChoices option={option} claimedTile="5d" onResponse={() => {}} disabled />,
      ),
    );
    assert.match(disabledHtml, /data-claim="win"[^>]*disabled=""/);
    assert.match(disabledHtml, /data-claim="pass"[^>]*disabled=""/);

    const rob = stripComments(
      renderToString(<RobberyChoices canWin={false} onResponse={() => {}} />),
    );
    assert.equal(rob.includes('data-claim="rob-win"'), false);
    assert.match(rob, /data-claim="rob-pass"/);

    const robWin = stripComments(
      renderToString(<RobberyChoices canWin onResponse={() => {}} disabled />),
    );
    assert.match(robWin, /data-claim="rob-win"[^>]*disabled=""/);
    assert.match(robWin, /data-claim="rob-pass"[^>]*disabled=""/);
  });

  it("shows a timeout countdown and disables ActionBar claim decisions after the deadline", () => {
    const game = toClientState(createGame({ seed: "claim-deadline-test", dealerSeat: 0 }), 0);
    const claimOption: ClaimOption = {
      seat: 0,
      canWin: true,
      winPreview: { rawFan: 5, paidFan: 5, fanItems: [], bombs: [] },
      pong: [],
      kong: false,
      chow: [],
    };
    const snapshot: GameSnapshot = {
      game: {
        ...game,
        phase: "CLAIM_WINDOW",
        claimWindow: { discarder: 1, tile: "5d", eligibleSeats: [0], respondedSeats: [] },
      },
      choices: { seat: 0, claimOption },
      serverNow: Date.now(),
      turnDeadlineAt: Date.now() - 1000,
      paused: false,
    };
    const html = stripComments(renderToString(<ActionBar snapshot={snapshot} />));
    assert.match(html, /Claim 5 Dot\?/);
    assert.match(html, /Time up/);
    assert.match(html, /data-claim="win"[^>]*disabled=""/);
    assert.match(html, /aria-label="5 Dot"/);

    assert.equal(deadlineSeconds(undefined, 1000), null);
    assert.equal(deadlineSeconds(9300, 1000), 9);
    assert.equal(deadlineSeconds(500, 1000), 0);
  });
});
