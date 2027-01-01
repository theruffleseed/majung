# Product

## What it is

Maju-ng is a browser-based, three-player Malaysian mahjong game. Three friends open a room, share
a link, and play a full match (East, South and West rounds) with an authoritative server, 3D
avatars and a table that works on phones and laptops. No install, no account, no app store.

## Who it is for

Malaysian players who already know three-player mahjong (Dots, Fei, flowers and seasons) and
want a quick table with friends who are not in the same room. The default ruleset is the KL
Edition from Jom Mahjong's guide, documented in [GAME_RULES.md](./GAME_RULES.md) and
[RULESET_DECISIONS.md](./RULESET_DECISIONS.md).

## Core flow

1. **Home** — enter a display name, optionally change your avatar, then create a room or enter a
   six-character room code. Invite links open the join screen with the code filled in.
2. **Room lobby** — the host shares the room code or a WhatsApp invite link. Three seats fill up;
   guests mark themselves ready; the host starts the match. The host can set the turn timer
   (15, 25 or 40 seconds) and the delay between hands (5–120 seconds).
3. **Table** — 3D table seen from the player's seat: your tiles at the bottom, the other two
   seats across, discards and melds in the middle. Contextual buttons for Win, Kong, Pong, Chow,
   Pass and Offer Fei appear only when legal. Tap a tile once to lift it, then tap it again to
   discard. A short-turn countdown, quick chat and reactions sit around the table.
4. **Hand result** — winner, fan breakdown, Bombs, settlements and running scores. The next hand
   starts after the configured delay, or immediately when every connected player presses Ready.
5. **Match result** — final scores and a rematch vote. A rematch starts a new match with East at
   seat 0.

## Rules the player can see

- In-table `Rules` sheet summarising tile set, claims, Fei, minimum fan (5), paid cap (10), Kong
  and bomb payments, and how the match ends.
- A `Fan breakdown` list on the result screen shows the exact fan items and bombs used by the
  engine for that hand.

## Fair play and safety

- Server-authoritative: clients send intents, the server validates and answers with sanitised
  snapshots. Cheating by editing the client cannot reveal hidden tiles or change outcomes.
- Disconnects are held for 45 seconds for seamless reconnection; afterwards a seat can be resumed
  with the stored resume key. Server timers keep the table moving (auto-discard, auto-pass).
- Guest-only: no accounts, no uploads, no voice. Chat is plain text capped at 100 characters and
  rate-limited; quick chat and reactions are fixed lists.

## Mobile and accessibility

- Mobile-first layout with touch-sized controls, safe-area padding and a hand strip that scrolls
  when 14 tiles do not fit.
- A 2D table view is available automatically when WebGL is unavailable and can be forced in
  Settings. Reduced-motion preference reduces animation.
- Installable PWA with an offline shell for the home and lobby screens; live play needs a network
  connection and shows a reconnect banner when the socket drops.
- Colour is never the only signal: melds show text labels (Pong, Chow, Kong), Fei badges include
  a letter, and seat names are always shown.

## Optional 18+ avatar physics

Off by default. A player can confirm they are an adult in Settings to enable a soft-body layer
on their own avatar rendered locally only. See [AVATAR_SYSTEM.md](./AVATAR_SYSTEM.md#optional-adult-only-soft-body-layer-natupy).

## Non-goals for this milestone

- Four-player mahjong, other tile sets, tournaments, rankings, accounts, friends lists.
- Real money or payments. Scores are tracked in points at stake 1.
- Voice chat and text chat moderation beyond sanitisation and rate limits.
