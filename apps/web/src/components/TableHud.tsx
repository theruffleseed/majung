"use client";

import type { GameSnapshot, LobbyView, Seat } from "@maju-ng/shared-types";
import { formatScore, windLabel } from "@/lib/gameText";
import { turnTimerFraction } from "@/lib/presentation";

export interface TableHudProps {
  snapshot: GameSnapshot;
  lobby: LobbyView | null;
  viewer: Seat;
  statusLine: string;
  hint?: string;
  now: number;
}

/**
 * Compact, non-interactive table HUD: current status, round/hand/wall,
 * viewer-relative seat score chips and a deadline progress bar. It never
 * intercepts pointer events, so table gestures stay unobstructed.
 */
export function TableHud({ snapshot, lobby, viewer, statusLine, hint, now }: TableHudProps) {
  const game = snapshot.game;
  const previous = ((viewer + 2) % 3) as Seat;
  const next = ((viewer + 1) % 3) as Seat;
  const order: Seat[] = [previous, viewer, next];
  const fraction = turnTimerFraction({
    phase: game.phase,
    deadlineAt: snapshot.turnDeadlineAt,
    now,
    turnSeconds: lobby?.settings.turnSeconds,
  });
  const urgent = fraction !== null && fraction <= 0.25;
  const winnerSeat =
    game.phase === "ROUND_COMPLETED" && game.result?.outcome === "WIN" ? game.result.winnerSeat : undefined;

  return (
    <div className="pointer-events-none flex flex-none flex-col gap-1 px-3 pb-1.5 sm:px-4" data-table-hud>
      <div className="flex items-center justify-between gap-2 text-[13px] leading-tight text-[#d7ded6]">
        <span className="min-w-0 truncate font-medium">{statusLine}</span>
        <span className="flex flex-none items-center gap-1.5 text-[11px] text-[#9fb2aa]">
          <span className="hidden sm:inline">
            {windLabel(game.roundWind)} round · Hand {game.handNumber}
          </span>
          <span className="sm:hidden">H{game.handNumber}</span>
          <span className="rounded-full border border-[#2e443f] bg-[#12201d] px-2 py-0.5 tabular-nums text-[#d7ded6]">
            Wall {game.wallRemaining}
          </span>
        </span>
      </div>

      <div className="flex items-stretch gap-1.5" aria-label="Players">
        {order.map((seat) => {
          const member = lobby?.seats?.[seat] ?? null;
          const player = game.players[seat];
          const active = game.phase === "AWAITING_DISCARD" && game.turnSeat === seat;
          const winner = winnerSeat === seat;
          const isViewer = seat === viewer;
          return (
            <div
              key={seat}
              data-hud-seat={seat}
              data-active={active ? "true" : "false"}
              className={`flex min-w-0 flex-1 items-center justify-between gap-1.5 rounded-lg border px-2 py-1 text-[11px] leading-tight ${
                winner
                  ? "border-[#c9a227] bg-[#342d16]"
                  : active
                    ? "border-[#c9a227]/80 bg-[#1b3932]"
                    : "border-[#29463e] bg-[#12201d]/70"
              } ${isViewer ? "ring-1 ring-inset ring-[#3d8a7e]/70" : ""}`}
              title={
                member?.connected === false
                  ? "Offline"
                  : `${member?.name ?? `Seat ${seat + 1}`}${player ? ` · ${windLabel(player.seatWind)}` : ""}`
              }
            >
              <span className="flex min-w-0 items-center gap-1">
                {active ? <span className="h-1.5 w-1.5 flex-none rounded-full bg-[#e6c85a]" aria-hidden="true" /> : null}
                <span className="truncate font-medium text-[#f4efe4]">
                  {member?.name ?? `Seat ${seat + 1}`}
                </span>
                {member?.connected === false ? (
                  <span className="flex-none text-[9px] text-[#e6a29b]">off</span>
                ) : null}
                {isViewer ? <span className="flex-none text-[9px] text-[#9fb2aa]">you</span> : null}
              </span>
              <span className="flex flex-none items-center gap-1 tabular-nums">
                {player ? <span className="text-[9px] text-[#9fb2aa]">{windLabel(player.seatWind)}</span> : null}
                {seat === game.dealerSeat ? (
                  <span className="rounded bg-[#c9a227] px-1 text-[9px] font-bold text-[#1c2320]">D</span>
                ) : null}
                <span className={game.matchScores[seat] >= 0 ? "font-semibold text-[#f4efe4]" : "font-semibold text-[#e6a29b]"}>
                  {formatScore(game.matchScores[seat])}
                </span>
              </span>
            </div>
          );
        })}
      </div>

      {fraction !== null ? (
        <div
          className="h-1 w-full overflow-hidden rounded-full bg-[#243b36]"
          role="progressbar"
          aria-label="Decision timer"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(fraction * 100)}
        >
          <div
            className={`h-full rounded-full transition-[width] duration-200 ${urgent ? "bg-[#d96c5f]" : "bg-[#c9a227]"}`}
            style={{ width: `${Math.round(fraction * 100)}%` }}
          />
        </div>
      ) : null}

      {hint ? <p className="text-[11px] leading-tight text-[#9fb2aa]">{hint}</p> : null}
    </div>
  );
}
