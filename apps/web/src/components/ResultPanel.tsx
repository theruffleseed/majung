"use client";

import { useEffect, useState } from "react";
import type { GameSnapshot, LobbyView, Seat } from "@maju-ng/shared-types";
import { sendNextHand, sendRematch } from "@/lib/connection";
import { nextHandLine } from "@/lib/gameText";
import { useGameStore } from "@/lib/store";
import { useServerNow } from "@/lib/useNow";
import { ResultSummary } from "./ResultSummary";

export interface ResultPanelProps {
  snapshot: GameSnapshot;
  lobby: LobbyView | null;
  viewer: Seat;
}

export function ResultPanel({ snapshot, lobby, viewer }: ResultPanelProps) {
  const game = snapshot.game;
  const result = game.result;
  const now = useServerNow(250);
  const reducedMotion = useGameStore((state) => state.settings.reducedMotion);
  const [nextVote, setNextVote] = useState<number | null>(null);
  const [rematchVote, setRematchVote] = useState(false);

  // A fresh hand (or a rematch) clears earlier votes.
  useEffect(() => {
    if (game.phase !== "ROUND_COMPLETED") {
      setNextVote(null);
      setRematchVote(false);
    }
  }, [game.phase, game.handNumber, game.matchComplete]);

  if (!result) return null;
  const name = (seat: Seat) => lobby?.seats?.[seat]?.name ?? `Seat ${seat + 1}`;

  function handleNextHand() {
    if (sendNextHand()) setNextVote(game.handNumber);
  }

  function handleRematch() {
    if (sendRematch()) setRematchVote(true);
  }

  return (
    <section
      className="scroll-quiet mx-auto w-full max-w-2xl flex-none overflow-y-auto px-2 pb-2 sm:px-4"
      style={{ maxHeight: "55dvh", paddingBottom: "calc(0.5rem + var(--safe-bottom))" }}
      aria-label="Hand result"
    >
      <div
        className="result-in rounded-2xl border border-line bg-surface p-4 text-ink"
        data-reduced-motion={reducedMotion ? "true" : "false"}
      >
        <ResultSummary game={game} viewer={viewer} name={name} />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
          {game.matchComplete ? (
            <>
              <p className="text-sm text-muted">
                {rematchVote ? "Rematch vote sent. Waiting for the others." : "Everyone connected needs to agree to a rematch."}
              </p>
              <button type="button" className="btn btn-primary" onClick={handleRematch} disabled={rematchVote}>
                {rematchVote ? "Vote sent" : "Rematch"}
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">
                {nextVote === game.handNumber ? "Ready for the next hand." : nextHandLine(snapshot.resultDeadlineAt, now)}
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleNextHand}
                disabled={nextVote === game.handNumber}
              >
                {nextVote === game.handNumber ? "Waiting for others" : "Next hand"}
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
