import type { Seat } from "@maju-ng/shared-types";
import type { VoiceLine } from "./avatarVoice";

export interface VoiceCaption {
  id: string;
  seat: Seat;
  /** Intended Mandarin line text. */
  text: string;
  translation: string;
  placeholder: boolean;
  expiresAt: number;
}

export const MAX_VOICE_CAPTIONS = 3;
export const MIN_CAPTION_MS = 1800;
export const MAX_CAPTION_MS = 3400;

/** Build a transient caption from a played/selected voice line. */
export function captionFromLine(line: VoiceLine, seat: Seat, id: string, now: number): VoiceCaption {
  const durationMs = Math.max(MIN_CAPTION_MS, Math.min(MAX_CAPTION_MS, line.durationMs + 1200));
  return {
    id,
    seat,
    text: line.text,
    translation: line.translation,
    placeholder: line.placeholder,
    expiresAt: now + durationMs,
  };
}

/** Expire old captions, replace an earlier caption from the same seat and keep the list bounded. */
export function pruneCaptions(
  captions: readonly VoiceCaption[],
  now: number,
  max = MAX_VOICE_CAPTIONS,
): VoiceCaption[] {
  const fresh = captions.filter((caption) => caption.expiresAt > now);
  const seenSeats = new Set<Seat>();
  const deduped: VoiceCaption[] = [];
  for (let index = fresh.length - 1; index >= 0; index--) {
    const caption = fresh[index]!;
    if (seenSeats.has(caption.seat)) continue;
    seenSeats.add(caption.seat);
    deduped.unshift(caption);
  }
  return deduped.slice(-Math.max(1, max));
}

/** Add/replace a caption in a pure reducer-friendly way. */
export function addCaption(
  captions: readonly VoiceCaption[],
  caption: VoiceCaption,
  now: number,
): VoiceCaption[] {
  return pruneCaptions([...captions, caption], now);
}
