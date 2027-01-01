import type { IncomingMessage, Server as HttpServer, ServerResponse } from "node:http";
import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import type express from "express";
import { MY_3P_KL_V1 } from "@maju-ng/rulesets";
import { PROTOCOL_VERSION, ROOM_NAME } from "@maju-ng/shared-types";
import { normalizeRoomCode } from "./codes";
import { NoopPersistence, type Persistence } from "./persistence";
import { MahjongRoom, activeRoomCount, describeRoom, setDefaultPersistence } from "./room";

export const SERVER_VERSION = "0.1.0";

export interface CreateServerOptions {
  persistence?: Persistence;
  /** Public URL of the web app, used by /invite/:code redirects. */
  webAppUrl?: string;
  /** Disable Colyseus's startup banner (useful in tests). */
  greet?: boolean;
  /**
   * Scale factor for room action timers. Leave at 1 in production; timed
   * integration tests pass a small value to exercise timeout paths quickly.
   */
  timerScale?: number;
  /**
   * Share an existing HTTP server instead of letting Colyseus create and bind
   * its own. Used by the unified Next + game-server entry point.
   */
  httpServer?: HttpServer;
  /**
   * Handler for requests that are not Colyseus HTTP routes. When provided, it
   * replaces the default JSON 404 and receives every non-game request.
   */
  fallback?: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>;
}

export interface GameServerHandle {
  server: Server;
  transport: WebSocketTransport;
  persistence: Persistence;
}

/**
 * Build a Colyseus server with the Maju-ng room, health endpoint and room probe
 * endpoint. The transport owns its HTTP server; call `server.listen(port, host)`.
 */
export function createGameServer(options: CreateServerOptions = {}): GameServerHandle {
  const persistence = options.persistence ?? new NoopPersistence();
  setDefaultPersistence(persistence);
  const startedAt = Date.now();
  const webAppUrl = options.webAppUrl ?? process.env.WEB_APP_URL;

  const transport = options.httpServer
    ? new WebSocketTransport({ noServer: true })
    : new WebSocketTransport();
  if (options.httpServer) {
    transport.attachToServer(options.httpServer);
  }
  const configureExpress = (app: express.Application): void => {
    app.disable("x-powered-by");

    app.get("/health", (_req, res) => {
      res.json({
        ok: true,
        service: "maju-ng-game-server",
        version: SERVER_VERSION,
        protocolVersion: PROTOCOL_VERSION,
        rooms: activeRoomCount(),
        ruleset: { id: MY_3P_KL_V1.id, name: MY_3P_KL_V1.name, version: MY_3P_KL_V1.version },
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
        time: new Date().toISOString(),
      });
    });

    app.get("/rooms/:code", async (req, res) => {
      const code = normalizeRoomCode(req.params.code);
      if (!code) {
        res.status(400).json({ exists: false, error: "BAD_CODE" });
        return;
      }
      const room = await describeRoom(code);
      if (!room.exists) {
        res.status(404).json(room);
        return;
      }
      res.json(room);
    });

    app.get("/invite/:code", (req, res) => {
      const code = normalizeRoomCode(req.params.code);
      if (!code) {
        res.status(400).json({ error: "BAD_CODE" });
        return;
      }
      if (!webAppUrl) {
        res.json({ code, joinUrl: null, note: "WEB_APP_URL is not configured." });
        return;
      }
      res.redirect(302, `${webAppUrl.replace(/\/$/, "")}/join?code=${code}`);
    });

    if (options.fallback) {
      const fallback = options.fallback;
      // Register a real root route so Colyseus does not claim GET / for itself.
      app.get("/", (req, res, next) => {
        Promise.resolve(fallback(req, res)).catch(next);
      });
      app.use((req, res, next) => {
        Promise.resolve(fallback(req, res)).catch(next);
      });
    } else {
      app.use((_req, res) => {
        res.status(404).json({ error: "NOT_FOUND" });
      });
    }
  };

  const server = new Server({
    transport,
    express: configureExpress,
    greet: options.greet ?? process.env.NODE_ENV !== "test",
  });
  if (options.timerScale !== undefined && options.timerScale !== 1) {
    const scale = Math.max(0.001, options.timerScale);
    class TimedMahjongRoom extends MahjongRoom {
      override timingScale = scale;
    }
    server.define(ROOM_NAME, TimedMahjongRoom);
  } else {
    server.define(ROOM_NAME, MahjongRoom);
  }

  return { server, transport, persistence };
}
