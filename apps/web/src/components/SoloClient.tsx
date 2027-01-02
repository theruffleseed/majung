"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { createGame, createNextHand, applyAction, getSelfActions, sortTiles, toClientState, type GameAction, type GameState, type Seat, type TileKind } from "@maju-ng/mahjong-engine";
import { TileFace, tileName } from "@maju-ng/ui";
import { HandStrip } from "@/components/HandStrip";
import { ClaimChoices, RobberyChoices } from "@/components/ClaimChoices";
import { TopBar } from "@/components/TopBar";
import { sortedHand } from "@/lib/gameText";
import { resolveSeatPersonalities } from "@/lib/avatarReactions";
import { useAvatarReactions } from "@/lib/useAvatarReactions";
import { playHaptic } from "@/lib/haptics";
import { playSound } from "@/lib/sound";
import { useGameStore } from "@/lib/store";
import { ResultBanner } from "@/components/ResultBanner";
import { VoiceCaptionLayer } from "@/components/VoiceCaptionLayer";
import { ResultSummary } from "@/components/ResultSummary";
import { Table2D } from "@/components/Table2D";
import { TableBoundary } from "@/components/TableBoundary";
import { hasWebGL } from "@/lib/webgl";

const Table3D = dynamic(() => import("@/components/Table3D"), { ssr: false, loading: () => <div className="flex h-full items-center justify-center text-sm text-[#c6d4ce]">Loading 3D table…</div> });
const HUMAN: Seat = 0;
type BotStyle = "careful" | "aggressive";
const BOT_STYLES: readonly [BotStyle, BotStyle] = ["careful", "aggressive"];

function meldLabel(type: string): string {
  return type === "CHOW" ? "Chow" : type === "PONG" ? "Pong" : type === "KONG" ? "Kong" : type;
}

function MiniTiles({ tiles, height = 18 }: { tiles: TileKind[]; height?: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-[2px] align-middle">
      {tiles.map((tile, index) => (
        <TileFace key={`${tile}-${index}`} tile={tile} height={height} />
      ))}
    </span>
  );
}

