# Maju-ng Game Rules (Malaysian 3-Player Mahjong — KL Edition)

This document describes the rules implemented by the default ruleset `MY_3P_KL_V1`
(`my-3p-kl@1.0.0`). The machine-readable source of truth is
`packages/rulesets/src/index.ts`; engine code reads every table variation from that
ruleset object. Where the researched sources disagree or are silent, the choice is
listed in [RULESET_DECISIONS.md](./RULESET_DECISIONS.md) and exposed as a configurable
option.

## Sources

- Jom Mahjong, "Malaysian Three-Player Mahjong — KL Edition"
  (https://jommahjong.com/rules/malaysian-three-player-mahjong, checked 2026-10-21).
  Used for the tile set, fan table, Bombs, Kongs, Fei rules and examples.
- Straits Mahjong, "Three-player mahjong / 3 Kaki" guide
  (https://straitsmahjong.com/guide/tables/three-player-mahjong). Cross-check for
  the 7-tile dead wall, table variations and the Full Flush option.
- Wikipedia, "Three-player mahjong" (general background).

None of the sources' text, tables or artwork are copied into the product. Facts and
numbers are re-expressed in our own ruleset and code.

## Players, seats and tiles

- Three players only. Seats are fixed indices `0`, `1`, `2`. The dealer seat is
  `dealerSeat`; seat winds are derived from it (dealer = East, next = South, next = West).
  There is no North seat, but the North wind tile is in the set.
- 84 physical tiles:
  - Dots 1–9, four copies each (36).
  - Winds East, South, West, North, four copies each (16).
  - Dragons Red, Green, White ("Fundamentals"), four copies each (12).
  - Flowers F1–F4, Seasons S1–S4, Animals A1–A4, Faces P1–P4, one copy each (16).
  - Fei wildcards, four copies (4).
- No Bamboo or Characters suits.

## Deal and wall

- Dealer receives 14 tiles; the other two seats receive 13 each (40 tiles dealt).
- Remaining 44 tiles form the wall. The last seven tiles of the wall are reserved:
  normal wall draws are not allowed when only seven tiles remain (the hand is a draw).
  Tail replacement draws for bonuses, offered Fei and Kongs consume from the end of the wall.
- Bonus tiles (flowers, seasons, animals, faces) dealt or drawn are exposed immediately
  and replaced from the tail, starting with the dealer at the start of the hand.
- Opening Four Fei: a player dealt all four Fei wins an immediate bomb before replacement.
- Dealing and shuffling are deterministic for a given seed (`seed` string, xmur3 + mulberry32).
  The seed is server-side only and never included in client state.

## Turn structure

On your turn you have a hand of 14 tiles (13 + the tile just drawn) and must discard one
tile (or declare a win/Kong/offer a Fei first). Play passes to the next seat in order
`0 → 1 → 2 → 0`. Claimed discards skip the normal draw.

## Claims

After a discard, each other seat (in order starting with the next seat) may claim.
Responses are collected; resolution priority is:

1. **Win** on the discard. If both opponents can win, the seat closest to the discarder
   in turn order wins.
2. **Pong or Kong** (Kong beats nothing extra — natural Pong/Kong beats Fei Pong, then
   the closer seat wins; no source ranks Kong over Pong).
3. **Chow** — allowed only by the next player in turn order.
4. Otherwise the next seat draws from the wall.

After a Pong or Chow the claimant must discard and cannot draw. After a claimed Kong the
claimant draws a replacement from the tail. A player who can win may always choose to pass.

- **Chow** uses two tiles from hand: a natural sequence of three Dots, or with one Fei
  substituting for a missing Dot. Only numbered Dots can be chowed.
- **Pong** uses two tiles from hand: two natural copies, one natural + one Fei, or two
  Fei (default max two Fei per exposed Pong). Fei may not Pong a tile type the player
  already has exposed as a Pong (KL app rule).
- **Kong** uses natural tiles only — Fei never forms a Kong:
  - Concealed Kong: four matching tiles in hand, declared on your turn. The Kong is
    announced and its tile kind is shown on the table. All opponents each pay 4× stake.
  - Added Kong: add the fourth tile to your own exposed natural Pong. All opponents each
    pay 2× stake. Another player may rob an added Kong to win (+1 fan).
  - Claimed Kong: three matching tiles in hand plus the discarded fourth tile. The
    discarder pays 4× stake.
  - Every Kong draws one replacement tile from the tail. Kong payments are separate from
    win payments.

## Fei (wildcards)

- Fei can stand in for any tile in a concealed hand's sets or pair, in an exposed Chow
  (at most one Fei per Chow) or exposed Pong (at most two Fei per Pong). Fei cannot form
  a Kong.
- Fei held in a concealed hand may be used as a wildcard when winning. A winning hand that
  contains or exposes all four Fei is **Four Fei Win** (Bomb).
- To get rid of a Fei, offer it on your turn instead of discarding a natural tile: it is
  exposed as a bonus, scores +1 fan, and you draw a replacement from the tail. Fei is
  never placed in the discard pile.
- Auto-raise: when you draw the natural tile represented by a Fei in one of your exposed
  melds, the Fei is swapped back into your hand and the natural tile fills the meld.
- Fei counts as a wildcard in the **concealed** hand when checking a win; exposed melds
  keep their Fei slots unless auto-raised.

## Winning

A winning hand is a complete shape:

- **Standard**: four sets (Chow, Pong or Kong) + a pair, using concealed tiles plus open
  melds. Fei may substitute for any tile needed.
- **Seven Pairs**: seven pairs (a four-of-a-kind counts as two pairs; Fei may pair).
- **Thirteen Orphans**: one each of 1d, 9d, all four winds, all three dragons, plus any
  duplicate, with the missing tiles filled by Fei in hand.
- **Nine Gates**: concealed 1112345678999 in Dots plus any extra Dot; only valid with no
  open melds.
- **Seven Flowers** (bonus bomb), **Eighteen Arhats** (four declared Kongs + pair).
- The pair may not be formed from one natural tile and one Fei in an exposed meld (no
  exposed pair in this game).

The hand must score at least **5 raw fan** to declare a win. Raw fan above 10 is possible
(bombs stack) but **paid fan is capped at 10**. A self-draw wins on your own draw; a
discard win is taken on an opponent's discarded tile.

### Fan table (KL default)

| Item | Fan |
| --- | --- |
| Self draw | 0 (payments double — see below) |
| Fully concealed discard win | 4 |
| Bonus replacement win (flower/season/animal/face/offered Fei replacement) | 1 |
| Kong replacement win | 1 |
| Rob added Kong | 1 |
| Full Flush (all Dots, no honours) | 0 (configurable 3 for Straits) |
| Mixed One Suit (Dots + honours) | 1 |
| All Sequences | 2 |
| All Triplets | 3 |
| All Ones and Nines | 1 |
| Seven Pairs | 4 |
| All Dots Seven Pairs | 5 |
| Small Three Fundamentals | 6 (plus the two 1-fan set bonuses) |
| Dragon Pong/Kong (each) | 1 |
| Seat wind Pong/Kong | 1 |
| Round wind Pong/Kong | 1 |
| North Pong/Kong | 1 |
| Seat flower / seat season (matching seat number 1/2/3) | 1 each |
| Flower or season number 4 | 1 |
| Offered Fei (exposed bonus) | 1 |
| Each Face / Animal bonus tile | 1 each |
| Complete set of 4 Flowers / 4 Seasons / 4 Faces / 4 Animals | 1 each extra |
| Each Bomb | 10 raw fan (immediate bombs pay a flat 20× stake) |

Honour set bonuses stack: a seat-wind set that is also the round wind (and North in an
East/South/West round) scores each applicable 1-fan item. Bombs add 10 raw fan each.
The engine picks the highest-paying valid decomposition of a winning hand (ties keep the
first deterministic decomposition).

### Bombs (10 raw fan each unless noted)

- **All Honors** — the whole hand is honours.
- **Big Three Fundamentals** — Pongs/Kongs of Red, Green and White + any set + pair.
- **Small Three Fundamentals** — two Fundamental sets + pair of the third (also 6-fan pattern).
- **Big Four Winds** — Pongs/Kongs of all four winds + pair.
- **Small Four Winds** — three wind sets + pair of the fourth wind.
- **Eighteen Arhats** — four declared Kongs + pair.
- **Concealed Hand Win** — discard win on a fully concealed all-Pong/Kong hand.
- **Seven Flowers** — seven flower/season bonus tiles.
- **No Flower Win** — win without any exposed flower, season, animal, face or offered Fei.
- **Moon Grab** — self-draw on the last drawable wall tile.
- **Double Kong / Kong Flower** — win on a consecutive double-Kong replacement chain, or
  after a Kong replacement reveals a bonus and its replacement wins.
- **Four Fei Win** — all four Fei in hand, melds or offered.
- **Heavenly Win** — dealer self-draws before any discard.
- **Earthly Win** — non-dealer wins on the dealer's very first discard.
- **Thirteen Orphans**, **Nine Gates** — rare structural wins.
- **Dangerous bomb discard** — when a bomb win is taken on an honour discard and the
  winner already had at least two open honour Pong/Kong melds, the discarder pays double.

### Immediate bombs (flat 20× stake from each opponent)

- **Opening Four Fei** — dealt all four Fei (checked before bonus replacement).
- **Eight Flowers** — own exposed flowers + seasons reach all eight.
- **Seven Robs One** — you expose the seventh numbered flower/season tile, which is
  transferred to the opponent already holding the other seven, who wins the bomb.

## Payments (stake = 1 by default)

- **Discard win**: discarder pays `paidFan × 2 × stake` (×2 again for dangerous bomb
  discard). Other seats pay nothing.
- **Self draw**: each opponent pays `paidFan × 2 × stake` (self-draw doubles the payment
  in place of a fan).
- **Kong**: as listed above (concealed 4 each, added 2 each, claimed 4 from discarder).
- **Immediate bomb**: each opponent pays 20× stake.
- Win and Kong settlements are recorded separately in the ledger and never merged.
- Sum of all settlements across the three seats is always zero.

## Dealer, rounds and match end

- Dealer keeps the seat after a dealer win and after a drawn hand. Otherwise dealership
  passes to the next seat.
- When dealership passes back to the seat that started the current round, the round wind
  advances **East → South → West**.
- After the West round completes (dealership would pass back to the round's starting
  dealer), the match ends. Match scores are cumulative across all hands.
- The next hand uses a deterministic derived seed unless the server supplies one.

## Out of scope / not implemented in this ruleset

- Bamboo/Characters suits, 4-player mahjong, flowers-as-flowers variants, betting side
  pots, "shooting the moon", instant-win hands beyond those listed, or other regional
  tables that change the tile inventory. Those would be separate rulesets; the engine is
  designed for a single 3-player Dots inventory in `my-3p-kl@1.0.0`.
