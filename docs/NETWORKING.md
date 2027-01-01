# Networking protocol

Transport: Colyseus 0.18 over WebSocket (`@colyseus/ws-transport` on the server, `@colyseus/sdk`
in the browser). Protocol version: `1` (`PROTOCOL_VERSION` in `@maju-ng/shared-types`).

## Join handshake

1. The browser creates or joins with `playerId`, `name`, `avatar` and `protocolVersion`.
   - Create: `sdk.create("majung", options)` → server generates a six-character room code.
   - Join: `sdk.joinById(code, options)` (from an invite link or the code form).
2. The server's `onAuth` validates the payload:
   - Unknown `playerId`: allowed only while the room is in `LOBBY` and a seat is free, otherwise
     `ALREADY_STARTED` / `ROOM_FULL`.
   - Known `playerId`: requires the matching `resumeKey`. A connected seat answers `SEAT_IN_USE`;
     an offline seat is rebound to the new connection (`takeover`) and any pending reconnection
     for the old socket is rejected. A wrong key answers `AUTH_FAILED`.
   - A protocol mismatch answers `PROTOCOL_MISMATCH`.
   Colyseus `maxClients` is 4 (three seats plus one handshake slot) so matchmaking never masks
   these codes with a generic "room is locked". The authoritative seat limit is enforced in
   `onAuth`/`onJoin`.
3. Immediately after the join promise resolves, the client sends the `sync` message. The server
   answers `welcome` with `playerId`, `seat`, `isHost`, `resumeKey`, the current `LobbyView` and,
   if a match is running, the first `GameSnapshot`. (Sending `welcome` after an explicit `sync`
   avoids racing the SDK's message handler registration.)

## Channels

Every channel is named after the `type` field of the shared-types union and carries the rest of
the object. Helpers `ClientMessageBody<T>` / `ServerMessageBody<T>` type the two sides.

Client → server (`ClientMessage`):

| Channel | Body | Who / when |
| --- | --- | --- |
| `sync` | `{}` | any member, after join/reconnect |
| `profile` | `{ name, avatar }` | lobby only; sanitised and normalised on the server |
| `ready` | `{ ready }` | lobby only |
| `settings` | `{ settings: { turnSeconds?, nextHandSeconds? } }` | host, lobby only |
| `start-match` | `{}` | host, lobby, 3 seated/connected, non-host ready |
| `action` | `{ action, requestId? }` | playing seat; see engine actions |
| `next-hand` | `{}` | playing, after a hand when match is not complete; unanimous vote among connected seats starts early |
| `rematch` | `{}` | finished match; unanimous vote starts a fresh match |
| `chat` | `{ kind: "quick", quickId }` or `{ kind: "text", text }` | any member; 4 messages per 5 s |
| `reaction` | `{ id }` | any member; one per 500 ms |
| `ping` | `{ t }` | any member |

`action.action` is one of `DISCARD`, `OFFER_FEI`, `KONG`, `WIN`, `CLAIM_RESPONSE`,
`ROBBERY_RESPONSE`. The server injects the sender's seat; a seat field from the client is
ignored. Engine rejections come back as `error` with `requestId` echoed.

Server → client (`ServerMessage`):

| Channel | Body |
| --- | --- |
| `welcome` | `{ protocolVersion, playerId, seat, isHost, resumeKey, room, snapshot? }` |
| `lobby` | `{ room: LobbyView }` (broadcast on any membership/ready/settings change) |
| `snapshot` | `{ snapshot: GameSnapshot }` (private, after every state change) |
| `chat` | `{ message: ChatMessage }` |
| `reaction` | `{ reaction: ReactionMessage }` |
| `error` | `{ code: ProtocolErrorCode, message, requestId? }` |
| `pong` | `{ t, serverNow }` |

`GameSnapshot` contains the seat-sanitised `ClientGameState`, `choices` (`selfActions`,
`claimOption`, `robberyCanWin` for this seat), `serverNow`, and absolute `turnDeadlineAt` /
`resultDeadlineAt` epoch milliseconds when relevant.

## What the server never sends

- The full `GameState`, wall order, `seed`, or `wallHead`/`wallTail`.
- Another seat's hand, hand contents, or private draw / bonus-replacement tile.
  `sanitizeEventForSeat` strips `seed` from `GAME_CREATED` and hides `tile` on other seats'
  `TILE_DRAWN` / `BONUS_REPLACED` events before they enter `recentEvents`.
- Other seats' claim options or win previews; only the viewer's own `claimOption` /
  `selfActions` / `robberyCanWin` are included.

## Reconnection

Two layers:

1. **Socket drop (≤ 45 s).** Colyseus fires `onDrop`; the server marks the seat disconnected,
   pushes a fresh lobby/snapshot, and calls `allowReconnection(client, 45)`. The SDK retries
   automatically (its default `minUptime` is 5 s). On success `onReconnect` marks the seat
   connected and rebroadcasts; the client re-sends `sync`. The game continues in the meantime
   with server timers.
2. **Reload, or after the grace window.** The client keeps `room.reconnectionToken` in
   `sessionStorage` and `{ playerId, resumeKey }` in `localStorage`. On mount it tries
   `client.reconnect(token)`; if that fails it calls `joinById(code, { playerId, resumeKey, ... })`.
   The server rebinds the offline seat, kicks any stale socket, and returns a new `welcome`.

## Rate limits and validation

Each session has a token bucket (capacity 40, refill 20/s) plus chat/reaction limits. All payloads
are validated by shape on the server before reaching the engine; malformed input returns
`BAD_REQUEST`. Unknown messages are not registered in the room's `messages` map and therefore
cannot reach game logic.

## HTTP endpoints (same port as WebSocket)

- `GET /health` → service status, protocol version, active room count, ruleset id/version.
- `GET /rooms/:code` → `{ exists, code, status, occupied, connected, maxPlayers, createdAt }` or
  404. Used by the join screen to explain "room not found" / "room full" before connecting.
- `GET /invite/:code` → 302 redirect to `${WEB_APP_URL}/join?code=CODE` when `WEB_APP_URL` is set.
- `GET /__healthcheck` → Colyseus built-in health route.
- CORS for matchmaker HTTP calls is provided by Colyseus's default router headers.

## Environment

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `2567` | HTTP + WebSocket port |
| `HOST` | `0.0.0.0` | Bind address |
| `WEB_APP_URL` | – | Public web URL for invite redirects |
| `NEXT_PUBLIC_GAME_SERVER_URL` | `http://localhost:2567` (web build) | Server URL the browser connects to |
| `DATABASE_URL` | – | Enables Prisma persistence when the client is generated; the Docker image runs `prisma migrate deploy` on start when set |
