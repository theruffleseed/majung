"use client";

import type { Seat } from "@maju-ng/shared-types";
import { relativeSeat } from "@/lib/gameText";
import type { VoiceCaption } from "@/lib/voiceCaptions";

function positionFor(rel: number): string {
  if (rel === 1) return "right-[6%] top-[21%]";
  if (rel === 2) return "left-[6%] top-[21%]";
  return "bottom-[27%] left-1/2 -translate-x-1/2";
}

/**
 * Non-blocking captions for Mandarin voice reactions. Captions are shown near
 * the reacting seat on both 3D and 2D tables and never intercept table input.
 */
export function VoiceCaptionLayer({
  captions,
  viewer,
}: {
  captions: readonly VoiceCaption[];
  viewer: Seat;
}) {
  if (captions.length === 0) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-10" aria-live="polite" aria-atomic="false">
      {captions.map((caption) => {
        const rel = relativeSeat(viewer, caption.seat);
        return (
          <span
            key={caption.id}
            data-voice-caption
            data-seat={caption.seat}
            data-placeholder={caption.placeholder ? "true" : "false"}
            title={caption.placeholder ? "Placeholder audio; intended Mandarin caption" : undefined}
            className={`bubble-pop absolute max-w-[52%] rounded-xl border border-[#3d6a61] bg-[#12201d]/95 px-2.5 py-1.5 text-center text-xs shadow-lg backdrop-blur ${positionFor(rel)}`}
          >
            <span lang="zh-Hans" className="block font-semibold leading-snug text-[#f4efe4]">
              {caption.text}
            </span>
            <span className="mt-0.5 block text-[10px] leading-tight text-[#b9c9c1]">{caption.translation}</span>
          </span>
        );
      })}
    </div>
  );
}
