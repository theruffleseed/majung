"use client";

import type { Seat } from "@maju-ng/shared-types";
import type { VoiceCaption } from "@/lib/voiceCaptions";

/**
 * Reserved caption strip for Mandarin voice reactions. It lives between the
 * HUD and the table canvas so captions never cover avatars, tiles or controls.
 * The strip is non-interactive and announces politely.
 */
export function VoiceCaptionLayer({
  captions,
}: {
  captions: readonly VoiceCaption[];
  viewer?: Seat;
}) {
  return (
    <div
      className="pointer-events-none flex min-h-[30px] flex-none flex-wrap items-center justify-center gap-1.5 px-3 pb-1 text-center"
      data-voice-caption-strip
      aria-live="polite"
      aria-atomic="false"
    >
      {captions.map((caption) => (
        <span
          key={caption.id}
          data-voice-caption
          data-seat={caption.seat}
          data-placeholder={caption.placeholder ? "true" : "false"}
          title={caption.placeholder ? "Placeholder audio; intended Mandarin caption" : undefined}
          className="bubble-pop inline-flex max-w-full flex-wrap items-baseline justify-center gap-x-1 rounded-lg border border-[#2f4f48] bg-[#12201d]/90 px-2 py-0.5 text-[11px] leading-tight shadow-sm"
        >
          <span lang="zh-Hans" className="font-semibold text-[#f4efe4]">
            {caption.text}
          </span>
          <span className="text-[10px] text-[#b9c9c1]">{caption.translation}</span>
        </span>
      ))}
    </div>
  );
}
