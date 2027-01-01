export function gameServerUrl(): string {
  const configured = process.env.NEXT_PUBLIC_GAME_SERVER_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  // Same-origin deployments (unified Next + game server) need no configured URL.
  if (typeof window !== "undefined") return window.location.origin;
  return "http://localhost:2567";
}

export interface RoomProbeResult {
  exists: boolean;
  code?: string;
  status?: "LOBBY" | "PLAYING" | "FINISHED" | string;
  occupied?: number;
  connected?: number;
  maxPlayers?: number;
  error?: string;
}

/** Ask the game server whether a room exists and how full it is. */
export async function probeRoom(code: string, signal?: AbortSignal): Promise<RoomProbeResult> {
  try {
    const response = await fetch(`${gameServerUrl()}/rooms/${encodeURIComponent(code)}`, { signal });
    if (response.status === 404) return { exists: false, error: "ROOM_NOT_FOUND" };
    if (!response.ok) return { exists: false, error: "UNAVAILABLE" };
    return (await response.json()) as RoomProbeResult;
  } catch {
    return { exists: false, error: "UNAVAILABLE" };
  }
}

export async function serverHealth(signal?: AbortSignal): Promise<{ ok: boolean; rooms?: number }> {
  try {
    const response = await fetch(`${gameServerUrl()}/health`, { signal });
    if (!response.ok) return { ok: false };
    const body = (await response.json()) as { ok?: boolean; rooms?: number };
    return { ok: body.ok === true, rooms: body.rooms };
  } catch {
    return { ok: false };
  }
}
