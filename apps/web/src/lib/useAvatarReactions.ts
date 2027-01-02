"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AvatarPersonality } from "@maju-ng/avatar-system";
import type { ClientGameState, ReactionMessage, Seat } from "@maju-ng/shared-types";
import { useGameStore } from "./store";
import {
  AvatarReactionController,
  createReactionCursor,
  makeReactionRng,
  performanceForDisplay,
  type AvatarPerformanceCue,
  type ControllerResult,
} from "./avatarReactions";
import { playAvatarVoice, preloadAvatarVoice, stopAvatarVoice } from "./avatarVoice";

export interface UseAvatarReactionsOptions {
  game: ClientGameState;
  viewer: Seat;
  reactions: readonly ReactionMessage[];
  personalities: Record<Seat, AvatarPersonality>;
  resetKey: number;
}

function sameActive(
  previous: Map<Seat, AvatarPerformanceCue>,
  next: Map<Seat, AvatarPerformanceCue>,
): boolean {
  if (previous.size !== next.size) return false;
  for (const [seat, cue] of next) {
    if (previous.get(seat)?.instanceId !== cue.instanceId) return false;
  }
  return true;
}

/**
 * Drives avatar reactions from authoritative snapshots and manual reactions.
 * React state changes only when a seat's active cue starts/ends/interrupts;
 * the per-frame facial/gesture blending happens inside RocketboxAvatar3D.
 */
export function useAvatarReactions({
  game,
  viewer,
  reactions,
  personalities,
  resetKey,
}: UseAvatarReactionsOptions): Map<Seat, AvatarPerformanceCue> {
  const settings = useGameStore((state) => state.settings);
  const [active, setActive] = useState<Map<Seat, AvatarPerformanceCue>>(() => new Map());
  const controllerRef = useRef<AvatarReactionController | null>(null);
  const timerRef = useRef<number | null>(null);
  const resetKeyRef = useRef(resetKey);
  const handRef = useRef(game.handNumber);
  const personalitiesRef = useRef(personalities);
  personalitiesRef.current = personalities;
  const personalityKey = `${personalities[0]}|${personalities[1]}|${personalities[2]}`;

  if (!controllerRef.current) {
    controllerRef.current = new AvatarReactionController({
      personalities,
      frequency: settings.reactionFrequency,
      rng: makeReactionRng(viewer * 7919 + 17),
    });
  }

  const syncActive = (next: Map<Seat, AvatarPerformanceCue>) => {
    setActive((previous) => (sameActive(previous, next) ? previous : next));
  };

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const scheduleNext = (nextAt: number | null) => {
    clearTimer();
    if (nextAt === null) return;
    const delay = Math.max(4, nextAt - Date.now() + 4);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      const controller = controllerRef.current;
      if (!controller) return;
      applyResult(controller.tick(Date.now()));
    }, delay);
  };

  const applyResult = (result: ControllerResult) => {
    syncActive(result.active);
    if (!result.reset && result.started.length > 0) {
      const cues = [...result.started].sort((a, b) => b.priority - a.priority);
      for (const cue of cues) {
        if (cue.voiceCue) playAvatarVoice(cue.voiceCue, cue.personality);
      }
    }
    scheduleNext(result.nextChangeAt);
  };

  useEffect(() => {
    preloadAvatarVoice();
    return () => {
      clearTimer();
      stopAvatarVoice();
    };
  }, []);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    controller.setSettings({
      frequency: settings.reactionFrequency,
      ambientSounds: settings.ambientSounds,
    });
    controller.setPersonalities(personalitiesRef.current);

    const now = Date.now();
    if (resetKeyRef.current !== resetKey || handRef.current !== game.handNumber) {
      resetKeyRef.current = resetKey;
      handRef.current = game.handNumber;
      clearTimer();
      controller.reset(createReactionCursor(game.handNumber, game.recentEvents), reactions);
      syncActive(new Map());
      return;
    }

    const viewerPlayer = game.players[viewer];
    const viewerHand =
      viewerPlayer && "hand" in viewerPlayer ? viewerPlayer.hand : undefined;
    const result = controller.ingest(
      {
        handNumber: game.handNumber,
        events: game.recentEvents,
        viewerSeat: viewer,
        matchScores: game.matchScores,
        viewerHand,
        selfActions: game.selfActions,
      },
      now,
    );
    applyResult(result);
  }, [
    game,
    viewer,
    resetKey,
    settings.reactionFrequency,
    settings.ambientSounds,
    personalityKey,
  ]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    const result = controller.ingestManualReactions(reactions, Date.now());
    if (result.reset || result.started.length > 0 || result.ended.length > 0 || result.active.size > 0) {
      applyResult(result);
    }
  }, [reactions]);

  useEffect(() => {
    if (!settings.ambientSounds || !settings.avatarVoice) return;
    const interval = window.setInterval(() => {
      const controller = controllerRef.current;
      if (!controller) return;
      const seat = Math.floor(Math.random() * 3) as Seat;
      const result = controller.enqueueAmbient(seat, Date.now());
      if (result.started.length > 0) applyResult(result);
    }, 45000);
    return () => window.clearInterval(interval);
  }, [settings.ambientSounds, settings.avatarVoice]);

  return useMemo(() => {
    const visible = new Map<Seat, AvatarPerformanceCue>();
    for (const [seat, cue] of active) {
      const display = performanceForDisplay(cue, {
        avatarAnimations: settings.avatarAnimations,
        reducedMotion: settings.reducedMotion,
      });
      if (display) visible.set(seat, display);
    }
    return visible;
  }, [active, settings.avatarAnimations, settings.reducedMotion]);
}
