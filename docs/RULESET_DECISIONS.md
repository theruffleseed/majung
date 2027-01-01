# Ruleset decisions

Default ruleset: `my-3p-kl` version `1.0.0` ("Malaysian 3-Player — KL Edition"), defined in
`packages/rulesets/src/index.ts`. Every value below lives in that ruleset object, so changing a
table rule is a ruleset change (with a new version) rather than an engine change. `hashRuleset()`
pins the exact ruleset in saved hands and replays.

Sources checked on 2026-10-21:

- Jom Mahjong, "Malaysian Three Player Mahjong — KL Edition" (primary)
- Straits Mahjong, "3 Kaki" table guide (cross-check)
- Wikipedia, "Three-player mahjong" (background)

Full rule narrative: [GAME_RULES.md](./GAME_RULES.md).

## Register

| ID | Decision | Value in `my-3p-kl@1.0.0` | Configurable through |
| --- | --- | --- | --- |
| D-01 | Primary ruleset and tile set | 84 tiles: Dots 1–9 ×4, Winds E/S/W/N ×4, Dragons 3 ×4, 4 Flowers, 4 Seasons, 4 Animals, 4 Faces, 4 Fei | `tiles.*` |
| D-02 | Full Flush (all Dots, no honours) | 0 fan (not in the KL guidebook). Straits/3 Kaki uses 3 | `scoring.fullFlushFan` |
| D-03 | Fei in exposed melds | Pong up to 2 Fei (KL), Chow up to 1 Fei; Fei cannot form a Kong | `claims.maxFeiInExposedPong`, `claims.maxFeiInExposedChow`, `fei.canFormKong` |
| D-04 | Pong/Kong priority between seats | Win > Pong/Kong > Chow. Among competing Pongs/Kongs: natural beats Fei-Pong, then the seat closest after the discarder. No source ranks Kong above Pong | `claims.naturalPongBeatsFeiPong` |
| D-05 | Discard from a claimed set | Allowed in the same turn (guidebook silent). Optional ban for Straits-style tables | `claims.forbidDiscardOfClaimedSet` |
| D-06 | Choice between multiple winning decompositions | Highest-paying valid decomposition; ties keep the first deterministic decomposition | engine (`scoring.ts`) |
| D-07 | Wall reserve | Last 7 tiles are never drawn normally; tail replacements draw from the back of the wall | `wall.reserveForDraws` |
| D-08 | Offer-Fei replacement win | Does not itself score the +1 bonus-replacement fan unless a bonus tile was actually replaced | engine draw flags |
| D-09 | Dangerous bomb discard | Double liability only when the win includes at least one Bomb, the winning discard is an honour, and the winner already had ≥2 open honour Pong/Kong melds | `scoring.dangerousBomb*` |
| D-10 | Kong payments vs win payments | Settled separately and both listed in the settlement ledger | `kong.*`, `payments.*` |
| D-11 | Dealer rotation | Dealer repeats on dealer win and on a draw; otherwise passes to the next seat. Match plays East, South, West rounds, then ends | `dealer.*` |
| D-12 | Seven Pairs combinations | Does not combine with All Sequences/All Triplets; does combine with bonus, honour-set, Mixed One Suit and All Ones and Nines | engine (`scoring.ts`) |
| D-13 | Honour set stacking | Seat-wind set, round-wind set and dragon sets all stack; North scores once | `scoring.dragonSetFan`, `seatWindSetFan`, `roundWindSetFan`, `northSetFan` |
| D-14 | Minimum and cap | Raw fan must reach 5; each Bomb adds 10 raw fan; paid fan is capped at 10 | `minimumFan`, `maximumPaidFan`, `scoring.bombFan` |

## Engine conventions that are not table rules

- **Seats** are fixed `0`, `1`, `2`. Turn order is `(seat + 1) % 3` (Seat 2 follows Seat 0).
  "Next player" for Chow means the next seat in that cycle.
- **Tiles** are string kinds: `1d`–`9d`, `E` `S` `W` `N`, `Rd` `Gn` `Wh`, `F1`–`F4`,
  `S1`–`S4`, `A1`–`A4`, `P1`–`P4`, `FEI`.
- **Deal**: 14/13/13 (`deal.dealerTiles`, `deal.otherTiles`). Bonuses are replaced immediately
  starting from the dealer, then the dealer is in `AWAITING_DISCARD`.
- **Immediate bombs** end the hand before play: Opening Four Fei, Eight Flowers, Seven Robs One.
  Each opponent pays `immediateBombEachPaysMultiplier` × stake (20 each in the KL ruleset).
- **Fei**: offering a Fei (discarding it or choosing Offer Fei) exposes it as a 1-fan bonus and
  draws a replacement. A Fei drawn later that matches a Fei used in an exposed meld is raised
  automatically. Fei cannot complete a Kong. `No Flower Win` ignores offered Fei.
- **Kongs**: concealed Kong pays 4 from each opponent, added Kong pays 2 from each opponent,
  claimed Kong pays 4 from the discarder. An added Kong opens a robbery window; robbers who can
  win take the hand and score +1 fan. `kongChain` determines whether the replacement win scores
  the Kong-replacement fan.
- **Payments**: a win pays `paidFan × winMultiplier × stake` (multiplier 2). On a self-draw each
  opponent pays the full amount; on a discard only the discarder pays.
- **Hidden information**: the authoritative `GameState` carries the seed and all hands.
  `toClientState(state, seat)` omits other seats' hands and the wall, strips `seed` from
  `GAME_CREATED` events and hides draw/bonus-replacement tiles in the event feed for other seats.
  The web client never receives the full `GameState`.

## Open questions worth revisiting with players

These are tracked in the register and can be flipped without code changes:

- Full Flush value (D-02) and whether to include it at all.
- Whether exposed Pongs may use two Fei (D-03) — KL and Straits sources disagree.
- Discard-from-claimed-set ban (D-05).
- Whether the 7-tile reserve should count tail replacements (D-07).
- Whether a Fire Flush-like house bonus exists; none is implemented because no source lists one.
