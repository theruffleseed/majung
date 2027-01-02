"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { SEAT_LABELS } from "@maju-ng/avatar-system";
import {
  NEXT_HAND_MAX_SECONDS,
  NEXT_HAND_MIN_SECONDS,
  TURN_SECOND_OPTIONS,
  sanitizeName,
  type LobbyView,
  type Seat,
} from "@maju-ng/shared-types";
import { copyText } from "@/lib/clipboard";
import { sendProfile, sendReady, sendSettings, sendStartMatch } from "@/lib/connection";
import { canHostStart, inviteText } from "@/lib/gameText";
import { clampNextHandSeconds } from "@/lib/storage";
import { useGameStore } from "@/lib/store";
import { useUiStore } from "@/lib/uiStore";
import { AvatarPreview } from "./AvatarPreview";

export interface LobbyProps {
  room: LobbyView;
  seat: Seat;
  isHost: boolean;
}

export function Lobby({ room, seat, isHost }: LobbyProps) {
  const playerId = useGameStore((state) => state.playerId);
  const profile = useGameStore((state) => state.profile);
  const setName = useGameStore((state) => state.setName);
  const openSheet = useUiStore((state) => state.openSheet);

  const [copied, setCopied] = useState<"" | "code" | "link">("");
  const [inviteUrl, setInviteUrl] = useState("");
  const [nameDraft, setNameDraft] = useState(profile.name);
  const [nextHandInput, setNextHandInput] = useState(String(room.settings.nextHandSeconds));
  const copyTimer = useRef<number | null>(null);

  useEffect(() => {
    setInviteUrl(`${window.location.origin}/join?code=${room.code}`);
  }, [room.code]);

  useEffect(() => {
    setNameDraft(profile.name);
  }, [profile.name]);

  useEffect(() => {
    setNextHandInput(String(room.settings.nextHandSeconds));
  }, [room.settings.nextHandSeconds]);

  useEffect(
    () => () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  const own = room.seats[seat];
  const ready = own?.ready ?? false;
  const startCheck = canHostStart(room);
  const trimmedName = nameDraft.trim();
  const nameChanged = trimmedName.length > 0 && sanitizeName(trimmedName) !== profile.name;

  async function copy(kind: "code" | "link") {
    const value = kind === "code" ? room.code : inviteUrl || room.code;
    if (await copyText(value)) {
      setCopied(kind);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(""), 1600);
    }
  }

  function saveName(event: FormEvent) {
    event.preventDefault();
    if (!nameChanged) return;
    const clean = sanitizeName(trimmedName);
    setName(clean);
    sendProfile({ name: clean, avatar: profile.avatar });
    setNameDraft(clean);
  }

  function commitNextHand() {
    const value = clampNextHandSeconds(nextHandInput);
    setNextHandInput(String(value));
    if (isHost && value !== room.settings.nextHandSeconds) {
      sendSettings({ nextHandSeconds: value });
    }
  }

  const shareText = inviteText(room.code, inviteUrl || `room code ${room.code}`);
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  return (
    <main className="scroll-quiet mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-4 pb-12 pt-2">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm text-[#9fb2aa]">Room code</p>
          <div className="mt-1 flex items-center gap-2">
            <span className="font-mono text-3xl font-semibold tracking-[0.2em] text-paper sm:text-4xl">{room.code}</span>
            <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => copy("code")}>
              {copied === "code" ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="mt-2 text-sm text-[#9fb2aa]">
            {room.ruleset.name} · {room.ruleset.minimumFan} fan to win · paid cap {room.ruleset.maximumPaidFan}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 sm:flex-col">
          <a className="btn btn-outline-dark btn-sm" href={whatsappHref} target="_blank" rel="noreferrer">
            Share on WhatsApp
          </a>
          <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => copy("link")}>
            {copied === "link" ? "Link copied" : "Copy invite link"}
          </button>
        </div>
      </section>

      <section className="mt-6 grid gap-3 sm:grid-cols-3" aria-label="Seats">
        {room.seats.map((member, index) => {
          const seatIndex = index as Seat;
          if (!member) {
            return (
              <article
                key={seatIndex}
                className="flex min-h-52 flex-col items-center justify-center rounded-2xl border border-dashed border-[#2e443f] p-4 text-center"
              >
                <span className="text-xs font-medium uppercase tracking-wide text-[#7f9a92]">
                  {SEAT_LABELS[seatIndex]}
                </span>
                <span className="mt-2 text-[15px] text-[#b9c2b8]">Open seat</span>
                <span className="mt-1 text-xs text-[#7f9a92]">Share the code to fill it</span>
              </article>
            );
          }

          const isOwn = member.playerId === playerId;
          return (
            <article
              key={seatIndex}
              className={`flex flex-col rounded-2xl border p-3 ${
                isOwn ? "border-[#c9a227] bg-[#182a26]" : "border-[#2e443f] bg-[#182a26]"
              }`}
              aria-label={`${SEAT_LABELS[seatIndex]} ${member.name}`}
            >
              <div className="flex items-center justify-between text-xs text-[#9fb2aa]">
                <span className="font-medium uppercase tracking-wide">{SEAT_LABELS[seatIndex]}</span>
                {member.playerId === room.hostPlayerId ? (
                  <span className="rounded bg-[#c9a227] px-1.5 py-0.5 text-[10px] font-semibold text-[#1c2320]">Host</span>
                ) : null}
              </div>
              <div className="mt-2 flex justify-center">
                <AvatarPreview avatar={member.avatar} height={104} muted={!member.connected} />
              </div>
              <div className="mt-2 text-center">
                <div className="truncate text-[15px] font-semibold text-paper">{member.name}</div>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-[#b9c2b8]">
                  {isOwn ? <span>You</span> : null}
                  {member.connected ? null : <span className="text-[#e6a29b]">Offline</span>}
                  {member.playerId === room.hostPlayerId ? (
                    <span>Ready to start</span>
                  ) : member.ready ? (
                    <span className="text-[#8fd0b8]">Ready</span>
                  ) : (
                    <span>Not ready</span>
                  )}
                </div>
              </div>

              {isOwn ? (
                <div className="mt-3 space-y-2">
                  <form onSubmit={saveName} className="flex gap-1.5">
                    <input
                      className="field !min-h-9 min-w-0 flex-1 !px-2 text-sm"
                      value={nameDraft}
                      onChange={(event) => setNameDraft(event.target.value)}
                      maxLength={16}
                      aria-label="Display name"
                      autoComplete="nickname"
                    />
                    {nameChanged ? (
                      <button type="submit" className="btn btn-outline-dark btn-sm">
                        Save
                      </button>
                    ) : null}
                  </form>
                  <button
                    type="button"
                    className="btn btn-ghost-dark btn-sm w-full"
                    onClick={() => openSheet("avatar")}
                  >
                    Character Studio
                  </button>
                </div>
              ) : null}
            </article>
          );
        })}
      </section>

      <section className="mt-6 rounded-2xl border border-[#2e443f] bg-[#182a26] p-4" aria-labelledby="table-settings">
        <h2 id="table-settings" className="text-base font-semibold text-paper">
          Table settings
        </h2>
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-4">
          <div>
            <div className="text-sm text-[#b9c2b8]">Turn timer</div>
            <div className="mt-1.5 flex gap-2" role="group" aria-label="Turn timer">
              {TURN_SECOND_OPTIONS.map((seconds) => (
                <button
                  key={seconds}
                  type="button"
                  className="chip !bg-[#12201d] !text-paper"
                  aria-pressed={room.settings.turnSeconds === seconds}
                  disabled={!isHost}
                  onClick={() => sendSettings({ turnSeconds: seconds })}
                >
                  {seconds}s
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="text-sm text-[#b9c2b8]">Delay between hands (seconds)</span>
            <input
              type="number"
              className="field mt-1.5 !min-h-9 !w-24"
              min={NEXT_HAND_MIN_SECONDS}
              max={NEXT_HAND_MAX_SECONDS}
              value={nextHandInput}
              disabled={!isHost}
              onChange={(event) => setNextHandInput(event.target.value)}
              onBlur={commitNextHand}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  commitNextHand();
                  (event.target as HTMLInputElement).blur();
                }
              }}
              aria-label="Delay between hands in seconds"
            />
          </label>
        </div>
        {!isHost ? <p className="mt-3 text-sm text-[#9fb2aa]">The host can change the table settings.</p> : null}
      </section>

      <section className="mt-6 flex flex-wrap items-center justify-between gap-3">
        {isHost ? (
          <>
            <p className="text-sm text-[#b9c2b8]">
              {startCheck.ok ? "All three players are ready." : startCheck.reason}
            </p>
            <button
              type="button"
              className="btn btn-dark"
              disabled={!startCheck.ok}
              onClick={() => sendStartMatch()}
            >
              Start match
            </button>
          </>
        ) : (
          <>
            <p className="text-sm text-[#b9c2b8]">
              {ready ? "You are ready. The host starts when everyone is set." : "Mark yourself ready when you are set."}
            </p>
            <button
              type="button"
              className={`btn ${ready ? "btn-outline-dark" : "btn-dark"}`}
              onClick={() => sendReady(!ready)}
            >
              {ready ? "Cancel ready" : "Ready up"}
            </button>
          </>
        )}
      </section>

      <div className="mt-6">
        <button type="button" className="btn btn-ghost-dark btn-sm -ml-2" onClick={() => openSheet("rules")}>
          How to play
        </button>
      </div>
    </main>
  );
}
