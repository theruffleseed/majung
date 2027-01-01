"use client";

import { useEffect, useRef, useState } from "react";
import { REACTIONS, type ReactionMessage, type Seat } from "@maju-ng/shared-types";
import { relativeSeat } from "@/lib/gameText";

interface VisibleReaction extends ReactionMessage {
  key: string;
}

const TONE_CLASS: Record<string, string> = {
  gold: "bg-[#e6c85a] text-[#1c2320]",
  green: "bg-[#2e8b6f] text-paper",
  red: "bg-[#b3261e] text-paper",
  orange: "bg-[#c05a44] text-paper",
  blue: "bg-[#3b5a86] text-paper",
  slate: "bg-[#46505a] text-paper",
};

function positionFor(rel: number): string {
  if (rel === 1) return "right-[7%] top-[34%]";
  if (rel === 2) return "left-[7%] top-[34%]";
  return "bottom-[18%] left-1/2 -translate-x-1/2";
}

/** Short-lived speech bubbles near the reacting seat's side of the table. */
export function ReactionLayer({ reactions, viewer }: { reactions: ReactionMessage[]; viewer: Seat }) {
  const [visible, setVisible] = useState<VisibleReaction[]>([]);
  const seen = useRef<Set<string>>(new Set());
  const timers = useRef<number[]>([]);

  useEffect(() => {
    if (reactions.length === 0) return;
    // Only consider the newest batch of messages that we have not shown yet.
    const fresh = reactions.filter((reaction) => {
      const key = `${reaction.playerId}-${reaction.ts}-${reaction.id}`;
      if (seen.current.has(key)) return false;
      seen.current.add(key);
      return true;
    });
    if (fresh.length === 0) return;
    const now = Date.now();
    const recent = fresh.filter((r) => now - r.ts < 4000);
    if (recent.length === 0) return;
    setVisible((current) => [
      ...current,
      ...recent.map((reaction) => ({
        ...reaction,
        key: `${reaction.playerId}-${reaction.ts}-${reaction.id}`,
      })),
    ]);
    const timer = window.setTimeout(
      () => {
        const keys = new Set(recent.map((r) => `${r.playerId}-${r.ts}-${r.id}`));
        setVisible((current) => current.filter((item) => !keys.has(item.key)));
      },
      2600,
    );
    timers.current.push(timer);
    // Keep the seen set bounded.
    if (seen.current.size > 200) {
      seen.current = new Set(Array.from(seen.current).slice(-100));
    }
  }, [reactions]);

  useEffect(
    () => () => {
      for (const timer of timers.current) window.clearTimeout(timer);
    },
    [],
  );

  if (visible.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-20" aria-hidden="true">
      {visible.map((reaction) => {
        const tone = REACTIONS.find((entry) => entry.id === reaction.id)?.tone ?? "slate";
        const rel = relativeSeat(viewer, reaction.seat);
        return (
          <span
            key={reaction.key}
            className={`bubble-pop absolute rounded-full px-3 py-1 text-sm font-semibold shadow ${
              TONE_CLASS[tone] ?? TONE_CLASS.slate
            } ${positionFor(rel)}`}
          >
            {reaction.label}
          </span>
        );
      })}
    </div>
  );
}
