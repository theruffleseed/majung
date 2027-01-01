import { schema, t, type SchemaType } from "@colyseus/schema";

/**
 * Colyseus synchronised state is intentionally small: it only mirrors lobby-level
 * presence for debugging and monitoring. Gameplay data never travels through the
 * schema; each seat receives its own sanitized snapshot over a private message.
 */
export const MajungRoomState = schema(
  {
    code: t.string(),
    status: t.string(),
    occupiedSeats: t.number(),
    connectedSeats: t.number(),
  },
  "MajungRoomState",
);
export type MajungRoomState = SchemaType<typeof MajungRoomState>;
