/**
 * WorldDO — Durable Object that manages a single BS-BBS world.
 *
 * Each world (identified by slug) gets its own DO instance.
 * The DO handles WebSocket connections, player presence, and chat relay.
 * This is a direct port of server/index.ts logic into the DO model.
 */

import type { PlayerState, ClientMessage, ServerMessage } from "../src/types.js";

interface ConnectedPlayer {
  ws: WebSocket;
  player: PlayerState;
  lastPing: number;
  lastTypingBroadcast: number;
}

export class WorldDO implements DurableObject {
  private players = new Map<string, ConnectedPlayer>();
  private state: DurableObjectState;

  constructor(state: DurableObjectState, _env: unknown) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Health check
    if (url.pathname === "/health") {
      return Response.json({
        players: this.players.size,
        status: "ok",
      });
    }

    // WebSocket upgrade
    if (request.headers.get("Upgrade") === "websocket") {
      const pair = new WebSocketPair();
      const [client, server] = [pair[0], pair[1]];

      this.state.acceptWebSocket(server);

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response("Expected WebSocket", { status: 400 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") return;

    let msg: ClientMessage;
    try {
      msg = JSON.parse(message);
    } catch {
      return;
    }

    switch (msg.type) {
      case "join": {
        const playerId = msg.player.id;

        // Check for saved position in DO storage
        const savedPos = await this.state.storage.get<{ worldX: number; worldY: number; z: number }>(`pos:${playerId}`);

        // If we have a saved position, update the joining player's state
        if (savedPos) {
          msg.player.worldX = savedPos.worldX;
          msg.player.worldY = savedPos.worldY;
          msg.player.z = savedPos.z;
        }

        const connectedPlayer: ConnectedPlayer = {
          ws,
          player: msg.player,
          lastPing: Date.now(),
          lastTypingBroadcast: 0,
        };
        this.players.set(playerId, connectedPlayer);

        // Tag the WebSocket with playerId so we can identify it after hibernation
        (ws as any).serializeAttachment(playerId);

        this.state.setWebSocketAutoResponse(
          new WebSocketRequestResponsePair("ping", JSON.stringify({ type: "pong" }))
        );

        // Send current state to new player (include saved position if found)
        const statePlayers: PlayerState[] = [];
        for (const [, cp] of this.players) {
          statePlayers.push(cp.player);
        }
        const stateMsg: ServerMessage = {
          type: "state",
          players: statePlayers,
          you: playerId,
          ...(savedPos ? { savedPosition: savedPos } : {}),
        };
        ws.send(JSON.stringify(stateMsg));

        // Broadcast join to others (with corrected position)
        this.broadcast(playerId, { type: "player_join", player: msg.player });
        break;
      }

      case "move": {
        const playerId = this.getPlayerId(ws);
        if (!playerId) return;
        const cp = this.players.get(playerId);
        if (!cp) return;

        cp.player.worldX = msg.worldX;
        cp.player.worldY = msg.worldY;
        cp.player.z = msg.z;

        // Persist position to DO storage (non-blocking)
        this.state.storage.put(`pos:${playerId}`, {
          worldX: msg.worldX,
          worldY: msg.worldY,
          z: msg.z,
        });

        this.broadcast(playerId, {
          type: "player_move",
          id: playerId,
          worldX: msg.worldX,
          worldY: msg.worldY,
          z: msg.z,
        });
        break;
      }

      case "chat": {
        const playerId = this.getPlayerId(ws);
        if (!playerId) return;
        const cp = this.players.get(playerId);
        if (!cp) return;

        this.broadcast(playerId, {
          type: "player_chat",
          id: playerId,
          name: cp.player.name,
          text: msg.text,
          worldX: cp.player.worldX,
          worldY: cp.player.worldY,
        });
        break;
      }

      case "typing": {
        const playerId = this.getPlayerId(ws);
        if (!playerId) return;
        const cp = this.players.get(playerId);
        if (!cp) return;

        // Rate limit: max ~10/sec per player
        const now = Date.now();
        if (now - cp.lastTypingBroadcast < 100) break;
        cp.lastTypingBroadcast = now;

        this.broadcast(playerId, {
          type: "player_typing",
          id: playerId,
          text: msg.text,
          worldX: cp.player.worldX,
          worldY: cp.player.worldY,
        });
        break;
      }

      case "ping": {
        const playerId = this.getPlayerId(ws);
        if (playerId) {
          const cp = this.players.get(playerId);
          if (cp) cp.lastPing = Date.now();
        }
        ws.send(JSON.stringify({ type: "pong" }));
        break;
      }
    }
  }

  webSocketClose(ws: WebSocket, _code: number, _reason: string, _wasClean: boolean): void {
    const playerId = this.getPlayerId(ws);
    if (playerId) {
      this.players.delete(playerId);
      this.broadcast(null, { type: "player_left", id: playerId });
    }
  }

  webSocketError(ws: WebSocket): void {
    const playerId = this.getPlayerId(ws);
    if (playerId) {
      this.players.delete(playerId);
      this.broadcast(null, { type: "player_left", id: playerId });
    }
  }

  private getPlayerId(ws: WebSocket): string | null {
    // Try attachment first (survives hibernation)
    try {
      const attached = (ws as any).deserializeAttachment();
      if (attached && typeof attached === "string" && this.players.has(attached)) {
        // Update the ws reference in case it changed after hibernation
        const cp = this.players.get(attached)!;
        cp.ws = ws;
        return attached;
      }
    } catch {
      // No attachment, fall through
    }
    // Fallback: reference comparison
    for (const [id, cp] of this.players) {
      if (cp.ws === ws) return id;
    }
    return null;
  }

  private broadcast(excludeId: string | null, msg: ServerMessage): void {
    const data = JSON.stringify(msg);
    for (const [id, cp] of this.players) {
      if (id !== excludeId) {
        try {
          cp.ws.send(data);
        } catch {
          // Dead connection, will be cleaned up on close
        }
      }
    }
  }
}
