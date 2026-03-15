import { WebSocketServer, WebSocket } from "ws";
import type { IncomingMessage } from "http";
import type { ClientMessage, ServerMessage, PlayerState } from "../src/types.js";

const PORT = 3001;
const wss = new WebSocketServer({ port: PORT });

interface ConnectedPlayer {
  ws: WebSocket;
  player: PlayerState;
  lastPing: number;
  lastTypingBroadcast: number;
}

interface WorldState {
  slug: string;
  players: Map<string, ConnectedPlayer>;
  savedPositions: Map<string, { worldX: number; worldY: number; z: number }>;
}

const worlds = new Map<string, WorldState>();

/** Get or create a world by slug. */
function getOrCreateWorld(slug: string): WorldState {
  let world = worlds.get(slug);
  if (!world) {
    world = { slug, players: new Map(), savedPositions: new Map() };
    worlds.set(slug, world);
    console.log(`World created: "${slug}" (${worlds.size} active worlds)`);
  }
  return world;
}

/** Clean up empty worlds. */
function cleanupWorld(slug: string): void {
  const world = worlds.get(slug);
  if (world && world.players.size === 0) {
    worlds.delete(slug);
    console.log(`World removed: "${slug}" (${worlds.size} active worlds)`);
  }
}

/** Parse world slug from WebSocket upgrade request URL. */
function parseWorldSlug(req: IncomingMessage): string {
  const url = new URL(req.url ?? "/ws", `http://${req.headers.host ?? "localhost"}`);
  return url.searchParams.get("world") ?? "lobby";
}

console.log(`BS-BBS WebSocket server running on ws://localhost:${PORT}`);

wss.on("connection", (ws, req) => {
  let playerId: string | null = null;
  const worldSlug = parseWorldSlug(req);
  const world = getOrCreateWorld(worldSlug);

  ws.on("message", (data) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }

    switch (msg.type) {
      case "join": {
        playerId = msg.player.id;

        // Check for saved position
        const savedPos = world.savedPositions.get(playerId);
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
        world.players.set(playerId, connectedPlayer);

        // Send current state to new player (include saved position if found)
        const statePlayers: PlayerState[] = [];
        for (const [, cp] of world.players) {
          statePlayers.push(cp.player);
        }
        const stateMsg: ServerMessage = {
          type: "state",
          players: statePlayers,
          you: playerId,
          ...(savedPos ? { savedPosition: savedPos } : {}),
        };
        ws.send(JSON.stringify(stateMsg));

        // Broadcast join to others in the same world (with corrected position)
        broadcastToWorld(world, playerId, {
          type: "player_join",
          player: msg.player,
        });

        console.log(`Player joined: ${msg.player.name} (${playerId}) in world "${worldSlug}" — ${world.players.size} online`);
        break;
      }

      case "move": {
        if (!playerId) return;
        const cp = world.players.get(playerId);
        if (!cp) return;

        cp.player.worldX = msg.worldX;
        cp.player.worldY = msg.worldY;
        cp.player.z = msg.z;

        // Persist position in memory (survives reconnect within same server session)
        world.savedPositions.set(playerId, {
          worldX: msg.worldX,
          worldY: msg.worldY,
          z: msg.z,
        });

        broadcastToWorld(world, playerId, {
          type: "player_move",
          id: playerId,
          worldX: msg.worldX,
          worldY: msg.worldY,
          z: msg.z,
        });
        break;
      }

      case "chat": {
        if (!playerId) return;
        const cp = world.players.get(playerId);
        if (!cp) return;

        broadcastToWorld(world, playerId, {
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
        if (!playerId) return;
        const cp = world.players.get(playerId);
        if (!cp) return;

        // Rate limit: max ~10/sec per player
        const now = Date.now();
        if (now - cp.lastTypingBroadcast < 100) break;
        cp.lastTypingBroadcast = now;

        broadcastToWorld(world, playerId, {
          type: "player_typing",
          id: playerId,
          text: msg.text,
          worldX: cp.player.worldX,
          worldY: cp.player.worldY,
        });
        break;
      }

      case "ping": {
        if (playerId) {
          const cp = world.players.get(playerId);
          if (cp) cp.lastPing = Date.now();
        }
        const pong: ServerMessage = { type: "pong" };
        ws.send(JSON.stringify(pong));
        break;
      }
    }
  });

  ws.on("close", () => {
    if (playerId) {
      const cp = world.players.get(playerId);
      world.players.delete(playerId);
      console.log(`Player left: ${cp?.player.name ?? playerId} from world "${worldSlug}" — ${world.players.size} online`);
      broadcastToWorld(world, null, {
        type: "player_left",
        id: playerId,
      });
      cleanupWorld(worldSlug);
    }
  });

  ws.on("error", () => {
    // Will trigger close
  });
});

function broadcastToWorld(world: WorldState, excludeId: string | null, msg: ServerMessage): void {
  const data = JSON.stringify(msg);
  for (const [id, cp] of world.players) {
    if (id !== excludeId && cp.ws.readyState === WebSocket.OPEN) {
      cp.ws.send(data);
    }
  }
}

// Ping timeout check every 30 seconds
setInterval(() => {
  const now = Date.now();
  for (const [slug, world] of worlds) {
    for (const [id, cp] of world.players) {
      if (now - cp.lastPing > 30000) {
        console.log(`Ping timeout: ${cp.player.name} in world "${slug}"`);
        cp.ws.close();
        world.players.delete(id);
        broadcastToWorld(world, null, { type: "player_left", id });
      }
    }
    cleanupWorld(slug);
  }
}, 30000);
