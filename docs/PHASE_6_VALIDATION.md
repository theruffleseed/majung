# Phase 6 — Validation record

Date: 2027-01-02
Build verified: `chY7a1W8zLNr8zO-I_8cm` (Phase 5) and Phase 6 build `zLAozqH4h95hCC1x0tMTQ`.

## Environment and limitation

The validation host has Chromium (`chromium-1148`) with ANGLE software rendering under Xvfb. It has **no WebKit/Safari engine and no physical iOS/Android devices**. Mobile checks therefore used Chromium mobile emulation (Android Chrome UA and iPhone Safari UA viewport/UA emulation) with touch events via CDP. Performance numbers from software WebGL are not representative of phone GPUs; the ≥30 FPS device gate is still open.

## Automated / emulated browser checks

| Check | Result |
| --- | --- |
| Mobile touch matrix: Android portrait 393×851, Android landscape 851×393, iPhone-UA emulation 390×844, small phone 360×640 | Tap-twice discard and touch drag discard both decreased hand count by exactly 1 in every configuration; no console/page errors. Short Solo layouts require scrolling to bring the table into view; no horizontal overflow. |
| Multiplayer viewer perspectives (3 live browser clients) | HUD seat order was `[2,0,1]`, `[0,1,2]`, `[1,2,0]` for viewers 0/1/2 respectively, matching left/viewer/right perspective. All three saw Wall/HUD/live snapshot. |
| Multiplayer landscape layout (851×393) | HUD 79 px, canvas 819×205 px, document width equals viewport (no horizontal overflow); table and hand remain visible. |
| Three-player live match | Create/join/ready/start succeeded; host and both guests received match snapshots and HUD. |
| Network drop / reconnect | Closing the guest WebSocket showed the Reconnecting banner; SDK auto-reconnect restored the saved seat, session, HUD, 3 seats and unchanged 13-tile hand; banner cleared; no errors. |
| Background/resume simulation (CDP lifecycle freeze/active) | Pending claim/bot window progressed after resume; subsequent touch discard succeeded (`14 → 13`); no stuck overlay or errors. |
| Full match browser run | Automated 2D run completed **32 hands** to “Match complete”; every displayed match-score row summed to 0; Next hand advanced hands and New match was offered. 3D run exercised 14 hands with no errors. |
| Reduced motion | With OS `prefers-reduced-motion: reduce` and separately with in-app Reduce motion, result stage and banner `animationName` computed to `none`; Next hand remained enabled; play continued. |
| Fallback | Explicit 2D mode and forced no-WebGL (`getContext('webgl'/'webgl2') → null`) both rendered the 2D table with visible HandStrip, Solo labels and working tap-twice discard. Settings reported WebGL unavailable and selected 2D. |
| Privacy | Existing engine `game-flow` and server integration tests assert other players’ hands, wall and seed never enter client snapshots; 3D opponent backs receive only public `handCount`. |

## Defect fixed during validation

Solo Test Mode previously ignored the saved Table mode setting and rendered the 3D table directly without a WebGL check/error boundary, and its hidden DOM hand stayed `sr-only` if 3D fell back. Solo now checks WebGL, honours `tableMode`, wraps 3D in `TableBoundary` with a `Table2D` fallback, shows the visible HandStrip in 2D/fallback, and exposes Solo seat labels to the 2D table.

## Remaining hardware gate

Physical iOS Safari and Android Chrome testing on agreed baseline phones, including portrait/landscape framing, background/resume on real OS lifecycle, touch feel and ≥30 FPS measurement, still requires real devices. See `docs/UX_IMPLEMENTATION_PLAN.md` Phase 6.
