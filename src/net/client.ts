import type { GameState, ClientMessage, ServerMessage } from "../types.js";

export interface NetClient {
  sendMove: (worldX: number, worldY: number, z: number) => void;
  sendChat: (text: string) => void;
  sendTyping: (text: string) => void;
  close: () => void;
}

export function createNetClient(
  state: GameState,
  onMessage: (msg: ServerMessage) => void,
  worldSlug: string = "lobby",
): NetClient {
  let ws: WebSocket | null = null;
  let pingInterval: ReturnType<typeof setInterval> | null = null;

  function connect() {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws?world=${encodeURIComponent(worldSlug)}`;

    try {
      ws = new WebSocket(wsUrl);
    } catch {
      // WebSocket connection failed - run in offline mode
      console.log("WebSocket connection failed, running in offline mode");
      return;
    }

    ws.onopen = () => {
      // Send join message
      const joinMsg: ClientMessage = {
        type: "join",
        player: { ...state.player },
      };
      ws?.send(JSON.stringify(joinMsg));

      // Start ping interval
      pingInterval = setInterval(() => {
        if (ws?.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "ping" }));
        }
      }, 5000);
    };

    ws.onmessage = (event) => {
      try {
        const msg: ServerMessage = JSON.parse(event.data as string);
        onMessage(msg);
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onclose = () => {
      if (pingInterval) {
        clearInterval(pingInterval);
        pingInterval = null;
      }
      // Reconnect after delay
      setTimeout(connect, 3000);
    };

    ws.onerror = () => {
      // Will trigger onclose
    };
  }

  connect();

  return {
    sendMove(worldX: number, worldY: number, z: number) {
      if (ws?.readyState === WebSocket.OPEN) {
        const msg: ClientMessage = { type: "move", worldX, worldY, z };
        ws.send(JSON.stringify(msg));
      }
    },

    sendChat(text: string) {
      if (ws?.readyState === WebSocket.OPEN) {
        const msg: ClientMessage = { type: "chat", text };
        ws.send(JSON.stringify(msg));
      }
    },

    sendTyping(text: string) {
      if (ws?.readyState === WebSocket.OPEN) {
        const msg: ClientMessage = { type: "typing", text };
        ws.send(JSON.stringify(msg));
      }
    },

    close() {
      if (pingInterval) {
        clearInterval(pingInterval);
        pingInterval = null;
      }
      if (ws) {
        ws.onclose = null; // Prevent reconnect
        ws.close();
        ws = null;
      }
    },
  };
}
