"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import type { GameSnapshot, LobbyView, Seat } from "@maju-ng/shared-types";
import { sendAction } from "@/lib/connection";
import { sortedHand, tableStatusLine } from "@/lib/gameText";
import { resolveSeatPersonalities } from "@/lib/avatarReactions";
import { useAvatarReactions } from "@/lib/useAvatarReactions";
import { playHaptic } from "@/lib/haptics";
import { playSound } from "@/lib/sound";
import { useGameStore } from "@/lib/store";
import { useServerNow } from "@/lib/useNow";
import { hasWebGL } from "@/lib/webgl";
import { ActionBar } from "./ActionBar";
import { HandStrip } from "./HandStrip";
import { ReactionLayer } from "./ReactionLayer";
import { ResultBanner } from "./ResultBanner";
import { ResultPanel } from "./ResultPanel";
import { Table2D } from "./Table2D";
import { TableHud } from "./TableHud";
import { VoiceCaptionLayer } from "./VoiceCaptionLayer";
import { TableBoundary } from "./TableBoundary";

const Table3D = dynamic(() => import("./Table3D"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center rounded-2xl border border-[#2e443f] bg-[#16443e] text-sm text-[#9fb2aa]">
      Loading table...
    </div>
  ),
});

export interface GameScreenProps {
  snapshot: GameSnapshot;
  lobby: LobbyView | null;
  seat: Seat;
}

export function GameScreen({ snapshot, lobby, seat }: GameScreenProps) {
  const game = snapshot.game;
  const viewer = seat;
  const settings = useGameStore((state) => state.settings);
  const profile = useGameStore((state) => state.profile);
  const reactions = useGameStore((state) => state.reactions);
  const connectionStatus = useGameStore((state) => state.status);
  const now = useServerNow(250);
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [tableFailed, setTableFailed] = useState(false);

  useEffect(() => {
    setWebgl(hasWebGL());
  }, []);

  const use3d = settings.tableMode === "3d" && webgl !== false && !tableFailed;
  const showResult = game.phase === "ROUND_COMPLETED" && Boolean(game.result);

  const own = game.players[viewer];
  const ownHand = useMemo(() => sortedHand(game, viewer), [game, viewer]);
  const selfActions = snapshot.choices.selfActions;
  const canDiscard =
    game.phase === "AWAITING_DISCARD" &&
    game.turnSeat === viewer &&
    Boolean(selfActions) &&
    (selfActions?.mustDiscard ?? true);
  const forbidden = selfActions?.forbiddenDiscards ?? [];

  const statusLine = tableStatusLine(snapshot, lobby, viewer, now);
  const showDiscardHint = canDiscard && ownHand.length > 0;
  const discardHint = showDiscardHint
    ? use3d
      ? "Tap twice or drag a tile to discard"
      : "Tap a tile twice to discard"
    : undefined;

  // Short audio cues for turn start and hand results.
  const turnKey = `${game.handNumber}:${game.phase}:${game.turnSeat}`;
  const previousTurnKey = useRef<string | null>(null);
  useEffect(() => {
    if (previousTurnKey.current !== null && previousTurnKey.current !== turnKey) {
      if (game.phase === "AWAITING_DISCARD" && game.turnSeat === viewer) {
        playSound("turn");
        playHaptic("turn");
      }
    }
    previousTurnKey.current = turnKey;
  }, [turnKey, game.phase, game.turnSeat, viewer]);

  const resultKey = game.phase === "ROUND_COMPLETED" && game.result ? `${game.handNumber}:${game.result.outcome}` : null;
  const previousResultKey = useRef<string | null>(null);
  useEffect(() => {
    if (resultKey && previousResultKey.current !== resultKey && game.result) {
      if (game.result.outcome === "WIN") {
        const cue = game.result.winnerSeat === viewer ? "win" : "lose";
        playSound(cue);
        playHaptic(cue);
      }
    }
    previousResultKey.current = resultKey;
  }, [resultKey, game.result, viewer]);

  const dead = own && "connected" in own && own.connected === false;

  // Reconnects rebuild the table from the latest snapshot without replaying
  // events that happened before or during the connection gap.
  const sequenceResetKeyRef = useRef(0);
  const previousConnectionRef = useRef(connectionStatus);
  if (connectionStatus === "connected" && previousConnectionRef.current !== "connected") {
    sequenceResetKeyRef.current += 1;
  }
  if (previousConnectionRef.current !== connectionStatus) previousConnectionRef.current = connectionStatus;

  const personalities = useMemo(
    () =>
      resolveSeatPersonalities({
        lobby,
        viewer,
        viewerPersonality: profile.avatar.personality,
      }),
    [lobby, viewer, profile.avatar.personality],
  );
  const { performances, captions } = useAvatarReactions({
    game,
    viewer,
    reactions,
    personalities,
    resetKey: sequenceResetKeyRef.current,
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TableHud
        snapshot={snapshot}
        lobby={lobby}
        viewer={viewer}
        statusLine={statusLine}
        hint={discardHint}
        now={now}
      />

      <div className="relative min-h-[190px] flex-1 px-2 pb-1 sm:px-4">
        {use3d ? (
          <TableBoundary
            onFallback={() => setTableFailed(true)}
            fallback={<Table2D game={game} lobby={lobby} viewer={viewer} />}
          >
            <Table3D
              game={game}
              lobby={lobby}
              viewer={viewer}
              reactions={reactions}
              onDiscard={(tile) => sendAction({ type: "DISCARD", tile })}
              handDisabled={Boolean(dead)}
              sequenceResetKey={sequenceResetKeyRef.current}
              performances={performances}
            />
          </TableBoundary>
        ) : (
          <Table2D game={game} lobby={lobby} viewer={viewer} />
        )}
        {showResult && game.result ? (
          <ResultBanner
            game={game}
            viewer={viewer}
            nameOf={(seat) => lobby?.seats?.[seat]?.name ?? `Seat ${seat + 1}`}
          />
        ) : null}
        <VoiceCaptionLayer captions={captions} viewer={viewer} />
        <ReactionLayer reactions={reactions} viewer={viewer} />
      </div>

      {showResult && game.result ? (
        <ResultPanel snapshot={snapshot} lobby={lobby} viewer={viewer} />
      ) : (
        <>
          <ActionBar snapshot={snapshot} />
          {dead ? (
            <p className="px-4 pb-3 text-center text-sm text-[#e6a29b]">
              You are marked offline. Reconnecting will restore your hand.
            </p>
          ) : use3d ? (
            <div className="sr-only">
              <HandStrip
                tiles={ownHand}
                canDiscard={canDiscard}
                forbidden={forbidden}
                onDiscard={(tile) => sendAction({ type: "DISCARD", tile })}
              />
            </div>
          ) : (
            <HandStrip
              tiles={ownHand}
              canDiscard={canDiscard}
              forbidden={forbidden}
              onDiscard={(tile) => sendAction({ type: "DISCARD", tile })}
            />
          )}
        </>
      )}
    </div>
  );
}
