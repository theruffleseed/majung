import assert from "node:assert/strict";
import React from "react";
import { describe, it } from "node:test";
import { renderToString } from "react-dom/server";
import { VOICE_MANIFEST } from "../src/lib/avatarVoice.ts";
import {
  addCaption,
  captionFromLine,
  MAX_CAPTION_MS,
  MAX_VOICE_CAPTIONS,
  MIN_CAPTION_MS,
  pruneCaptions,
} from "../src/lib/voiceCaptions.ts";
import { VoiceCaptionLayer } from "../src/components/VoiceCaptionLayer.tsx";

(globalThis as Record<string, unknown>).React = React;

const line = VOICE_MANIFEST.surprise[0]!;

describe("phase 10 voice captions", () => {
  it("builds bounded captions with Mandarin text, translation and expiry", () => {
    const caption = captionFromLine(line, 1, "cue-1", 1000);
    assert.equal(caption.seat, 1);
    assert.equal(caption.text, "诶？！我的牌！");
    assert.equal(caption.translation, "Eh?! My tile!");
    assert.equal(caption.placeholder, true);
    assert.ok(caption.expiresAt >= 1000 + MIN_CAPTION_MS);
    assert.ok(caption.expiresAt <= 1000 + MAX_CAPTION_MS);

    let list = addCaption([], caption, 1000);
    list = addCaption(list, captionFromLine(VOICE_MANIFEST.laugh[0]!, 2, "cue-2", 1050), 1050);
    // A newer caption from the same seat replaces the older one.
    list = addCaption(list, captionFromLine(VOICE_MANIFEST.victory[0]!, 1, "cue-3", 1100), 1100);
    assert.equal(list.length, 2);
    assert.equal(list.find((entry) => entry.seat === 1)?.text, "胡啦！");

    // Hard cap holds even when all three seats keep reacting.
    for (let i = 0; i < 10; i++) {
      const seat = (i % 3) as 0 | 1 | 2;
      list = addCaption(list, captionFromLine(line, seat, `cap-${i}`, 1200 + i), 1200 + i);
    }
    assert.equal(list.length, MAX_VOICE_CAPTIONS);

    // Expired captions disappear.
    const expired = pruneCaptions(list, 100_000);
    assert.deepEqual(expired, []);
  });

  it("renders captions near the relative seat without intercepting input", () => {
    const captions = [
      captionFromLine(line, 1, "c1", 5000),
      captionFromLine(VOICE_MANIFEST.victory[0]!, 2, "c2", 5000),
    ];
    const html = renderToString(<VoiceCaptionLayer captions={captions} viewer={0} />)
      .replace(/<!-- -->/g, "");
    assert.match(html, /data-voice-caption-strip/);
    assert.match(html, /data-voice-caption/);
    assert.match(html, /pointer-events-none/);
    assert.match(html, /aria-live="polite"/);
    assert.match(html, /min-h-\[30px\]/);
    assert.equal(html.includes("absolute"), false, "caption strip must not overlay the table/avatars");
    assert.match(html, /lang="zh-Hans"/);
    assert.match(html, /诶？！我的牌！/);
    assert.match(html, /Eh\?! My tile!/);
    assert.match(html, /胡啦！/);
    assert.match(html, /Mahjong!/);
    assert.match(html, /data-seat="1"/);
    assert.match(html, /data-seat="2"/);
    assert.match(html, /data-placeholder="true"/);

    // Empty captions still render the reserved strip so the table does not jump.
    const empty = renderToString(<VoiceCaptionLayer captions={[]} viewer={0} />);
    assert.match(empty, /data-voice-caption-strip/);
    assert.equal(empty.includes("data-voice-caption="), false);
  });
});
