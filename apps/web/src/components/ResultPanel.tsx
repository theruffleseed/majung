"use client";

import { useEffect, useState } from "react";
import { MY_3P_KL_V1 } from "@maju-ng/rulesets";
import type { GameSnapshot, LobbyView, Seat, TileKind } from "@maju-ng/shared-types";
import { TileFace, tileName } from "@maju-ng/ui";
import { sendNextHand, sendRematch } from "@/lib/connection";
import {
  formatScore,
  handSettlements,
  matchWinner,
  nextHandLine,
  outcomeTitle,
  settlementReasonLabel,
  sortedHand,
  sourceLabel,
  windLabel,
} from "@/lib/gameText";
import { useServerNow } from "@/lib/useNow";

export interface ResultPanelProps {
  snapshot: GameSnapshot;
  lobby: LobbyView | null;
  viewer: Seat;
}

const BOMB_FAN = MY_3P_KL_V1.scoring.bombFan;

export function ResultPanel({ snapshot, lobby, viewer }: ResultPanelProps) {
  const game = snapshot.game;
  const result = game.result;
  const now = useServerNow(250);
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
  const isViewerWinner = result.outcome === "WIN" && result.winnerSeat === viewer;
  const settlements = handSettlements(game);
  const winner = game.matchComplete ? matchWinner(game.matchScores) : null;
  const winningHand: TileKind[] =
    result.outcome === "WIN"
      ? result.winningHand && result.winningHand.length > 0
        ? result.winningHand
        : isViewerWinner
          ? sortedHand(game, viewer)
          : []
      : [];

  function handleNextHand() {
    if (sendNextHand()) setNextVote(game.handNumber);
  }

  function handleRematch() {
    if (sendRematch()) setRematchVote(true);
  }

  return (
    <section
      className="mx-auto w-full max-w-2xl px-2 pb-2 sm:px-4"
      style={{ paddingBottom: "calc(0.5rem + var(--safe-bottom))" }}
      aria-label="Hand result"
    >
      <div className="result-in rounded-2xl border border-line bg-surface p-4 text-ink">
        <div className="flex items-start justify-between gap-3">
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
        </div>

        {result.outcome === "WIN" && result.winnerSeat !== undefined ? (
          <div className="mt-3 rounded-xl bg-paper px-3 py-2 text-sm">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <span>
                Winner: <strong className="font-semibold">{name(result.winnerSeat)}</strong>
              </span>
              <span className="tabular-nums">
                Raw {result.rawFan ?? 0} fan · paid cap {lobby?.ruleset.maximumPaidFan ?? MY_3P_KL_V1.maximumPaidFan}
              </span>
            </div>
            {result.fanItems.length > 0 || result.bombs.length > 0 ? (
              <ul className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
                {result.fanItems.map((item, index) => (
                  <li key={`${item.code}-${index}`} className="flex items-baseline justify-between gap-2 text-[13px]">
                    <span>{item.label}</span>
                    <span className="tabular-nums font-semibold">+{item.fan}</span>
                  </li>
                ))}
                {result.bombs.map((bomb, index) => (
                  <li key={`bomb-${index}`} className="flex items-baseline justify-between gap-2 text-[13px]">
                    <span>Bomb · {bomb}</span>
                    <span className="tabular-nums font-semibold">+{BOMB_FAN}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {winningHand.length > 0 ? (
          <div className="scroll-quiet mt-3 flex items-end gap-1 overflow-x-auto pb-1" aria-label="Winning hand">
            {winningHand.map((tile, index) => (
              <TileFace key={`${tile}-${index}`} tile={tile} height={40} title={tileName(tile)} />
            ))}
          </div>
        ) : null}

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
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
                    <span className="flex-none tabular-nums font-semibold">{formatScore(game.matchScores[seat])}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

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
