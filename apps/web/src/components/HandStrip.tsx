"use client";

import { useEffect, useState } from "react";
import type { TileKind } from "@maju-ng/shared-types";
import { TileFace, tileName } from "@maju-ng/ui";
import { playHaptic } from "@/lib/haptics";
import { playSound } from "@/lib/sound";

export interface HandStripProps {
  tiles: TileKind[];
  canDiscard: boolean;
  forbidden: TileKind[];
  onDiscard: (tile: TileKind) => void;
}

/**
 * The local player's concealed hand. Tiles are sorted and scroll horizontally.
 * Tap once to lift a tile, then tap it again to discard.
 */
export function HandStrip({ tiles, canDiscard, forbidden, onDiscard }: HandStripProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const handKey = tiles.join("|");

  useEffect(() => {
    setSelected(null);
  }, [handKey, canDiscard]);

  function handleTile(index: number, tile: TileKind) {
    if (!canDiscard || forbidden.includes(tile)) return;
    if (selected === index) {
      setSelected(null);
      playSound("discard");
      playHaptic("discard");
      onDiscard(tile);
    } else {
      setSelected(index);
      playSound("select");
      playHaptic("select");
    }
  }

  return (
    <div className="w-full">
      <div
        className="scroll-quiet flex items-end gap-[3px] overflow-x-auto px-3 pb-2 pt-3 sm:justify-center"
        style={{ paddingBottom: "calc(0.5rem + var(--safe-bottom))" }}
        role="group"
        aria-label="Your hand"
      >
        {tiles.map((tile, index) => {
          const blocked = !canDiscard || forbidden.includes(tile);
          return (
            <button
              key={`${tile}-${index}`}
              type="button"
              className="flex-none rounded-[6px] border-0 bg-transparent p-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e6c85a] disabled:cursor-default"
              onClick={() => handleTile(index, tile)}
              disabled={blocked}
              aria-label={canDiscard ? `${tileName(tile)}${selected === index ? ", selected. Tap again to discard" : ""}` : tileName(tile)}
              aria-pressed={canDiscard ? selected === index : undefined}
              title={canDiscard ? `${tileName(tile)} — tap twice to discard` : tileName(tile)}
            >
              <TileFace
                tile={tile}
                height={58}
                selected={selected === index}
                dimmed={blocked || (selected !== null && selected !== index)}
                style={{ opacity: blocked ? 0.86 : selected !== null && selected !== index ? 0.78 : 1 }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
