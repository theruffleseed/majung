"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { sanitizeName } from "@maju-ng/shared-types";
import { createRoom, enterRoom } from "@/lib/connection";
import { probeRoom } from "@/lib/api";
import { useGameStore } from "@/lib/store";
import { loadSession, normalizeRoomInput } from "@/lib/storage";
import { AvatarPreview } from "./AvatarPreview";
import { TopBar } from "./TopBar";

export interface HomeClientProps {
  initialCode?: string;
  /** True on /join: the join form is the primary action. */
  joinFirst?: boolean;
}

export function HomeClient({ initialCode = "", joinFirst = false }: HomeClientProps) {
  const router = useRouter();
  const profile = useGameStore((state) => state.profile);
  const setName = useGameStore((state) => state.setName);

  const [code, setCode] = useState(normalizeRoomInput(initialCode));
  const [nameError, setNameError] = useState("");
  const [codeError, setCodeError] = useState("");
  const [createError, setCreateError] = useState("");
  const [busy, setBusy] = useState<"create" | "join" | null>(null);

  const trimmedName = profile.name.trim();

  async function handleCreate() {
    if (busy) return;
    setCreateError("");
    if (!trimmedName) {
      setNameError("Enter a name.");
      return;
    }
    const clean = sanitizeName(trimmedName);
    setName(clean);
    setBusy("create");
    try {
      const roomCode = await createRoom({ name: clean, avatar: profile.avatar });
      router.push(`/room/${roomCode}`);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Could not create a room.");
      setBusy(null);
    }
  }

  async function handleJoin() {
    if (busy) return;
    setCodeError("");
    const normalized = normalizeRoomInput(code);
    setCode(normalized);
    if (normalized.length !== 6) {
      setCodeError("Enter the six-character room code.");
      return;
    }
    if (!trimmedName) {
      setNameError("Enter a name.");
      return;
    }
    const clean = sanitizeName(trimmedName);
    setName(clean);
    setBusy("join");

    const savedSeat = loadSession(normalized);
    const probe = await probeRoom(normalized);
    if (probe.error === "ROOM_NOT_FOUND") {
      setCodeError("Room not found. Check the code.");
      setBusy(null);
      return;
    }
    if (!savedSeat && probe.exists) {
      if ((probe.occupied ?? 0) >= 3) {
        setCodeError("This room is full.");
        setBusy(null);
        return;
      }
      if (probe.status && probe.status !== "LOBBY") {
        setCodeError("That match has already started.");
        setBusy(null);
        return;
      }
    }

    try {
      await enterRoom(normalized, { name: clean, avatar: profile.avatar });
      router.push(`/room/${normalized}`);
    } catch (error) {
      setCodeError(error instanceof Error ? error.message : "Could not join the room.");
      setBusy(null);
    }
  }

  const createButton = (
    <button
      type="button"
      className={`btn w-full ${joinFirst ? "btn-secondary" : "btn-primary"}`}
      onClick={handleCreate}
      disabled={busy !== null}
    >
      {busy === "create" ? "Creating room..." : "Create room"}
    </button>
  );

  const joinForm = (
    <section aria-labelledby="join-heading">
      <h2 id="join-heading" className="text-lg font-semibold">
        Join a room
      </h2>
      <label htmlFor="room-code" className="mt-3 block text-sm font-medium">
        Room code
      </label>
      <input
        id="room-code"
        className="field mt-1.5 font-mono uppercase tracking-[0.2em]"
        value={code}
        onChange={(event) => {
          setCode(normalizeRoomInput(event.target.value));
          setCodeError("");
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") void handleJoin();
        }}
        placeholder="ABC234"
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        maxLength={7}
        aria-invalid={codeError ? true : undefined}
        aria-describedby={codeError ? "room-code-error" : undefined}
      />
      {codeError ? (
        <p id="room-code-error" className="mt-1.5 text-sm text-danger" role="alert">
          {codeError}
        </p>
      ) : null}
      <button
        type="button"
        className={`btn mt-3 w-full ${joinFirst ? "btn-primary" : "btn-secondary"}`}
        onClick={handleJoin}
        disabled={busy !== null}
      >
        {busy === "join" ? "Joining room..." : "Join room"}
      </button>
    </section>
  );

  const createSection = (
    <section aria-label="Create a room">
      {createButton}
      {createError ? (
        <p className="mt-2 text-sm text-danger" role="alert">
          {createError}
        </p>
      ) : null}
    </section>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar />
      <main className="mx-auto w-full max-w-md flex-1 px-5 pb-16 pt-2">
        <h1 className="text-3xl font-semibold tracking-tight text-ink">Three-player mahjong</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">Play a full match with two friends in the browser.</p>

        <section className="panel mt-6 flex items-center gap-4 p-4" aria-label="Your player">
          <AvatarPreview avatar={profile.avatar} height={112} />
          <div className="min-w-0 flex-1">
            <label htmlFor="player-name" className="block text-sm font-medium">
              Name
            </label>
            <input
              id="player-name"
              className="field mt-1.5"
              value={profile.name}
              onChange={(event) => {
                setName(event.target.value);
                setNameError("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") void (joinFirst ? handleJoin() : handleCreate());
              }}
              placeholder="Your name"
              maxLength={16}
              autoComplete="nickname"
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? "player-name-error" : undefined}
            />
            {nameError ? (
              <p id="player-name-error" className="mt-1.5 text-sm text-danger" role="alert">
                {nameError}
              </p>
            ) : null}
            <Link href="/avatar?next=/" className="btn btn-secondary btn-sm mt-3">
              Character Studio
            </Link>
          </div>
        </section>

        <div className="mt-6"><Link href="/solo" className="btn btn-secondary w-full">Try solo test mode · play against bots</Link></div>

        <div className="mt-8 space-y-8">
          {joinFirst ? (
            <>
              {joinForm}
              {createSection}
            </>
          ) : (
            <>
              {createSection}
              {joinForm}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
