"use client";

import { MY_3P_KL_V1 } from "@maju-ng/rulesets";
import type { ClientGameState, Seat, TileKind } from "@maju-ng/shared-types";
import { TileFace, tileName } from "@maju-ng/ui";
import {
  fanEntries,
  formatScore,
  handSettlements,
  matchWinner,
  outcomeTitle,
  settlementReasonLabel,
  sortedHand,
  sourceLabel,
  windLabel,
} from "@/lib/gameText";
import { resultStageDelayMs, settlementNetBySeat } from "@/lib/presentation";
import { useGameStore } from "@/lib/store";

const BOMB_FAN = MY_3P_KL_V1.scoring.bombFan;

function Stage({
  index,
  reducedMotion,
  className,
  children,
}: {
  index: number;
  reducedMotion: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`result-stage ${className ?? ""}`}
      data-result-stage={index}
      style={{ animationDelay: `${resultStageDelayMs(index, reducedMotion)}ms` }}
    >
      {children}
    </div>
  );
}

/**
 * Authoritative hand-result presentation shared by multiplayer and solo.
 * Every number shown here comes from the engine snapshot/result; the panel
 * never recomputes fan, priority or settlement.
 */
export function ResultSummary({
  game,
  viewer,
  name,
  reducedMotion: reducedMotionProp,
}: {
  game: ClientGameState;
  viewer: Seat;
  name: (seat: Seat) => string;
  reducedMotion?: boolean;
}) {
  const storeReducedMotion = useGameStore((state) => state.settings.reducedMotion);
  const reducedMotion = reducedMotionProp ?? storeReducedMotion;
  const result = game.result;
  if (!result) return null;

  const isViewerWinner = result.outcome === "WIN" && result.winnerSeat === viewer;
  const settlements = handSettlements(game);
  const net = settlementNetBySeat(settlements);
  const fanLines = result.outcome === "WIN" ? fanEntries(result.fanItems, result.bombs, BOMB_FAN) : [];
  const winner = game.matchComplete ? matchWinner(game.matchScores) : null;
  const winningHand: TileKind[] =
    result.outcome === "WIN"
      ? result.winningHand && result.winningHand.length > 0
        ? result.winningHand
        : isViewerWinner
          ? sortedHand(game, viewer)
          : []
      : [];

  return (
    <div data-reduced-motion={reducedMotion ? "true" : "false"} data-result-outcome={result.outcome}>
      <Stage index={0} reducedMotion={reducedMotion} className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">
            {game.matchComplete ? "Match complete" : outcomeTitle(result, name, viewer)}
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            {game.matchComplete && winner
              ? winner.tied
                ? "The match ended level on points."
                : `${name(winner.seat)} wins the match.`
              : sourceLabel(result, name)}
          </p>
        </div>
        {result.outcome === "WIN" ? (
          <div className="flex-none text-right">
            <div className="text-2xl font-semibold tabular-nums leading-none">{result.paidFan ?? 0}</div>
            <div className="text-[11px] uppercase tracking-wide text-muted">paid fan</div>
          </div>
        ) : null}
      </Stage>

      {result.outcome === "WIN" && result.winnerSeat !== undefined ? (
        <Stage index={1} reducedMotion={reducedMotion} className="mt-3 rounded-xl bg-paper px-3 py-2 text-sm">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <span>
              Winner: <strong className="font-semibold">{name(result.winnerSeat)}</strong>
            </span>
            <span className="tabular-nums">
              Raw {result.rawFan ?? 0} fan · paid cap {MY_3P_KL_V1.maximumPaidFan}
            </span>
          </div>
          {fanLines.length > 0 ? (
            <ul className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
              {fanLines.map((item, index) => (
                <li key={`${item.code}-${index}`} className="flex items-baseline justify-between gap-2 text-[13px]">
                  <span>{item.label}</span>
                  <span className="tabular-nums font-semibold">+{item.fan}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Stage>
      ) : null}

      {winningHand.length > 0 ? (
        <Stage index={2} reducedMotion={reducedMotion} className="scroll-quiet mt-3 flex items-end gap-1 overflow-x-auto pb-1" >
          <div className="flex items-end gap-1" aria-label="Winning hand">
            {winningHand.map((tile, index) => (
              <TileFace key={`${tile}-${index}`} tile={tile} height={40} title={tileName(tile)} />
            ))}
          </div>
        </Stage>
      ) : null}

      <Stage index={3} reducedMotion={reducedMotion} className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold">Payments this hand</h3>
          {settlements.length === 0 ? (
            <p className="mt-1 text-sm text-muted">No payments this hand.</p>
          ) : (
            <ul className="mt-1.5 space-y-1 text-sm">
              {settlements.map((settlement, index) => (
                <li key={index} className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0">
                    <span className="font-medium">{name(settlement.from)}</span>
                    <span className="text-muted"> → </span>
                    <span className="font-medium">{name(settlement.to)}</span>
                    <span className="block text-xs text-muted">
                      {settlementReasonLabel(settlement.reason)}
                      {settlement.detail ? ` · ${settlement.detail}` : ""}
                    </span>
                  </span>
                  <span className="flex-none tabular-nums font-semibold">{settlement.amount}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h3 className="text-sm font-semibold">Match scores</h3>
          <ul className="mt-1.5 space-y-1 text-sm">
            {([0, 1, 2] as Seat[]).map((seat) => {
              const player = game.players[seat];
              const delta = net[seat];
              return (
                <li
                  key={seat}
                  className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 ${
                    seat === viewer ? "bg-paper" : ""
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-medium">{name(seat)}</span>
                    {seat === viewer ? <span className="text-xs text-muted">you</span> : null}
                    {player ? <span className="text-xs text-muted">{windLabel(player.seatWind)}</span> : null}
                    {seat === game.dealerSeat ? (
                      <span className="rounded bg-felt px-1.5 py-0.5 text-[10px] font-semibold text-paper">Dealer</span>
                    ) : null}
                  </span>
                  <span className="flex flex-none items-baseline gap-2 tabular-nums">
                    {settlements.length > 0 ? (
                      <span
                        className={`text-[11px] ${
                          delta > 0 ? "text-[#1f5a52]" : delta < 0 ? "text-danger" : "text-muted"
                        }`}
                        title="Score change from this hand's settlements"
                      >
                        {formatScore(delta)}
                      </span>
                    ) : null}
                    <span className="font-semibold">{formatScore(game.matchScores[seat])}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </Stage>
    </div>
  );
}
