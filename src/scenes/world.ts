import type { SceneContext, GameState, PlayerState, InputMode, ChatMessage, Bubble, ServerMessage, LayoutConfig } from "../types.js";
import { CHUNK_SIZE, worldSeedFromSlug } from "../types.js";
import { loadIdentity, formatName, type PlayerIdentity } from "../identity.js";
import { renderFrame, hideCursor } from "../render.js";
import { updateChunks, getBiome, getBuildingName } from "../world/chunk.js";
import { movePlayer } from "../player/movement.js";
import { grantXp } from "../player/leveling.js";
import { createNetClient, type NetClient } from "../net/client.js";
import { startTypingGame } from "../minigames/typing.js";

let tickInterval: ReturnType<typeof setInterval> | null = null;
let keyHandler: ((key: string) => void) | null = null;
let gameState: GameState | null = null;
let netClient: NetClient | null = null;
let activeMinigame: { stop: () => void } | null = null;
let currentCtx: SceneContext | null = null;
let currentLayout: LayoutConfig | null = null;
let exploredTiles = new Set<string>();
let lastMoveDirection = { dx: 0, dy: 0 };
let chatDisplayName = ""; // "name#XXXX" for chat log
let typingDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let lastTypingSent = "";

const TICK_MS = 50; // 20 FPS
const PROXIMITY_RADIUS = 30;
const TYPING_DEBOUNCE_MS = 80; // debounce typing broadcasts

/** Whether the world scene is currently in text input mode (chat) */
export function isTextInput(): boolean {
  return gameState?.inputMode === "chat";
}

/** Toggle chat history view */
export function toggleChatHistory(): void {
  if (gameState) gameState.showChatHistory = !gameState.showChatHistory;
}

export function enter(ctx: SceneContext, data?: unknown): void {
  const sceneData = data as { identity?: PlayerIdentity; worldSlug?: string } | undefined;
  const worldSlug = sceneData?.worldSlug ?? "lobby";
  const worldSeed = worldSeedFromSlug(worldSlug);

  // Resolve identity: from scene data, localStorage, or generate a fallback
  const identity: PlayerIdentity = sceneData?.identity
    ?? loadIdentity()
    ?? { name: `player_${Math.random().toString(36).slice(2, 6)}`, discriminator: "0000", id: crypto.randomUUID(), color: "\x1b[36m" };

  // Spawn at the plaza center (chunk 0,0 center = world 32,32)
  // The plaza is a wide open area with guaranteed walkable tiles
  const player: PlayerState = {
    id: identity.id,
    name: identity.name,
    glyph: "@",
    color: identity.color,
    worldX: 32,
    worldY: 34,
    z: 0,
    level: 1,
    xp: 0,
    hp: 100,
    maxHp: 100,
    title: "Intern",
    status: "walking",
  };

  gameState = {
    player,
    remotePlayers: new Map(),
    camera: { x: 0, y: 0 },
    chunks: new Map(),
    chatLog: [],
    bubbles: [],
    inputMode: "move" as InputMode,
    chatInput: "",
    tick: 0,
    showMinimap: true,
    showChatHistory: false,
    worldSeed,
    worldSlug,
  };

  // Store layout
  currentLayout = ctx.layout;

  // Update camera first so we know what's visible
  updateCamera(gameState);

  // Generate initial chunks based on camera view
  updateChunks(gameState.chunks, worldSeed, gameState.camera.x, gameState.camera.y, player.z, currentLayout.viewportW, currentLayout.viewportH);

  // Find walkable spawn
  ensureWalkableSpawn(gameState);

  // Store formatted name for chat
  chatDisplayName = formatName(identity);

  // One warm welcome — no instruction manual
  addSystemMessage(gameState, `Hey ${identity.name}, welcome in. Walk around and say hi to people.`);

  // Store context
  currentCtx = ctx;

  // Connect to server
  connectToServer(gameState);

  // Input handler
  keyHandler = (key: string) => handleInput(ctx, key);
  ctx.stdin.on("data", keyHandler);

  // Start game loop
  tickInterval = setInterval(() => tick(ctx), TICK_MS);
}

