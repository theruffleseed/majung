import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CHAT_MAX_LENGTH,
  NAME_MAX_LENGTH,
  PROTOCOL_VERSION,
  REACTIONS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  isReactionId,
  normalizeTurnSeconds,
  sanitizeChatText,
  sanitizeName,
} from "../src/index";

describe("shared protocol helpers", () => {
  it("keeps protocol constants consistent", () => {
    assert.equal(PROTOCOL_VERSION, 1);
    assert.equal(ROOM_CODE_LENGTH, 6);
    assert.equal(new Set(ROOM_CODE_ALPHABET).size, ROOM_CODE_ALPHABET.length);
    for (const ch of "0O1I") assert.equal(ROOM_CODE_ALPHABET.includes(ch), false);
  });

  it("sanitises names without dropping non-Latin scripts", () => {
    assert.equal(sanitizeName("  Siti\u0000  Nur\tbinti  "), "Siti Nur binti");
    assert.equal(sanitizeName("李明"), "李明");
    assert.equal(sanitizeName(""), "Guest");
    assert.equal(sanitizeName(42), "Guest");
    assert.equal(sanitizeName("a".repeat(60)).length, NAME_MAX_LENGTH);
  });

  it("sanitises chat and rejects empty text", () => {
    assert.equal(sanitizeChatText("  good\u0007 game  "), "good game");
    assert.equal(sanitizeChatText("   "), null);
    assert.equal(sanitizeChatText(null), null);
    assert.equal(sanitizeChatText("x".repeat(300))?.length, CHAT_MAX_LENGTH);
  });

  it("validates reactions and turn timers", () => {
    for (const r of REACTIONS) assert.equal(isReactionId(r.id), true);
    assert.equal(isReactionId("sparkle"), false);
    assert.equal(normalizeTurnSeconds(15), 15);
    assert.equal(normalizeTurnSeconds(25), 25);
    assert.equal(normalizeTurnSeconds("40"), 40);
    assert.equal(normalizeTurnSeconds(999), 60);
    assert.equal(normalizeTurnSeconds(1), 10);
    assert.equal(normalizeTurnSeconds("nope"), 25);
  });
});
