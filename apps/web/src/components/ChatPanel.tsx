"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  CHAT_MAX_LENGTH,
  QUICK_CHAT,
  REACTIONS,
  type ChatMessage,
  type ReactionId,
} from "@maju-ng/shared-types";
import { sendChat, sendReaction } from "@/lib/connection";
import { useGameStore } from "@/lib/store";
import { sheetOpen, useUiStore } from "@/lib/uiStore";
import { Sheet } from "./Sheet";

const QUICK_LABEL = new Map<string, string>(QUICK_CHAT.map((quick) => [quick.id, quick.text]));

function messageLine(message: ChatMessage): { who: string; text: string; system: boolean } {
  if (message.kind === "system") return { who: "", text: message.text, system: true };
  if (message.kind === "quick") {
    return { who: message.name ?? "Player", text: QUICK_LABEL.get(message.text) ?? message.text, system: false };
  }
  return { who: message.name ?? "Player", text: message.text, system: false };
}

export function ChatPanel() {
  const open = useUiStore((state) => sheetOpen(state.sheet, "chat"));
  const closeSheet = useUiStore((state) => state.closeSheet);
  const chats = useGameStore((state) => state.chats);
  const [text, setText] = useState("");
  const [emoteCooldown, setEmoteCooldown] = useState(false);
  const emoteTimerRef = useRef<number | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const node = logRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [open, chats.length]);

  function submitText(event: FormEvent) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    if (sendChat("text", { text: trimmed })) setText("");
  }

  useEffect(
    () => () => {
      if (emoteTimerRef.current !== null) window.clearTimeout(emoteTimerRef.current);
    },
    [],
  );

  function react(id: ReactionId) {
    if (emoteCooldown) return;
    if (!sendReaction(id)) return;
    setEmoteCooldown(true);
    emoteTimerRef.current = window.setTimeout(() => {
      emoteTimerRef.current = null;
      setEmoteCooldown(false);
    }, 1200);
  }

  return (
    <Sheet open={open} title="Chat" onClose={closeSheet}>
      <section className="mt-1">
        <h3 className="text-sm font-semibold text-muted">Quick messages</h3>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {QUICK_CHAT.map((quick) => (
            <button
              key={quick.id}
              type="button"
              className="btn btn-secondary btn-sm justify-start"
              onClick={() => sendChat("quick", { quickId: quick.id })}
            >
              {quick.text}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-5">
        <h3 className="text-sm font-semibold text-muted">Avatar reactions</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Every player sees the emote and hears the Mandarin voice cue. Reactions never block your turn controls.
        </p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {REACTIONS.map((reaction) => (
            <button
              key={reaction.id}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => react(reaction.id)}
              disabled={emoteCooldown}
            >
              {reaction.label}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-5">
        <h3 className="text-sm font-semibold text-muted">Recent messages</h3>
        <div
          ref={logRef}
          className="scroll-quiet mt-2 max-h-64 min-h-24 overflow-y-auto rounded-xl border border-line bg-paper px-3 py-2"
          aria-live="polite"
        >
          {chats.length === 0 ? (
            <p className="text-sm text-muted">No messages yet.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {chats.slice(-60).map((message) => {
                const line = messageLine(message);
                return (
                  <li key={message.id} className={line.system ? "text-center text-xs text-muted" : ""}>
                    {line.system ? (
                      line.text
                    ) : (
                      <>
                        <span className="font-semibold">{line.who}: </span>
                        <span className="break-words">{line.text}</span>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <form className="mt-2 flex gap-2" onSubmit={submitText}>
          <input
            className="field min-w-0 flex-1"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Message"
            maxLength={CHAT_MAX_LENGTH}
            aria-label="Chat message"
            autoComplete="off"
          />
          <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
            Send
          </button>
        </form>
      </section>
    </Sheet>
  );
}
