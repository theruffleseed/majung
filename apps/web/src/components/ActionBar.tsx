"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { ClaimResponse, GameSnapshot, SelfActions } from "@maju-ng/shared-types";
import { TileFace, tileName } from "@maju-ng/ui";
import { sendAction } from "@/lib/connection";
import { deadlineSeconds } from "@/lib/gameText";
import { playHaptic, type HapticKind } from "@/lib/haptics";
import { playSound, type SoundKind } from "@/lib/sound";
import { useServerNow } from "@/lib/useNow";
import { ClaimChoices, RobberyChoices } from "./ClaimChoices";

function hapticForCue(cue: SoundKind): HapticKind {
  if (cue === "claim") return "claim";
  if (cue === "draw") return "draw";
  return "select";
}

function sendAndCue(action: Parameters<typeof sendAction>[0], cue: SoundKind = "claim") {
  if (sendAction(action)) {
    playSound(cue);
    playHaptic(hapticForCue(cue));
  }
}

function SelfTurnActions({ self }: { self: SelfActions }) {
  const hasKongs = self.concealedKongs.length > 0 || self.addedKongs.length > 0;
  if (!self.canWin && !self.canOfferFei && !hasKongs) return null;

  return (
    <>
      {self.canWin ? (
        <button
          type="button"
          className="btn btn-dark btn-sm"
          onClick={() => sendAndCue({ type: "WIN" }, "claim")}
        >
          Win{self.winPreview ? ` · ${self.winPreview.paidFan} fan` : ""}
        </button>
      ) : null}
      {self.canOfferFei ? (
        <button
          type="button"
          className={self.canWin ? "btn btn-outline-dark btn-sm" : "btn btn-dark btn-sm"}
          onClick={() => sendAndCue({ type: "OFFER_FEI" }, "draw")}
        >
          Offer Fei
        </button>
      ) : null}
      {self.concealedKongs.map((tile) => (
        <button
          key={`ck-${tile}`}
          type="button"
          className="btn btn-outline-dark btn-sm"
          onClick={() => sendAndCue({ type: "KONG", tile, mode: "concealed" }, "claim")}
        >
          Kong {tileName(tile)}
        </button>
      ))}
      {self.addedKongs.map((tile) => (
        <button
          key={`ak-${tile}`}
          type="button"
          className="btn btn-outline-dark btn-sm"
          onClick={() => sendAndCue({ type: "KONG", tile, mode: "added" }, "claim")}
        >
          Add Kong {tileName(tile)}
        </button>
      ))}
    </>
  );
}

export function ActionBar({ snapshot }: { snapshot: GameSnapshot }) {
  const game = snapshot.game;
  const choices = snapshot.choices;
  const now = useServerNow(250);
  const [pendingClaim, setPendingClaim] = useState<string | null>(null);
  const [pendingRobbery, setPendingRobbery] = useState<string | null>(null);

  useEffect(() => {
    setPendingClaim(null);
    setPendingRobbery(null);
  }, [snapshot]);

  if (game.phase === "ROUND_COMPLETED") return null;

  const remaining =
    game.phase === "CLAIM_WINDOW" || game.phase === "ROBBERY_WINDOW"
      ? deadlineSeconds(snapshot.turnDeadlineAt, now)
      : null;
  const timedOut = remaining === 0;
  const decisionDisabled = timedOut || pendingClaim !== null || pendingRobbery !== null;
  const countdown = remaining !== null ? (remaining > 0 ? `${remaining}s` : "Time up") : null;

  function sendClaim(response: ClaimResponse) {
    if (decisionDisabled) return;
    if (sendAction({ type: "CLAIM_RESPONSE", response })) {
      setPendingClaim(JSON.stringify(response));
      playSound("claim");
      playHaptic("claim");
    }
  }

  function sendRobbery(response: { type: "WIN" | "PASS" }) {
    if (decisionDisabled) return;
    if (sendAction({ type: "ROBBERY_RESPONSE", response })) {
      setPendingRobbery(response.type);
      playSound(response.type === "WIN" ? "claim" : "select");
      playHaptic(response.type === "WIN" ? "claim" : "select");
    }
  }

  let content: ReactNode = null;
  if (game.phase === "CLAIM_WINDOW" && choices.claimOption && game.claimWindow) {
    content = (
      <>
        <span className="flex w-full items-center justify-center gap-2 text-center text-sm font-medium text-paper">
          <TileFace tile={game.claimWindow.tile} height={26} />
          <span>Claim {tileName(game.claimWindow.tile)}?</span>
          {countdown ? <span className="text-xs font-normal text-[#b9c9c1]">{countdown}</span> : null}
        </span>
        <ClaimChoices
          option={choices.claimOption}
          claimedTile={game.claimWindow.tile}
          onResponse={sendClaim}
          disabled={decisionDisabled}
        />
      </>
    );
  } else if (game.phase === "ROBBERY_WINDOW" && choices.robberyCanWin !== undefined && game.robberyWindow) {
    content = (
      <>
        <span className="flex w-full items-center justify-center gap-2 text-center text-sm font-medium text-paper">
          <TileFace tile={game.robberyWindow.tile} height={26} />
          <span>
            {choices.robberyCanWin
              ? `Rob ${tileName(game.robberyWindow.tile)} to win?`
              : `${tileName(game.robberyWindow.tile)} was added to a Kong.`}
          </span>
          {countdown ? <span className="text-xs font-normal text-[#b9c9c1]">{countdown}</span> : null}
        </span>
        <RobberyChoices
          canWin={choices.robberyCanWin}
          onResponse={sendRobbery}
          disabled={decisionDisabled}
        />
      </>
    );
  } else if (game.phase === "AWAITING_DISCARD" && game.turnSeat === game.viewerSeat && choices.selfActions) {
    const self = choices.selfActions;
    const hasButtons = self.canWin || self.canOfferFei || self.concealedKongs.length > 0 || self.addedKongs.length > 0;
    if (hasButtons) {
      content = (
        <>
          <span className="hidden text-sm text-[#d7ded6] sm:inline">
            {self.mustDiscard ? "Your turn — choose an action or discard a tile." : "Your turn."}
          </span>
          <SelfTurnActions self={self} />
        </>
      );
    }
  }

  if (!content) return null;

  return (
    <div
      className="flex flex-wrap items-center justify-center gap-2 border-t border-[#243b36] bg-[#12201d] px-3 py-2"
      role="group"
      aria-label="Actions"
    >
      {content}
    </div>
  );
}