function BotPanel({
  seat,
  player,
  style,
  active,
  showHand,
}: {
  seat: Seat;
  player: GameState["players"][number];
  style: BotStyle;
  active: boolean;
  showHand: boolean;
}) {
  const hand = sortTiles(player.hand);
  const offered = player.offeredFei ?? [];
  const bonuses = player.bonuses ?? [];
  const melds = player.melds ?? [];
  const discards = player.discards ?? [];
  return (
    <section
      aria-label={`Bot ${seat} status`}
      className={`min-w-0 rounded-xl border p-1.5 text-[10px] leading-tight ${
        active ? "border-[#c9a227] bg-[#1b3932]" : "border-[#29463e] bg-[#12201d]"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-semibold text-[#f4efe4]">
          Bot {seat} <span className="font-normal text-[#9fb2aa]">({style})</span>
        </h2>
        <span className={active ? "font-semibold text-[#e6c85a]" : "text-[#9fb2aa]"}>
          {active ? "Acting…" : `${hand.length} tiles`}
        </span>
      </div>
      <div className="mt-1 flex items-start gap-1.5">
        <span className="w-8 flex-none pt-1 text-[9px] uppercase tracking-wide text-[#7f9a92]">Hand</span>
        {showHand ? (
          <div className="min-w-0"><MiniTiles tiles={hand} height={20} /></div>
        ) : (
          <span className="pt-0.5 text-[#9fb2aa]">{hand.length} concealed</span>
        )}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#b9c9c1]">
        <span className="inline-flex items-center gap-1">
          <span className="text-[#7f9a92]">Offered</span>
          {offered.length ? <MiniTiles tiles={offered} height={16} /> : <span className="text-[#9fb2aa]">none</span>}
        </span>
        {bonuses.length ? (
          <span className="inline-flex items-center gap-1">
            <span className="text-[#7f9a92]">Bonuses</span>
            <MiniTiles tiles={bonuses} height={16} />
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1">
          <span className="text-[#7f9a92]">Melds</span>
          {melds.length ? (
            melds.map((meld) => (
              <span key={meld.id} className="inline-flex items-center gap-0.5" title={`${meldLabel(meld.type)}${meld.feiSlots ? ` (${meld.feiSlots} Fei)` : ""}`}>
                <span className="text-[#d7ded6]">{meldLabel(meld.type)}</span>
                <MiniTiles tiles={meld.tiles} height={16} />
              </span>
            ))
          ) : (
            <span className="text-[#9fb2aa]">none</span>
          )}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="text-[#7f9a92]">Discards</span>
          {discards.length ? <MiniTiles tiles={discards} height={16} /> : <span className="text-[#9fb2aa]">none</span>}
        </span>
      </div>
    </section>
  );
}

function botAction(state: GameState, seat: Seat, style: BotStyle): GameAction | null {
  if (state.phase === "CLAIM_WINDOW" && state.claimWindow?.eligibleSeats.includes(seat) && !state.claimWindow.responses[seat]) {
    const option = state.claimWindow.options[seat];
    if (!option) return { type: "CLAIM_RESPONSE", seat, response: { type: "PASS" } };
    if (option.canWin) return { type: "CLAIM_RESPONSE", seat, response: { type: "WIN" } };
    if (option.kong) return { type: "CLAIM_RESPONSE", seat, response: { type: "KONG" } };
    if (option.pong.length && (style === "aggressive" || option.pong[0].feiSlots === 0)) {
      const pong = [...option.pong].sort((a, b) => a.feiSlots - b.feiSlots)[0];
      return { type: "CLAIM_RESPONSE", seat, response: { type: "PONG", feiSlots: pong.feiSlots } };
    }
    if (style === "aggressive" && option.chow.length) {
      const chow = option.chow[0];
      return { type: "CLAIM_RESPONSE", seat, response: { type: "CHOW", sequenceStart: chow.sequenceStart, feiSlots: chow.feiSlots, representKind: chow.representKind } };
    }
    return { type: "CLAIM_RESPONSE", seat, response: { type: "PASS" } };
  }
  if (state.phase === "ROBBERY_WINDOW" && state.robberyWindow?.eligibleSeats.includes(seat) && !state.robberyWindow.responses[seat]) {
    return { type: "ROBBERY_RESPONSE", seat, response: { type: state.robberyWindow.canWin[seat] ? "WIN" : "PASS" } };
  }
  if (state.phase !== "AWAITING_DISCARD" || state.turnSeat !== seat) return null;
  const self = getSelfActions(state);
  if (self.canWin) return { type: "WIN", seat };
  if (self.concealedKongs.length) return { type: "KONG", seat, tile: self.concealedKongs[0], mode: "concealed" };
  if (self.addedKongs.length) return { type: "KONG", seat, tile: self.addedKongs[0], mode: "added" };
  if (self.canOfferFei && style === "aggressive") return { type: "OFFER_FEI", seat };
  const hand = state.players[seat].hand.filter((tile) => !self.forbiddenDiscards.includes(tile));
  if (!hand.length) return null;
  const counts = new Map<TileKind, number>();
  for (const tile of hand) counts.set(tile, (counts.get(tile) ?? 0) + 1);
  const ranked = [...hand].sort((a, b) => {
    const ca = counts.get(a) ?? 0, cb = counts.get(b) ?? 0;
    return ca - cb || String(a).localeCompare(String(b));
  });
  return { type: "DISCARD", seat, tile: ranked[0] };
}

const SOLO_LABELS: [string, string, string] = ["You", "Bot 1", "Bot 2"];

export function SoloClient() {
  const reactions = useGameStore((s) => s.reactions);
  const settings = useGameStore((s) => s.settings);
  const profile = useGameStore((s) => s.profile);
  const physicsOn = settings.adultConfirmed && settings.adultPhysics && !settings.reducedMotion;
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [tableFailed, setTableFailed] = useState(false);
  useEffect(() => {
    setWebgl(hasWebGL());
  }, []);
  const use3d = settings.tableMode === "3d" && webgl !== false && !tableFailed;
  const [seed, setSeed] = useState(1);
  const [game, setGame] = useState<GameState>(() => createGame({ seed: "maju-ng-solo-1", dealerSeat: 0 }));
  const [speed, setSpeed] = useState<"normal" | "fast" | "instant">("normal");
  const [showHands, setShowHands] = useState(true);
  const [message, setMessage] = useState("");
  const [botStyles] = useState<[BotStyle, BotStyle]>([...BOT_STYLES]);
  const view = useMemo(() => toClientState(game, HUMAN), [game]);
  const hand = useMemo(() => sortedHand(view, HUMAN), [view]);
  const self = view.selfActions;
  const canDiscard = view.phase === "AWAITING_DISCARD" && view.turnSeat === HUMAN && Boolean(self?.mustDiscard);
  const delay = speed === "instant" ? 0 : speed === "fast" ? 140 : 650;

  const resultKey =
    view.phase === "ROUND_COMPLETED" && view.result
      ? `${view.handNumber}:${view.result.outcome}:${view.result.winnerSeat ?? ""}`
      : null;
  const previousResultKey = useRef<string | null>(null);
  useEffect(() => {
    if (resultKey && previousResultKey.current !== resultKey && view.result) {
      const cue = view.result.outcome === "WIN" && view.result.winnerSeat === HUMAN ? "win" : "lose";
      playSound(cue);
      playHaptic(cue);
    }
    previousResultKey.current = resultKey;
  }, [resultKey, view.result]);

  function dispatch(action: GameAction): boolean {
    const result = applyAction(game, action);
    if (!result.ok) { setMessage(result.error); return false; }
    setMessage("");
    setGame(result.state);
    return true;
  }

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let action: GameAction | null = null;
    if (game.phase === "CLAIM_WINDOW") {
      const seat = game.claimWindow?.eligibleSeats.find((s) => s !== HUMAN && !game.claimWindow?.responses[s]);
      if (seat !== undefined) action = botAction(game, seat, botStyles[seat - 1]);
    } else if (game.phase === "ROBBERY_WINDOW") {
      const seat = game.robberyWindow?.eligibleSeats.find((s) => s !== HUMAN && !game.robberyWindow?.responses[s]);
      if (seat !== undefined) action = botAction(game, seat, botStyles[seat - 1]);
    } else if (game.phase === "AWAITING_DISCARD" && game.turnSeat !== HUMAN) {
      action = botAction(game, game.turnSeat, botStyles[game.turnSeat - 1]);
    }
    if (action) {
      timer = setTimeout(() => {
        const result = applyAction(game, action!);
        if (result.ok) setGame(result.state);
        else setMessage("Bot action rejected: " + result.error);
      }, delay);
    }
    return () => { if (timer) clearTimeout(timer); };
  }, [game, delay, botStyles]);

  function restart() {
    const next = seed + 1;
    setSeed(next);
    setGame(createGame({ seed: `maju-ng-solo-${next}`, dealerSeat: 0 }));
    setMessage("");
  }

  function nextHand() {
    try { setGame(createNextHand(game)); setMessage(""); }
    catch { restart(); }
  }

  const personalities = useMemo(
    () =>
      resolveSeatPersonalities({
        lobby: null,
        viewer: HUMAN,
        viewerPersonality: profile.avatar.personality,
        solo: true,
      }),
    [profile.avatar.personality],
  );
  const { performances, captions } = useAvatarReactions({
    game: view,
    viewer: HUMAN,
    reactions,
    personalities,
    resetKey: 0,
  });

  const claim = view.claimOption;
  const claimTile = view.claimWindow?.tile;
  const robberyTile = view.robberyWindow?.tile;
  return (
    <div className="flex min-h-dvh flex-col bg-[#10221e] text-[#f4efe4]">
      <TopBar />
      <main className="mx-auto flex w-full max-w-5xl min-h-0 flex-1 flex-col px-2 pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <div>
            <h1 className="text-xl font-semibold">Solo test table</h1>
            <p className="text-xs text-[#a9bbb2]">You · Bot 1 (careful) · Bot 2 (aggressive)</p>
            {physicsOn ? null : (
              <p className="mt-1 text-[10px] text-[#c9a227]">
                Enable Settings → Adult avatar physics to show the bots in the local bra outfit and motion layer.
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="bot-speed" className="text-[#b9c9c1]">Bot speed</label>
            <select id="bot-speed" value={speed} onChange={(e) => setSpeed(e.target.value as typeof speed)} className="rounded-lg border border-[#46645a] bg-[#1b3932] px-2 py-1.5 text-[#f4efe4]"><option value="normal">Normal</option><option value="fast">Fast</option><option value="instant">Instant</option></select>
            <button className="rounded-lg border border-[#46645a] px-3 py-1.5" onClick={restart}>Restart</button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 px-2 pb-2 sm:px-3">
          {([1, 2] as const).map((seat) => {
            const player = game.players[seat];
            if (!player) return null;
            const active =
              (game.phase === "AWAITING_DISCARD" && game.turnSeat === seat) ||
              (game.phase === "CLAIM_WINDOW" &&
                Boolean(game.claimWindow?.eligibleSeats.includes(seat)) &&
                !game.claimWindow?.responses[seat]) ||
              (game.phase === "ROBBERY_WINDOW" &&
                Boolean(game.robberyWindow?.eligibleSeats.includes(seat)) &&
                !game.robberyWindow?.responses[seat]);
            return (
              <BotPanel
                key={seat}
                seat={seat}
                player={player}
                style={botStyles[seat - 1]}
                active={active}
                showHand={showHands}
              />
            );
          })}
        </div>
        <div className="flex min-h-[260px] flex-1 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-x-2 px-3 pb-1 text-xs text-[#b9c9c1]">
            <span>Hand {game.handNumber} · {game.phase.replaceAll("_", " ")} · Wall {view.wallRemaining} · Turn: {SOLO_LABELS[game.turnSeat]}</span>
            <span className="text-[10px] text-[#7f9a92]">
              {use3d ? "Pinch/scroll to zoom · drag to pan" : "2D table · tap a tile twice to discard"}
            </span>
          </div>
          <div className="relative min-h-[280px] flex-1">
            {use3d ? (
              <TableBoundary
                onFallback={() => setTableFailed(true)}
                fallback={
                  <div className="absolute inset-0">
                    <Table2D game={view} lobby={null} viewer={HUMAN} labels={SOLO_LABELS} />
                  </div>
                }
              >
                <div className="absolute inset-0">
                  <Table3D
                    game={view}
                    lobby={null}
                    viewer={HUMAN}
                    reactions={reactions}
                    soloBots
                    performances={performances}
                    onDiscard={(tile) => dispatch({ type: "DISCARD", seat: HUMAN, tile })}
                  />
                </div>
              </TableBoundary>
            ) : (
              <div className="absolute inset-0">
                <Table2D game={view} lobby={null} viewer={HUMAN} labels={SOLO_LABELS} />
              </div>
            )}
            <ResultBanner game={view} viewer={HUMAN} labels={SOLO_LABELS} />
            <VoiceCaptionLayer captions={captions} viewer={HUMAN} />
          </div>
          {game.phase === "ROUND_COMPLETED" && view.result ? (
            <div className="scroll-quiet mx-2 my-2 max-h-[55dvh] overflow-y-auto rounded-2xl border border-line bg-surface p-4 text-ink">
              <ResultSummary
                game={view}
                viewer={HUMAN}
                name={(seat) => SOLO_LABELS[seat] ?? `Seat ${seat + 1}`}
              />
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                <button className="btn btn-primary" onClick={nextHand} disabled={game.matchComplete}>Next hand</button>
                {game.matchComplete ? <button className="btn btn-secondary" onClick={restart}>New match</button> : null}
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-center gap-2 border-t border-[#29463e] bg-[#12201d] px-3 py-2">
                {self?.canWin ? <button className="btn btn-dark btn-sm" onClick={() => dispatch({ type: "WIN", seat: HUMAN })}>Win</button> : null}
                {self?.canOfferFei ? <button className="btn btn-outline-dark btn-sm" onClick={() => dispatch({ type: "OFFER_FEI", seat: HUMAN })}>Offer Fei</button> : null}
                {self?.concealedKongs.map((tile) => <button key={tile} className="btn btn-outline-dark btn-sm" onClick={() => dispatch({ type: "KONG", seat: HUMAN, tile, mode: "concealed" })}>Kong {tile}</button>)}
                {self?.addedKongs.map((tile) => <button key={tile} className="btn btn-outline-dark btn-sm" onClick={() => dispatch({ type: "KONG", seat: HUMAN, tile, mode: "added" })}>Add Kong {tile}</button>)}
                {claim && claimTile ? (
                  <div className="flex w-full flex-col items-center gap-2">
                    <span className="flex items-center gap-2 text-sm font-medium text-[#f4efe4]">
                      <TileFace tile={claimTile} height={26} />
                      <span>Claim {tileName(claimTile)}?</span>
                    </span>
                    <ClaimChoices
                      option={claim}
                      claimedTile={claimTile}
                      onResponse={(response) => dispatch({ type: "CLAIM_RESPONSE", seat: HUMAN, response })}
                    />
                  </div>
                ) : null}
                {view.robberyCanWin !== undefined && robberyTile ? (
                  <div className="flex w-full flex-col items-center gap-2">
                    <span className="flex items-center gap-2 text-sm font-medium text-[#f4efe4]">
                      <TileFace tile={robberyTile} height={26} />
                      <span>{view.robberyCanWin ? `Rob ${tileName(robberyTile)} to win?` : `${tileName(robberyTile)} was added to a Kong.`}</span>
                    </span>
                    <RobberyChoices
                      canWin={view.robberyCanWin}
                      onResponse={(response) => dispatch({ type: "ROBBERY_RESPONSE", seat: HUMAN, response })}
                    />
                  </div>
                ) : null}
              </div>
              {use3d ? (
                <div className="sr-only">
                  <HandStrip tiles={hand} canDiscard={canDiscard} forbidden={self?.forbiddenDiscards ?? []} onDiscard={(tile) => dispatch({ type: "DISCARD", seat: HUMAN, tile })} />
                </div>
              ) : (
                <HandStrip tiles={hand} canDiscard={canDiscard} forbidden={self?.forbiddenDiscards ?? []} onDiscard={(tile) => dispatch({ type: "DISCARD", seat: HUMAN, tile })} />
              )}
            </>
          )}
          {message ? <p role="status" className="px-3 py-1 text-center text-sm text-[#f0ad9e]">{message}</p> : null}
        </div>
        <div className="flex justify-end px-3 pt-1"><label className="flex items-center gap-2 text-xs text-[#a9bbb2]"><input type="checkbox" checked={showHands} onChange={(e) => setShowHands(e.target.checked)} /> Show bot hands</label></div>
      </main>
    </div>
  );
}
