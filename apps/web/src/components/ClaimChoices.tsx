"use client";

import type { ClaimOption, ClaimResponse, TileKind } from "@maju-ng/shared-types";
import { TileFace, tileName } from "@maju-ng/ui";

export function TileStrip({ tiles, height = 24 }: { tiles: TileKind[]; height?: number }) {
  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-0.5">
      {tiles.map((tile, index) => (
        <TileFace key={`${tile}-${index}`} tile={tile} height={height} />
      ))}
    </span>
  );
}

const CHOICE_CLASS =
  "btn btn-outline-dark btn-sm flex-col gap-1 !min-h-0 py-1.5 text-center leading-tight";
const WIN_CLASS =
  "btn btn-dark btn-sm flex-col gap-1 !min-h-0 py-1.5 text-center leading-tight";

/**
 * Renders only the claim choices supplied by the sanitized server snapshot.
 * This component never recomputes legality, priority or scoring.
 */
export function ClaimChoices({
  option,
  claimedTile,
  onResponse,
  disabled = false,
}: {
  option: ClaimOption;
  claimedTile: TileKind;
  onResponse: (response: ClaimResponse) => void;
  disabled?: boolean;
}) {
  const pong = option.pong ?? [];
  const chow = option.chow ?? [];
  return (
    <div className="flex w-full flex-wrap items-center justify-center gap-2" role="group" aria-label="Claim options">
      {option.canWin ? (
        <button
          type="button"
          data-claim="win"
          className={WIN_CLASS}
          disabled={disabled}
          onClick={() => onResponse({ type: "WIN" })}
        >
          <span>Win{option.winPreview ? ` · ${option.winPreview.paidFan} fan` : ""}</span>
          {option.winPreview?.winningHand?.length ? (
            <TileStrip tiles={option.winPreview.winningHand} height={20} />
          ) : null}
        </button>
      ) : null}
      {option.kong ? (
        <button
          type="button"
          data-claim="kong"
          className={CHOICE_CLASS}
          disabled={disabled}
          onClick={() => onResponse({ type: "KONG" })}
        >
          <TileStrip tiles={[claimedTile]} height={20} />
          <span>Kong</span>
        </button>
      ) : null}
      {pong.map((entry, index) => (
        <button
          key={`pong-${entry.feiSlots}-${index}`}
          type="button"
          data-claim={`pong-${index}`}
          className={CHOICE_CLASS}
          disabled={disabled}
          onClick={() => onResponse({ type: "PONG", feiSlots: entry.feiSlots })}
        >
          <TileStrip tiles={[claimedTile, ...entry.fromHand]} height={22} />
          <span>
            Pong{entry.feiSlots > 0 ? ` · ${entry.feiSlots} Fei` : ""}
          </span>
        </button>
      ))}
      {chow.map((entry, index) => (
        <button
          key={`chow-${entry.sequenceStart}-${entry.feiSlots}-${entry.representKind ?? ""}-${index}`}
          type="button"
          data-claim={`chow-${index}`}
          className={CHOICE_CLASS}
          disabled={disabled}
          onClick={() =>
            onResponse({
              type: "CHOW",
              sequenceStart: entry.sequenceStart,
              feiSlots: entry.feiSlots,
              representKind: entry.representKind,
            })
          }
        >
          <TileStrip tiles={entry.tiles} height={22} />
          <span>
            Chow {entry.sequenceStart}-{entry.sequenceStart + 1}-{entry.sequenceStart + 2}
            {entry.feiSlots > 0 ? ` · ${entry.feiSlots} Fei` : ""}
          </span>
          {entry.feiSlots === 1 && entry.representKind ? (
            <span className="text-[10px] text-[#c6d4ce]">Fei as {tileName(entry.representKind)}</span>
          ) : null}
        </button>
      ))}
      <button
        type="button"
        data-claim="pass"
        className="btn btn-ghost-dark btn-sm"
        disabled={disabled}
        onClick={() => onResponse({ type: "PASS" })}
      >
        Pass
      </button>
    </div>
  );
}

export function RobberyChoices({
  canWin,
  onResponse,
  disabled = false,
}: {
  canWin: boolean;
  onResponse: (response: { type: "WIN" | "PASS" }) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Robbery options">
      {canWin ? (
        <button
          type="button"
          data-claim="rob-win"
          className="btn btn-dark btn-sm"
          disabled={disabled}
          onClick={() => onResponse({ type: "WIN" })}
        >
          Rob Kong
        </button>
      ) : null}
      <button
        type="button"
        data-claim="rob-pass"
        className="btn btn-outline-dark btn-sm"
        disabled={disabled}
        onClick={() => onResponse({ type: "PASS" })}
      >
        Pass
      </button>
    </div>
  );
}