export function exit(ctx: SceneContext): void {
  if (tickInterval) {
    clearInterval(tickInterval);
    tickInterval = null;
  }
  if (keyHandler) {
    ctx.stdin.removeListener("data", keyHandler);
    keyHandler = null;
  }
  if (netClient) {
    netClient.close();
    netClient = null;
  }
  gameState = null;
  currentLayout = null;
  exploredTiles = new Set();
  chatDisplayName = "";
  cameraInitialized = false;
  cancelTypingDebounce();
}

// ─── Game loop ────────────────────────────────────────────────────────────────

function tick(ctx: SceneContext): void {
  if (!gameState) return;

  gameState.tick++;

  // Update layout from ctx in case of resize
  currentLayout = ctx.layout;

  // Expire old bubbles
  gameState.bubbles = gameState.bubbles.filter(
    b => gameState!.tick - b.createdTick < b.duration + 20
  );

  // Render
  const frame = renderFrame(gameState, currentLayout);
  ctx.writeFrame(frame);
}

// ─── Input handling ───────────────────────────────────────────────────────────

function handleInput(ctx: SceneContext, key: string): void {
  if (!gameState) return;

  if (gameState.inputMode === "chat") {
    handleChatInput(ctx, key);
    return;
  }

  handleMoveInput(ctx, key);
}

function handleMoveInput(ctx: SceneContext, key: string): void {
  if (!gameState) return;

  let dx = 0, dy = 0;

  switch (key) {
    // WASD
    case "w": case "W": dy = -1; break;
    case "s": case "S": dy = 1; break;
    case "a": case "A": dx = -1; break;
    case "d": case "D": dx = 1; break;
    // Diagonals: QEZC
    case "q": case "Q": dx = -1; dy = -1; break;
    case "z": case "Z": dx = -1; dy = 1; break;
    case "c": case "C": dx = 1; dy = 1; break;
    case "x": case "X": dx = 1; dy = -1; break;
    // Arrow keys (ANSI escape sequences)
    case "\x1b[A": dy = -1; break;
    case "\x1b[B": dy = 1; break;
    case "\x1b[D": dx = -1; break;
    case "\x1b[C": dx = 1; break;
    // Tab: switch to chat mode
    case "\t":
      gameState.inputMode = "chat";
      return;
    // / : quick chat
    case "/":
      gameState.inputMode = "chat";
      return;
    // M: toggle minimap
    case "m": case "M":
      gameState.showMinimap = !gameState.showMinimap;
      return;
    // H: toggle chat history
    case "h": case "H":
      gameState.showChatHistory = !gameState.showChatHistory;
      return;
    // E: interact
    case "e": case "E":
      handleInteract();
      return;
    // Escape: toggle help (bare escape only, not arrow key sequences)
    case "\x1b":
      ctx.navigate("help");
      return;
    // < / > for stairs
    case "<":
      changeFloor(gameState, -1);
      return;
    case ">":
      changeFloor(gameState, 1);
      return;
    default:
      return;
  }

  if (dx !== 0 || dy !== 0) {
    lastMoveDirection = { dx, dy };
    const moved = movePlayer(gameState, dx, dy);
    if (moved) {
      // Update camera first so chunk loading covers the visible area
      updateCamera(gameState);
      // Load chunks for visible area
      updateChunks(
        gameState.chunks,
        gameState.worldSeed,
        gameState.camera.x,
        gameState.camera.y,
        gameState.player.z,
        currentLayout!.viewportW,
        currentLayout!.viewportH,
      );
      // Track exploration
      trackExploration(gameState);
      // Network sync
      netClient?.sendMove(gameState.player.worldX, gameState.player.worldY, gameState.player.z);
    }
  }
}

