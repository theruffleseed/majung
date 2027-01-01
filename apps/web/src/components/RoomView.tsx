"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ConnectError, enterRoom, isInRoom, leaveRoom } from "@/lib/connection";
import { playSound } from "@/lib/sound";
import { loadSession } from "@/lib/storage";
import { useGameStore } from "@/lib/store";
import { useUiStore } from "@/lib/uiStore";
import { AvatarSheet } from "./AvatarSheet";
import { ChatPanel } from "./ChatPanel";
import { GameScreen } from "./GameScreen";
import { Lobby } from "./Lobby";

function BrandMark() {
  return (
    <svg width="22" height="27" viewBox="0 0 26 32" aria-hidden="true">
      <rect x="1" y="1" width="24" height="30" rx="4" fill="#f4efe4" />
      <circle cx="8" cy="9" r="2.4" fill="#1f5a52" />
      <circle cx="18" cy="9" r="2.4" fill="#1f5a52" />
      <circle cx="13" cy="16" r="2.4" fill="#1f5a52" />
      <circle cx="8" cy="23" r="2.4" fill="#1f5a52" />
      <circle cx="18" cy="23" r="2.4" fill="#1f5a52" />
    </svg>
  );
}

export function RoomView({ code: codeProp }: { code: string }) {
  const code = codeProp.toUpperCase();
  const router = useRouter();

  const hydrated = useGameStore((state) => state.hydrated);
  const status = useGameStore((state) => state.status);
  const room = useGameStore((state) => state.room);
  const seat = useGameStore((state) => state.seat);
  const isHost = useGameStore((state) => state.isHost);
  const snapshot = useGameStore((state) => state.snapshot);
  const chats = useGameStore((state) => state.chats);
  const reactions = useGameStore((state) => state.reactions);
  const openSheet = useUiStore((state) => state.openSheet);

  const [failure, setFailure] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [rejoinError, setRejoinError] = useState("");
  const [rejoining, setRejoining] = useState(false);

  // Connect (or resume) when the room page opens without a live connection.
  useEffect(() => {
    if (!hydrated) return;
    if (isInRoom(code)) return;

    const state = useGameStore.getState();
    const saved = loadSession(code);
    if (!state.profile.name.trim() && !saved) {
      router.replace(`/join?code=${code}`);
      return;
    }

    let cancelled = false;
    setFailure(null);
    setRejoinError("");
    enterRoom(code, state.profile).catch((error: unknown) => {
      if (cancelled) return;
      if (error instanceof ConnectError) setFailure(error.message);
      else setFailure("Could not reach the game server. Check your connection and try again.");
    });
    return () => {
      cancelled = true;
    };
  }, [hydrated, code, retryToken, router]);

  useEffect(() => {
    setFailure(null);
  }, [code]);

  // Close the socket when the player leaves the room page. A zero-delay guard
  // avoids leaving during React StrictMode's mount/cleanup/mount probe in dev;
  // the timer is cancelled if the component remounts straight away. In a running
  // match the saved seat is kept so the player can rejoin later.
  useEffect(() => {
    return () => {
      window.setTimeout(() => {
        if (isInRoom(code)) void leaveRoom();
      }, 0);
    };
  }, [code]);

  // Sound cues for incoming chat and reactions.
  const chatCount = chats.length;
  const reactionCount = reactions.length;
  const previousChatCount = useRef<number | null>(null);
  const previousReactionCount = useRef<number | null>(null);
  useEffect(() => {
    if (previousChatCount.current !== null && chatCount > previousChatCount.current) {
      playSound("chat");
    }
    previousChatCount.current = chatCount;
  }, [chatCount]);
  useEffect(() => {
    if (previousReactionCount.current !== null && reactionCount > previousReactionCount.current) {
      playSound("reaction");
    }
    previousReactionCount.current = reactionCount;
  }, [reactionCount]);

  async function handleLeave() {
    const current = useGameStore.getState().room;
    if (current && current.status !== "LOBBY") {
      const ok = window.confirm("Leave this match? Your seat stays open for a short while so you can return.");
      if (!ok) return;
    }
    await leaveRoom();
    router.push("/");
  }

  async function handleRejoin() {
    if (rejoining) return;
    setRejoining(true);
    setRejoinError("");
    try {
      await enterRoom(code, useGameStore.getState().profile);
    } catch (error) {
      setRejoinError(error instanceof Error ? error.message : "Could not rejoin the room.");
    } finally {
      setRejoining(false);
    }
  }

  async function handleRetry() {
    setFailure(null);
    setRetryToken((value) => value + 1);
  }

  const displayCode = room?.code ?? code;
  const showDisconnectedOverlay = status === "disconnected" && !failure;

  return (
    <div className="relative flex h-dvh min-h-0 flex-col overflow-hidden bg-[#12201d] text-paper">
      <header className="flex flex-none items-center justify-between gap-2 px-3 py-2 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="hidden sm:inline-flex">
            <BrandMark />
          </span>
          <span className="text-sm text-[#9fb2aa]">Room</span>
          <span className="font-mono text-sm font-semibold tracking-[0.18em] text-paper">{displayCode}</span>
        </div>
        <nav className="flex items-center gap-1" aria-label="Room controls">
          <button
            type="button"
            className="btn btn-ghost-dark btn-sm"
            onClick={() => openSheet("chat")}
            disabled={room === null}
          >
            Chat
          </button>
          <button type="button" className="btn btn-ghost-dark btn-sm" onClick={() => openSheet("settings")}>
            Settings
          </button>
          <button type="button" className="btn btn-ghost-dark btn-sm" onClick={() => void handleLeave()}>
            Leave
          </button>
        </nav>
      </header>

      {status === "reconnecting" ? (
        <div className="flex-none bg-[#3c3118] px-4 py-1.5 text-center text-sm text-[#f0dfae]" role="status">
          Connection lost. Reconnecting.
        </div>
      ) : null}

      {failure ? (
        <main className="flex flex-1 items-center justify-center px-5">
          <div className="w-full max-w-sm rounded-2xl border border-[#2e443f] bg-[#182a26] p-5">
            <h1 className="text-lg font-semibold">Could not enter room {code}</h1>
            <p className="mt-2 text-sm leading-relaxed text-[#b9c2b8]">{failure}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="btn btn-dark btn-sm" onClick={() => void handleRetry()}>
                Try again
              </button>
              <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => router.push("/")}>
                Home
              </button>
            </div>
          </div>
        </main>
      ) : !room || seat === null ? (
        <main className="flex flex-1 items-center justify-center px-5">
          <p className="text-sm text-[#b9c2b8]" role="status">
            Joining room {code}...
          </p>
        </main>
      ) : room.status === "LOBBY" ? (
        <Lobby room={room} seat={seat} isHost={isHost} />
      ) : snapshot ? (
        <GameScreen snapshot={snapshot} lobby={room} seat={seat} />
      ) : (
        <main className="flex flex-1 items-center justify-center px-5">
          <p className="text-sm text-[#b9c2b8]" role="status">
            Loading table...
          </p>
        </main>
      )}

      {showDisconnectedOverlay ? (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#12201d]/95 px-5">
          <div className="w-full max-w-sm rounded-2xl border border-[#2e443f] bg-[#182a26] p-5">
            <h1 className="text-lg font-semibold">Connection lost</h1>
            <p className="mt-2 text-sm leading-relaxed text-[#b9c2b8]">
              Your seat is held for a short while. Rejoin to continue where you left off.
            </p>
            {rejoinError ? (
              <p className="mt-2 text-sm text-[#e6a29b]" role="alert">
                {rejoinError}
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="btn btn-dark btn-sm" onClick={() => void handleRejoin()} disabled={rejoining}>
                {rejoining ? "Rejoining..." : "Rejoin"}
              </button>
              <button type="button" className="btn btn-outline-dark btn-sm" onClick={() => void handleLeave()}>
                Leave
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ChatPanel />
      <AvatarSheet />
    </div>
  );
}
