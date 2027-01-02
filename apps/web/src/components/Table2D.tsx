"use client";

import type { ClientGameState, LobbyView, Seat, TileKind } from "@maju-ng/shared-types";
import { TileFace, tileName } from "@maju-ng/ui";
import { windLabel } from "@/lib/gameText";
import { AvatarPreview } from "./AvatarPreview";

type Player = ClientGameState["players"][number];

export interface Table2DProps {
  game: ClientGameState;
  lobby: LobbyView | null;
  viewer: Seat;
  /** Optional explicit seat labels (used by Solo Test Mode where there is no lobby). */
  labels?: [string, string, string];
}

function meldLabel(type: string): string {
  switch (type) {
    case "CHOW":
      return "Chow";
    case "PONG":
      return "Pong";
    case "KONG":
      return "Kong";
    default:
      return type;
  }
}

function SeatChip({
  seat,
  lobby,
  player,
  viewer,
  game,
  labels,
  compact = false,
}: {
  seat: Seat;
  lobby: LobbyView | null;
  player: Player;
  viewer: Seat;
  game: ClientGameState;
  labels?: [string, string, string];
  compact?: boolean;
}) {
  const member = lobby?.seats?.[seat] ?? null;
  const active = game.phase === "AWAITING_DISCARD" && game.turnSeat === seat;
  const inClaim = game.phase === "CLAIM_WINDOW" && game.claimWindow?.discarder === seat;
  const isWinner = game.phase === "ROUND_COMPLETED" && game.result?.outcome === "WIN" && game.result.winnerSeat === seat;
  return (
    <div
      className={`flex min-w-0 items-center gap-1.5 rounded-lg px-1.5 py-1 ${
        active ? "bg-[#c9a227]/20" : ""
      }`}
    >
      <AvatarPreview avatar={member?.avatar ?? { body: "average", skin: "tan", hairStyle: "short", hairColor: "jet", topColor: "teal", bottomColor: "charcoal", accentColor: "gold", accessory: "none", hat: "none" }} height={compact ? 34 : 38} muted={member ? !member.connected : false} />
      <div className="min-w-0 flex-1 leading-tight">
        <div className="flex items-center gap-1">
          <span className="truncate text-[11px] font-semibold">
            {labels?.[seat] ?? member?.name ?? `Seat ${seat + 1}`}
            {seat === viewer ? " (you)" : ""}
          </span>
          {isWinner ? <span className="text-[10px] font-semibold text-[#e6c85a]">Win</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-1 text-[10px] text-[#b9c2b8]">
          <span>{windLabel(player.seatWind)}</span>
          {player.isDealer ? <span className="rounded bg-[#c9a227] px-1 text-[9px] font-bold text-[#1c2320]">Dealer</span> : null}
          <span className="tabular-nums">{player.handCount} tiles</span>
          {active ? <span className="font-semibold text-[#e6c85a]">Turn</span> : null}
          {inClaim ? <span>Discarded</span> : null}
          {!player.connected ? <span>Offline</span> : null}
        </div>
      </div>
    </div>
  );
}

function TileWrap({
  tile,
  height,
  highlight = false,
  faceDown = false,
}: {
  tile: TileKind;
  height: number;
  highlight?: boolean;
  faceDown?: boolean;
}) {
  return (
    <span
      className={`inline-flex flex-none rounded-[4px] ${highlight ? "outline outline-2 outline-offset-0 outline-[#e6c85a]" : ""}`}
      title={faceDown ? "Face-down tile" : tileName(tile)}
    >
      <TileFace tile={tile} height={height} faceDown={faceDown} />
    </span>
  );
}

function PublicZone({
  player,
  lastDiscard,
  tileHeight,
}: {
  player: Player;
  lastDiscard: boolean;
  tileHeight: number;
}) {
  const bonuses = [...player.bonuses, ...player.offeredFei];
  return (
    <div className="scroll-quiet flex min-h-0 flex-col gap-1 overflow-y-auto">
      {player.discards.length > 0 ? (
        <div className="flex flex-wrap gap-[3px]" aria-label="Discards">
          {player.discards.map((tile, index) => (
            <TileWrap
              key={`${tile}-${index}`}
              tile={tile}
              height={tileHeight}
              highlight={lastDiscard && index === player.discards.length - 1}
            />
          ))}
        </div>
      ) : (
        <span className="text-[10px] text-[#7f9a92]">No discards yet</span>
      )}
      {player.melds.length > 0 ? (
        <div className="flex flex-col gap-0.5">
          {player.melds.map((meld) => (
            <div key={meld.id} className="flex items-end gap-[2px]" title={`${meldLabel(meld.type)}${meld.feiSlots ? ` with ${meld.feiSlots} Fei` : ""}`}>
              <span className="w-7 flex-none pb-0.5 text-[8px] font-semibold uppercase tracking-wide text-[#b9c2b8]">
                {meldLabel(meld.type)}
              </span>
              <span className="flex flex-wrap gap-[2px]">
                {meld.tiles.map((tile, index) => (
                  <TileWrap key={index} tile={tile} height={tileHeight - 4} />
                ))}
              </span>
            </div>
          ))}
        </div>
      ) : null}
      {bonuses.length > 0 ? (
        <div className="flex flex-wrap items-center gap-[2px]" title="Bonus tiles and offered Fei">
          <span className="flex-none pr-0.5 text-[8px] font-semibold uppercase tracking-wide text-[#b9c2b8]">Bonus</span>
          {bonuses.map((tile, index) => (
            <TileWrap key={index} tile={tile} height={Math.max(18, tileHeight - 8)} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function Table2D({ game, lobby, viewer, labels }: Table2DProps) {
  const prevSeat = ((viewer + 2) % 3) as Seat;
  const nextSeat = ((viewer + 1) % 3) as Seat;
  const prev = game.players[prevSeat];
  const next = game.players[nextSeat];
  const self = game.players[viewer];
  if (!prev || !next || !self) return null;

  const lastAssigned =
    game.phase === "CLAIM_WINDOW" || game.phase === "AWAITING_DISCARD" ? game.lastDiscard : undefined;
  const discardSeat = lastAssigned?.seat;

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-[#2e443f] bg-[#16443e] p-2 text-paper">
      <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] gap-1.5">
        <div className="min-w-0 overflow-hidden">
          <SeatChip seat={prevSeat} lobby={lobby} player={prev} viewer={viewer} game={game} labels={labels} compact />
        </div>

        <div className="flex flex-col items-center justify-center gap-0.5 rounded-xl bg-[#12201d]/55 px-1 py-1 text-center">
          <div className="text-[10px] uppercase tracking-wide text-[#9fb2aa]">
            {game.roundWind} round · hand {game.handNumber}
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-xl font-semibold tabular-nums leading-none">{game.wallRemaining}</span>
            <span className="text-[10px] text-[#9fb2aa]">in wall</span>
          </div>
          {lastAssigned ? (
            <div className="mt-1 flex flex-col items-center">
              <TileWrap tile={lastAssigned.tile} height={36} highlight />
              <span className="mt-0.5 text-[9px] text-[#9fb2aa]">
                {lastAssigned.seat === viewer ? "Your" : `${labels?.[lastAssigned.seat] ?? lobby?.seats?.[lastAssigned.seat]?.name ?? "Seat"}’s`} discard
              </span>
            </div>
          ) : null}
        </div>

        <div className="min-w-0 overflow-hidden">
          <SeatChip seat={nextSeat} lobby={lobby} player={next} viewer={viewer} game={game} labels={labels} compact />
        </div>

        <div className="min-h-0 min-w-0">
          <PublicZone player={prev} lastDiscard={discardSeat === prevSeat} tileHeight={25} />
        </div>

        <div className="min-h-0 min-w-0" aria-hidden="true" />

        <div className="min-h-0 min-w-0">
          <PublicZone player={next} lastDiscard={discardSeat === nextSeat} tileHeight={25} />
        </div>

        <div className="col-span-3 flex min-h-0 items-start gap-2 rounded-xl bg-[#12201d]/35 p-1.5">
          <div className="w-[36%] flex-none sm:w-[28%]">
            <SeatChip seat={viewer} lobby={lobby} player={self} viewer={viewer} game={game} labels={labels} compact />
          </div>
          <div className="min-w-0 flex-1">
            <PublicZone player={self} lastDiscard={discardSeat === viewer} tileHeight={28} />
          </div>
        </div>
      </div>
    </div>
  );
}