function handleChatInput(_ctx: SceneContext, key: string): void {
  if (!gameState) return;

  switch (key) {
    case "\r":
    case "\n":
      if (gameState.chatInput.trim()) {
        sendChatMessage(gameState, gameState.chatInput.trim());
      }
      gameState.chatInput = "";
      gameState.inputMode = "move";
      clearTypingBubble(gameState, gameState.player.id);
      cancelTypingDebounce();
      netClient?.sendTyping(""); // clear remote typing bubble
      return;
    case "\x1b":
      gameState.chatInput = "";
      gameState.inputMode = "move";
      clearTypingBubble(gameState, gameState.player.id);
      cancelTypingDebounce();
      // Send empty typing to clear remote bubbles
      netClient?.sendTyping("");
      return;
    case "\x7f":
    case "\b":
      gameState.chatInput = gameState.chatInput.slice(0, -1);
      break;
    default:
      if (key.length === 1 && key.charCodeAt(0) >= 32) {
        gameState.chatInput += key;
      }
      break;
  }

  // Update local typing bubble
  updateLocalTypingBubble(gameState);

  // Debounce network broadcast
  scheduleTypingBroadcast(gameState);
}

/** Update or create the local player's typing bubble. */
function updateLocalTypingBubble(state: GameState): void {
  const text = state.chatInput;
  if (!text) {
    clearTypingBubble(state, state.player.id);
    return;
  }

  // Find existing typing bubble for this player
  const existing = state.bubbles.find(b => b.playerId === state.player.id && b.typing);
  if (existing) {
    existing.text = text;
    existing.worldX = state.player.worldX;
    existing.worldY = state.player.worldY;
    existing.createdTick = state.tick; // keep it fresh
  } else {
    state.bubbles.push({
      playerId: state.player.id,
      playerName: state.player.name,
      text,
      worldX: state.player.worldX,
      worldY: state.player.worldY,
      createdTick: state.tick,
      duration: 9999, // typing bubbles don't expire naturally
      typing: true,
    });
  }
}

/** Remove typing bubble for a given player. */
function clearTypingBubble(state: GameState, playerId: string): void {
  state.bubbles = state.bubbles.filter(b => !(b.playerId === playerId && b.typing));
}

/** Debounce typing broadcasts to avoid flooding the network. */
function scheduleTypingBroadcast(state: GameState): void {
  if (typingDebounceTimer) clearTimeout(typingDebounceTimer);
  typingDebounceTimer = setTimeout(() => {
    if (!state || !netClient) return;
    const text = state.chatInput;
    if (text !== lastTypingSent) {
      lastTypingSent = text;
      netClient.sendTyping(text);
    }
    typingDebounceTimer = null;
  }, TYPING_DEBOUNCE_MS);
}

function cancelTypingDebounce(): void {
  if (typingDebounceTimer) {
    clearTimeout(typingDebounceTimer);
    typingDebounceTimer = null;
  }
  lastTypingSent = "";
}

// ─── Interaction ──────────────────────────────────────────────────────────────

