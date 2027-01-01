"use client";

import type { ReactNode } from "react";
import type { ClaimOption, ClientGameState, GameSnapshot } from "@maju-ng/shared-types";
import { tileName } from "@maju-ng/ui";
import { sendAction } from "@/lib/connection";
import { playSound, type SoundKind } from "@/lib/sound";

function sendAndCue(action: Parameters<typeof sendAction>[0], cue: SoundKind = "claim") {
  if (sendAction(action)) playSound(cue);
}

function ClaimActions({ option }: { option: ClaimOption }) {
  const pong = option.pong ?? [];
  const chow = option.chow ?? [];
  return (
    <>
      {option.canWin ? (
        <button
          type="button"
          className="btn btn-dark btn-sm"
          onClick={() => sendAndCue({ type: "CLAIM_RESPONSE", response: { type: "WIN" } })}
        >
          Win{option.winPreview ? ` · ${option.winPreview.paidFan} fan` : ""}
        </button>
      ) : null}
      {option.kong ? (
        <button
          type="button"
          className="btn btn-outline-dark btn-sm"
          onClick={() => sendAndCue({ type: "CLAIM_RESPONSE", response: { type: "KONG" } })}
        >
          Kong
        </button>
      ) : null}
      {pong.map((entry) => (
        <button
          key={`pong-${entry.feiSlots}`}
          type="button"
          className="btn btn-outline-dark btn-sm"
          onClick={() => sendAndCue({ type: "CLAIM_RESPONSE", response: { type: "PONG", feiSlots: entry.feiSlots } })}
        >
          Pong{entry.feiSlots > 0 ? ` · ${entry.feiSlots} Fei` : ""}
        </button>
      ))}
      {chow.map((entry) => (
        <button
          key={`chow-${entry.sequenceStart}-${entry.feiSlots}`}
          type="button"
          className="btn btn-outline-dark btn-sm"
          onClick={() =>
            sendAndCue({
              type: "CLAIM_RESPONSE",
              response: {
                type: "CHOW",
                sequenceStart: entry.sequenceStart,
                feiSlots: entry.feiSlots,
                representKind: entry.representKind,
              },
            })
          }
        >
          Chow {entry.sequenceStart}-{entry.sequenceStart + 1}-{entry.sequenceStart + 2}
          {entry.feiSlots > 0 ? ` · ${entry.feiSlots} Fei` : ""}
        </button>
      ))}
      <button
        type="button"
        className="btn btn-ghost-dark btn-sm"
        onClick={() => sendAndCue({ type: "CLAIM_RESPONSE", response: { type: "PASS" } })}
      >
        Pass
      </button>
    </>
  );
}

function SelfTurnActions({ game }: { game: ClientGameState }) {
  const self = game.selfActions;
  if (!self) return null;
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

  if (game.phase === "ROUND_COMPLETED") return null;

  let content: ReactNode = null;
  if (game.phase === "CLAIM_WINDOW" && choices.claimOption && game.claimWindow) {
    content = (
      <>
        <span className="w-full text-center text-sm font-medium text-paper">
          Claim {tileName(game.claimWindow.tile)}?
        </span>
        <ClaimActions option={choices.claimOption} />
      </>
    );
  } else if (game.phase === "ROBBERY_WINDOW" && choices.robberyCanWin !== undefined && game.robberyWindow) {
    content = (
      <>
        <span className="w-full text-center text-sm font-medium text-paper">
          {choices.robberyCanWin
            ? `Rob ${tileName(game.robberyWindow.tile)} to win?`
            : `${tileName(game.robberyWindow.tile)} was added to a Kong.`}
        </span>
        {choices.robberyCanWin ? (
          <button
            type="button"
            className="btn btn-dark btn-sm"
            onClick={() => sendAndCue({ type: "ROBBERY_RESPONSE", response: { type: "WIN" } })}
          >
            Rob Kong
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn-outline-dark btn-sm"
          onClick={() => sendAndCue({ type: "ROBBERY_RESPONSE", response: { type: "PASS" } }, "select")}
        >
          Pass
        </button>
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
          <SelfTurnActions game={game} />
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
