import { WebSocketServer, WebSocket } from "ws";
import type { ClientMessage, ServerMessage, PlayerState } from "../src/types.js";

const PORT = 3001;
const wss = new WebSocketServer({ port: PORT });

interface ConnectedPlayer {
  ws: WebSocket;
  player: PlayerState;
  lastPing: number;
}

const players = new Map<string, ConnectedPlayer>();

console.log(`BS-BBS WebSocket server running on ws://localhost:${PORT}`);

wss.on("connection", (ws) => {
  let playerId: string | null = null;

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
        const connectedPlayer: ConnectedPlayer = {
          ws,
          player: msg.player,
          lastPing: Date.now(),
        };
        players.set(playerId, connectedPlayer);

        // Send current state to new player
        const statePlayers: PlayerState[] = [];
        for (const [, cp] of players) {
          statePlayers.push(cp.player);
        }
        const stateMsg: ServerMessage = {
          type: "state",
          players: statePlayers,
          you: playerId,
        };
        ws.send(JSON.stringify(stateMsg));

        // Broadcast join to others
        broadcast(playerId, {
          type: "player_join",
          player: msg.player,
        });

        console.log(`Player joined: ${msg.player.name} (${playerId}) — ${players.size} online`);
        break;
      }

      case "move": {
        if (!playerId) return;
        const cp = players.get(playerId);
        if (!cp) return;

        cp.player.worldX = msg.worldX;
        cp.player.worldY = msg.worldY;
        cp.player.z = msg.z;

        broadcast(playerId, {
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
        const cp = players.get(playerId);
        if (!cp) return;

        broadcast(playerId, {
          type: "player_chat",
          id: playerId,
          name: cp.player.name,
          text: msg.text,
          worldX: cp.player.worldX,
          worldY: cp.player.worldY,
        });
        break;
      }

      case "ping": {
        if (playerId) {
          const cp = players.get(playerId);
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
      const cp = players.get(playerId);
      players.delete(playerId);
      console.log(`Player left: ${cp?.player.name ?? playerId} — ${players.size} online`);
      broadcast(null, {
        type: "player_left",
        id: playerId,
      });
    }
  });

  ws.on("error", () => {
    // Will trigger close
  });
});

function broadcast(excludeId: string | null, msg: ServerMessage): void {
  const data = JSON.stringify(msg);
  for (const [id, cp] of players) {
    if (id !== excludeId && cp.ws.readyState === WebSocket.OPEN) {
      cp.ws.send(data);
    }
  }
}

// Ping timeout check every 30 seconds
setInterval(() => {
  const now = Date.now();
  for (const [id, cp] of players) {
    if (now - cp.lastPing > 30000) {
      console.log(`Ping timeout: ${cp.player.name}`);
      cp.ws.close();
      players.delete(id);
      broadcast(null, { type: "player_left", id });
    }
  }
}, 30000);