function handleInteract(): void {
  if (!gameState) return;

  const dirs: Array<{ dx: number; dy: number }> = [
    { dx: 0, dy: -1 },
    { dx: 0, dy: 1 },
    { dx: -1, dy: 0 },
    { dx: 1, dy: 0 },
  ];

  if (lastMoveDirection.dx !== 0 || lastMoveDirection.dy !== 0) {
    dirs.unshift(lastMoveDirection);
  }

  for (let i = 0; i < dirs.length; i++) {
    const dir = dirs[i]!;
    const targetX: number = gameState.player.worldX + dir.dx;
    const targetY: number = gameState.player.worldY + dir.dy;
    const chunkX = Math.floor(targetX / CHUNK_SIZE);
    const chunkY = Math.floor(targetY / CHUNK_SIZE);
    const chunkKey = `${chunkX},${chunkY},${gameState.player.z}`;
    const chunk = gameState.chunks.get(chunkKey);
    if (!chunk) continue;

    const localX = ((targetX % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const localY = ((targetY % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const tile = chunk.tiles[localY]?.[localX];

    if (tile?.interactable) {
      performInteraction(tile.interactType ?? "unknown", targetX, targetY);
      return;
    }
  }

  // Silently do nothing — avoid spamming chat with "nothing here" messages
}

function performInteraction(interactType: string, _wx: number, _wy: number): void {
  if (!gameState) return;

  switch (interactType) {
    case "elevator":
      addSystemMessage(gameState, "Elevator: Press < or > to change floors.");
      break;
    case "stairs_up":
      changeFloor(gameState, 1);
      break;
    case "stairs_down":
      changeFloor(gameState, -1);
      break;
    case "computer":
      launchTypingMinigame();
      break;
    case "water_cooler":
      addSystemMessage(gameState, "The water cooler bubbles. A great place for a chat!");
      break;
    case "vending":
      addSystemMessage(gameState, "The vending machine hums. [Coffee Rush coming soon!]");
      break;
    case "coffee":
      addSystemMessage(gameState, "Fresh coffee! You feel energized.");
      gameState.player.hp = Math.min(gameState.player.maxHp, gameState.player.hp + 10);
      break;
    case "sit":
      addSystemMessage(gameState, "You take a seat. Comfortable.");
      break;
    case "terminal":
      addSystemMessage(gameState, "Welcome Terminal: BS-BBS v0.1.0 - The office never closes.");
      break;
    case "notice_board":
      addSystemMessage(gameState, "Notice Board: 'Employee of the month: YOU (soon)'");
      break;
    case "door":
      addSystemMessage(gameState, "The door swings open.");
      break;
    default:
      addSystemMessage(gameState, `You interact with the ${interactType}.`);
      break;
  }
}

// ─── Minigames ────────────────────────────────────────────────────────────────

function launchTypingMinigame(): void {
  if (!gameState || !currentCtx || activeMinigame) return;

  if (tickInterval) {
    clearInterval(tickInterval);
    tickInterval = null;
  }

  if (keyHandler) {
    currentCtx.stdin.removeListener("data", keyHandler);
  }

  gameState.player.status = "in_minigame";
  addSystemMessage(gameState, "Starting Typing Speed Test...");

  activeMinigame = startTypingGame(
    currentCtx.writeFrame,
    currentCtx.stdin,
    (result) => {
      if (!gameState || !currentCtx) return;

      activeMinigame = null;
      gameState.player.status = "walking";

      const xpEarned = result.score > 0 ? Math.floor(result.score / 10) + 50 : 10;
      const levelResult = grantXp(gameState.player, xpEarned);
      addSystemMessage(gameState, `Typing game over! Score: ${result.score} | WPM: ${result.wpm} | +${xpEarned} XP`);
      if (levelResult.leveled) {
        addSystemMessage(gameState, `★ Level up! You are now level ${levelResult.newLevel} - ${gameState.player.title}!`);
      }

      keyHandler = (key: string) => handleInput(currentCtx!, key);
      currentCtx.stdin.on("data", keyHandler);
      tickInterval = setInterval(() => tick(currentCtx!), TICK_MS);
    },
    currentLayout!,
  );
}

// ─── Floor changes ────────────────────────────────────────────────────────────

function changeFloor(state: GameState, delta: number): void {
  const newZ = state.player.z + delta;
  if (newZ < 0) {
    addSystemMessage(state, "You're already on the ground floor.");
    return;
  }

  const cx = Math.floor(state.player.worldX / CHUNK_SIZE);
  const cy = Math.floor(state.player.worldY / CHUNK_SIZE);
  const biome = getBiome(cx, cy);

  if (biome !== "building") {
    addSystemMessage(state, "You can only change floors inside buildings.");
    return;
  }

  state.player.z = newZ;
  state.chunks.clear();
  updateCamera(state);
  updateChunks(state.chunks, state.worldSeed, state.camera.x, state.camera.y, state.player.z, currentLayout!.viewportW, currentLayout!.viewportH);

  const buildingName = getBuildingName(cx, cy);
  addSystemMessage(state, `${delta > 0 ? "↑" : "↓"} Floor ${newZ + 1} - ${buildingName}`);

  grantXp(state.player, 15);
  netClient?.sendMove(state.player.worldX, state.player.worldY, state.player.z);
}

// ─── Camera ───────────────────────────────────────────────────────────────────

let cameraInitialized = false;

function updateCamera(state: GameState): void {
  const vpW = currentLayout!.viewportW;
  const vpH = currentLayout!.viewportH;

  // On first call, center the camera on the player
  if (!cameraInitialized) {
    state.camera.x = state.player.worldX - Math.floor(vpW / 2);
    state.camera.y = state.player.worldY - Math.floor(vpH / 2);
    cameraInitialized = true;
    return;
  }

  // Elliptical dead zone: player can roam freely inside an ellipse
  // centered on the viewport. Camera scrolls when player exits it.
  const radiusX = vpW * 0.25; // semi-axis horizontal
  const radiusY = vpH * 0.25; // semi-axis vertical

  // Player position relative to viewport center
  const centerX = state.camera.x + vpW / 2;
  const centerY = state.camera.y + vpH / 2;
  const dx = state.player.worldX - centerX;
  const dy = state.player.worldY - centerY;

  // Check if player is outside the ellipse: (dx/rx)^2 + (dy/ry)^2 > 1
  const dist = (dx * dx) / (radiusX * radiusX) + (dy * dy) / (radiusY * radiusY);

  if (dist > 1) {
    // Push camera so player lands on the ellipse edge
    const angle = Math.atan2(dy, dx);
    const edgeX = radiusX * Math.cos(angle);
    const edgeY = radiusY * Math.sin(angle);
    state.camera.x = Math.round(state.player.worldX - edgeX - vpW / 2);
    state.camera.y = Math.round(state.player.worldY - edgeY - vpH / 2);
  }
}

// ─── Exploration tracking ─────────────────────────────────────────────────────

function trackExploration(state: GameState): void {
  const key = `${state.player.worldX},${state.player.worldY},${state.player.z}`;
  if (!exploredTiles.has(key)) {
    exploredTiles.add(key);
    if (exploredTiles.size % 100 === 0) {
      const result = grantXp(state.player, 10);
      addSystemMessage(state, `Explored ${exploredTiles.size} tiles! +10 XP`);
      if (result.leveled) {
        addSystemMessage(state, `★ Level up! You are now level ${result.newLevel} - ${state.player.title}!`);
      }
    }
  }
}

// ─── Chat ─────────────────────────────────────────────────────────────────────

function sendChatMessage(state: GameState, text: string): void {
  const msg: ChatMessage = {
    id: crypto.randomUUID(),
    playerId: state.player.id,
    playerName: chatDisplayName,
    text,
    worldX: state.player.worldX,
    worldY: state.player.worldY,
    timestamp: Date.now(),
    type: "proximity",
  };

  state.chatLog.push(msg);
  state.bubbles.push({
    playerId: state.player.id,
    playerName: state.player.name,  // bubbles show short name
    text,
    worldX: state.player.worldX,
    worldY: state.player.worldY,
    createdTick: state.tick,
    duration: 100,
  });
  netClient?.sendChat(text);
}

function addSystemMessage(state: GameState, text: string): void {
  state.chatLog.push({
    id: crypto.randomUUID(),
    playerId: "system",
    playerName: "System",
    text,
    worldX: 0,
    worldY: 0,
    timestamp: Date.now(),
    type: "system",
  });
  if (state.chatLog.length > 200) {
    state.chatLog = state.chatLog.slice(-100);
  }
}

// ─── Network ──────────────────────────────────────────────────────────────────

function connectToServer(state: GameState): void {
  netClient = createNetClient(state, (msg: ServerMessage) => {
    handleServerMessage(state, msg);
  }, state.worldSlug);
}

function handleServerMessage(state: GameState, msg: ServerMessage): void {
  switch (msg.type) {
    case "state":
      state.remotePlayers.clear();
      for (const p of msg.players) {
        if (p.id !== state.player.id) {
          state.remotePlayers.set(p.id, p);
        }
      }
      if (msg.you) {
        state.player.id = msg.you;
      }
      // Restore saved position from server (persists across refreshes/reconnects)
      if (msg.savedPosition) {
        state.player.worldX = msg.savedPosition.worldX;
        state.player.worldY = msg.savedPosition.worldY;
        state.player.z = msg.savedPosition.z;
        // Re-center camera on restored position and reload chunks
        cameraInitialized = false;
        updateCamera(state);
        updateChunks(state.chunks, state.worldSeed, state.camera.x, state.camera.y, state.player.z, currentLayout!.viewportW, currentLayout!.viewportH);
        ensureWalkableSpawn(state);
      }
      break;
    case "player_join":
      if (msg.player.id !== state.player.id) {
        state.remotePlayers.set(msg.player.id, msg.player);
        addSystemMessage(state, `${msg.player.name} connected.`);
      }
      break;
    case "player_left":
      const leftPlayer = state.remotePlayers.get(msg.id);
      state.remotePlayers.delete(msg.id);
      if (leftPlayer) {
        addSystemMessage(state, `${leftPlayer.name} disconnected.`);
      }
      break;
    case "player_move":
      const movingPlayer = state.remotePlayers.get(msg.id);
      if (movingPlayer) {
        movingPlayer.worldX = msg.worldX;
        movingPlayer.worldY = msg.worldY;
        movingPlayer.z = msg.z;
      }
      break;
    case "player_chat": {
      const dist = Math.hypot(msg.worldX - state.player.worldX, msg.worldY - state.player.worldY);
      if (dist <= PROXIMITY_RADIUS) {
        // Remove any typing bubble for this player (they finalized their message)
        clearTypingBubble(state, msg.id);

        state.chatLog.push({
          id: crypto.randomUUID(),
          playerId: msg.id,
          playerName: msg.name,
          text: msg.text,
          worldX: msg.worldX,
          worldY: msg.worldY,
          timestamp: Date.now(),
          type: "proximity",
        });
        state.bubbles.push({
          playerId: msg.id,
          playerName: msg.name,
          text: msg.text,
          worldX: msg.worldX,
          worldY: msg.worldY,
          createdTick: state.tick,
          duration: 100,
        });
      }
      break;
    }
    case "player_typing": {
      const dist = Math.hypot(msg.worldX - state.player.worldX, msg.worldY - state.player.worldY);
      if (dist <= PROXIMITY_RADIUS) {
        if (!msg.text) {
          // Empty text = stopped typing
          clearTypingBubble(state, msg.id);
        } else {
          // Update or create typing bubble for this remote player
          const existing = state.bubbles.find(b => b.playerId === msg.id && b.typing);
          if (existing) {
            existing.text = msg.text;
            existing.worldX = msg.worldX;
            existing.worldY = msg.worldY;
            existing.createdTick = state.tick;
          } else {
            // Look up remote player name
            const rp = state.remotePlayers.get(msg.id);
            state.bubbles.push({
              playerId: msg.id,
              playerName: rp?.name ?? "???",
              text: msg.text,
              worldX: msg.worldX,
              worldY: msg.worldY,
              createdTick: state.tick,
              duration: 9999,
              typing: true,
            });
          }
        }
      }
      break;
    }
    case "pong":
      break;
  }
}

// ─── Spawn ────────────────────────────────────────────────────────────────────

function ensureWalkableSpawn(state: GameState): void {
  const cx = Math.floor(state.player.worldX / CHUNK_SIZE);
  const cy = Math.floor(state.player.worldY / CHUNK_SIZE);
  const key = `${cx},${cy},${state.player.z}`;
  const chunk = state.chunks.get(key);
  if (!chunk) return;

  const lx = ((state.player.worldX % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const ly = ((state.player.worldY % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const tile = chunk.tiles[ly]?.[lx];

  if (!tile?.walkable) {
    for (let r = 1; r < 30; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const tlx = lx + dx;
          const tly = ly + dy;
          if (tlx < 0 || tlx >= CHUNK_SIZE || tly < 0 || tly >= CHUNK_SIZE) continue;
          const t = chunk.tiles[tly]?.[tlx];
          if (t?.walkable) {
            state.player.worldX += dx;
            state.player.worldY += dy;
            return;
          }
        }
      }
    }
  }
}
