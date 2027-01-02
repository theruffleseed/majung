"use client";

import type { ClientGameState, Seat } from "@maju-ng/shared-types";
import { outcomeTitle, sourceLabel } from "@/lib/gameText";
import { useGameStore } from "@/lib/store";

export interface ResultBannerProps {
  game: ClientGameState;
  viewer: Seat;
  /** Optional explicit seat labels (used by solo mode); otherwise the HUD passes names. */
  labels?: [string, string, string];
  nameOf?: (seat: Seat) => string;
  reducedMotion?: boolean;
}

/** Non-blocking result banner over the table. The full result panel stays authoritative. */
export function ResultBanner({ game, viewer, labels, nameOf, reducedMotion: reducedMotionProp }: ResultBannerProps) {
  const storeReducedMotion = useGameStore((state) => state.settings.reducedMotion);
  const reducedMotion = reducedMotionProp ?? storeReducedMotion;
  const result = game.result;
  if (game.phase !== "ROUND_COMPLETED" || !result) return null;
  const name = (seat: Seat) => nameOf?.(seat) ?? labels?.[seat] ?? `Seat ${seat + 1}`;
  const viewerWon = result.outcome === "WIN" && result.winnerSeat === viewer;
  const title = outcomeTitle(result, name, viewer);
  const detail = sourceLabel(result, name);
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-2 z-10 flex justify-center px-3"
      data-reduced-motion={reducedMotion ? "true" : "false"}
      aria-hidden="true"
    >
      <div
        data-result-banner
        data-outcome={result.outcome}
        className={`result-banner flex max-w-full items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium shadow-lg backdrop-blur ${
          viewerWon
            ? "border-[#e6c85a] bg-[#2e2712]/95 text-[#f6e7b1]"
            : "border-[#3d6a61] bg-[#12201d]/95 text-[#e8efe9]"
        }`}
      >
        <strong className="truncate font-semibold">{title}</strong>
        <span className="hidden truncate text-[#b9c9c1] sm:inline">{detail}</span>
        {result.outcome === "WIN" ? (
          <span className="flex-none rounded-full bg-[#f4efe4] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#16211e]">
            {result.paidFan ?? 0} fan
          </span>
        ) : null}
      </div>
    </div>
  );
}
