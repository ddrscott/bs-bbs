// ─── Phaser World Scene ──────────────────────────────────────────────────────
// Renders the BS-BBS world using Phaser 3 with ASCII tile aesthetics and
// smooth sub-pixel camera scrolling.

import Phaser from "phaser";
import type { GameState, PlayerState, InputMode, ChatMessage, Bubble, ServerMessage } from "../../types.js";
import { CHUNK_SIZE, worldSeedFromSlug } from "../../types.js";
import { loadIdentity, formatName, type PlayerIdentity } from "../../identity.js";
import { updateChunks, getCityBiome, getBuildingNameAt } from "../../world/chunk.js";
import { movePlayer } from "../../player/movement.js";
import { grantXp } from "../../player/leveling.js";
import { createNetClient, type NetClient } from "../../net/client.js";
import { createGlyphAtlas, type GlyphAtlas } from "../../rendering/glyph-atlas.js";
import { parseFgColor, parseBgColor, parsePlayerColor } from "../../colors.js";

// ─── Types ───────────────────────────────────────────────────────────────────

interface PlayerVisual {
  container: Phaser.GameObjects.Container;
  glyphSprite: Phaser.GameObjects.Sprite;
  nameText: Phaser.GameObjects.Text;
  targetX: number;
  targetY: number;
}

interface BubbleVisual {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Rectangle;
  text: Phaser.GameObjects.Text;
}

export interface WorldSceneData {
  identity: PlayerIdentity;
  worldSlug: string;
  chatOverlay: ChatOverlayAPI;
  statusBar: StatusBarAPI;
}

export interface ChatOverlayAPI {
  addMessage(msg: ChatMessage): void;
  setInputMode(mode: InputMode, text?: string): void;
  show(): void;
  hide(): void;
}

export interface StatusBarAPI {
  update(state: GameState): void;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const MOVE_REPEAT_MS = 100;
const LERP_SPEED = 0.15;
const PROXIMITY_RADIUS = 30;
const TYPING_DEBOUNCE_MS = 80;
// Tilemap covers 4x4 chunks — enough buffer for smooth scrolling
const BUFFER_TILES = 128;

const FONT_STYLE: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: "'Roboto Mono', monospace",
  fontSize: "12px",
  color: "#ffffff",
};

// ─── Scene ───────────────────────────────────────────────────────────────────

export class WorldScene extends Phaser.Scene {
  // Atlas
  private atlas!: GlyphAtlas;

  // Tilemap — uses TWO separate tilemaps to avoid GID conflicts
  private bgMap!: Phaser.Tilemaps.Tilemap;
  private fgMap!: Phaser.Tilemaps.Tilemap;
  private bgLayer!: Phaser.Tilemaps.TilemapLayer;
  private fgLayer!: Phaser.Tilemaps.TilemapLayer;
  private originWX = 0;
  private originWY = 0;
  // Track which chunks have been written to the tilemap
  private writtenChunks = new Set<string>();

  // Game state
  private gameState!: GameState;
  private netClient: NetClient | null = null;
  private exploredTiles = new Set<string>();
  private chatDisplayName = "";

  // Player visuals
  private localPlayer!: PlayerVisual;
  private remoteVisuals = new Map<string, PlayerVisual>();

  // Bubbles
  private bubbleVisuals: Array<{ bubble: Bubble; visual: BubbleVisual }> = [];

  // Input state
  private moveKeys = new Set<string>();
  private lastMoveTime = 0;
  private lastMoveDirection = { dx: 0, dy: 0 };

  // Typing
  private typingDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTypingSent = "";

  // External UI
  private chatOverlay!: ChatOverlayAPI;
  private statusBar!: StatusBarAPI;

  // Chat input handler ref for cleanup
  private chatInputHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor() {
    super({ key: "world" });
  }

  init(data: WorldSceneData): void {
    this.chatOverlay = data.chatOverlay;
    this.statusBar = data.statusBar;

    const worldSlug = data.worldSlug ?? "lobby";
    const worldSeed = worldSeedFromSlug(worldSlug);
    const identity = data.identity
      ?? loadIdentity()
      ?? { name: `player_${Math.random().toString(36).slice(2, 6)}`, discriminator: "0000", id: crypto.randomUUID(), color: "\x1b[36m" };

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

    this.gameState = {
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

    this.chatDisplayName = formatName(identity);
    this.exploredTiles = new Set();
    this.writtenChunks = new Set();
  }

  create(): void {
    const state = this.gameState;

    // 1. Generate glyph atlas
    this.atlas = createGlyphAtlas(this);

    // 2. Create tilemaps
    this.createTilemaps();

    // 3. Load chunks and write to tilemap
    this.updateChunksAndTilemap();

    // 4. Ensure walkable spawn
    this.ensureWalkableSpawn();

    // 5. Create player visuals
    this.localPlayer = this.createPlayerVisual(state.player, true);

    // 6. Position player and set up camera
    const px = state.player.worldX * this.atlas.cellW + this.atlas.cellW / 2;
    const py = state.player.worldY * this.atlas.cellH + this.atlas.cellH / 2;
    this.localPlayer.container.setPosition(px, py);
    this.localPlayer.targetX = px;
    this.localPlayer.targetY = py;

    this.cameras.main.setRoundPixels(false);
    this.cameras.main.startFollow(this.localPlayer.container, true, LERP_SPEED, LERP_SPEED);
    this.cameras.main.setBackgroundColor("#0a0a0a");

    // 7. Set up input
    this.setupInput();

    // 8. Connect to server
    this.connectToServer();

    // 9. Welcome message
    this.addSystemMessage(`Hey ${state.player.name}, welcome in. Walk around and say hi to people.`);

    // 10. Show chat overlay
    this.chatOverlay.show();
  }

  // ─── Tilemaps ────────────────────────────────────────────────────────────

  private createTilemaps(): void {
    const { cellW, cellH } = this.atlas;

    // Center origin on player
    this.originWX = this.gameState.player.worldX - Math.floor(BUFFER_TILES / 2);
    this.originWY = this.gameState.player.worldY - Math.floor(BUFFER_TILES / 2);
    const ox = this.originWX * cellW;
    const oy = this.originWY * cellH;

    // BG tilemap — one tileset with a single white square tile
    this.bgMap = this.make.tilemap({
      tileWidth: cellW,
      tileHeight: cellH,
      width: BUFFER_TILES,
      height: BUFFER_TILES,
    });
    const bgTileset = this.bgMap.addTilesetImage("bg", "bg-tile", cellW, cellH, 0, 0, 0);
    this.bgLayer = this.bgMap.createBlankLayer("bg", bgTileset!, ox, oy)!;
    this.bgLayer.setDepth(0);

    // FG tilemap — glyph atlas tileset
    this.fgMap = this.make.tilemap({
      tileWidth: cellW,
      tileHeight: cellH,
      width: BUFFER_TILES,
      height: BUFFER_TILES,
    });
    const fgTileset = this.fgMap.addTilesetImage("fg", "glyph-atlas", cellW, cellH, 0, 0, 0);
    this.fgLayer = this.fgMap.createBlankLayer("fg", fgTileset!, ox, oy)!;
    this.fgLayer.setDepth(1);
  }

  private updateChunksAndTilemap(): void {
    const state = this.gameState;
    const { cellW, cellH } = this.atlas;

    // Calculate visible area
    const cam = this.cameras.main;
    const viewW = Math.ceil(cam.width / cellW) + 4;
    const viewH = Math.ceil(cam.height / cellH) + 4;

    // Load chunks centered on player
    updateChunks(
      state.chunks,
      state.worldSeed,
      state.player.worldX - Math.floor(viewW / 2),
      state.player.worldY - Math.floor(viewH / 2),
      state.player.z,
      viewW,
      viewH,
    );

    // Check if player is near the edge of our tilemap buffer
    const playerTX = state.player.worldX - this.originWX;
    const playerTY = state.player.worldY - this.originWY;
    const margin = CHUNK_SIZE * 2;

    if (playerTX < margin || playerTX > BUFFER_TILES - margin ||
        playerTY < margin || playerTY > BUFFER_TILES - margin) {
      this.rebuildTilemaps();
      return;
    }

    // Write any new chunks to the tilemap
    this.writeNewChunks();
  }

  private rebuildTilemaps(): void {
    const { cellW, cellH } = this.atlas;

    // Recenter origin on player
    this.originWX = this.gameState.player.worldX - Math.floor(BUFFER_TILES / 2);
    this.originWY = this.gameState.player.worldY - Math.floor(BUFFER_TILES / 2);
    const ox = this.originWX * cellW;
    const oy = this.originWY * cellH;

    this.bgLayer.setPosition(ox, oy);
    this.fgLayer.setPosition(ox, oy);

    // Clear written chunks tracker — force rewrite of all loaded chunks
    this.writtenChunks.clear();

    // Remove all existing tiles
    for (let y = 0; y < BUFFER_TILES; y++) {
      for (let x = 0; x < BUFFER_TILES; x++) {
        this.bgLayer.removeTileAt(x, y);
        this.fgLayer.removeTileAt(x, y);
      }
    }

    this.writeNewChunks();
  }

  private writeNewChunks(): void {
    const state = this.gameState;
    const { charToIndex, spaceIndex } = this.atlas;

    for (const [key, chunk] of state.chunks) {
      if (this.writtenChunks.has(key)) continue;
      this.writtenChunks.add(key);

      const baseWX = chunk.cx * CHUNK_SIZE;
      const baseWY = chunk.cy * CHUNK_SIZE;

      for (let ly = 0; ly < CHUNK_SIZE; ly++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const wx = baseWX + lx;
          const wy = baseWY + ly;
          const tx = wx - this.originWX;
          const ty = wy - this.originWY;

          if (tx < 0 || tx >= BUFFER_TILES || ty < 0 || ty >= BUFFER_TILES) continue;

          const tile = chunk.tiles[ly]?.[lx];
          if (!tile) continue;

          // Background — put a white tile and tint it
          this.bgLayer.putTileAt(0, tx, ty);
          const bgTile = this.bgLayer.getTileAt(tx, ty);
          if (bgTile) bgTile.tint = parseBgColor(tile.bg);

          // Foreground glyph
          const glyphIdx = charToIndex.get(tile.glyph) ?? spaceIndex;
          this.fgLayer.putTileAt(glyphIdx, tx, ty);
          const fgTile = this.fgLayer.getTileAt(tx, ty);
          if (fgTile) fgTile.tint = parseFgColor(tile.fg);
        }
      }
    }

    // Clean up writtenChunks for chunks that are no longer loaded
    for (const key of this.writtenChunks) {
      if (!state.chunks.has(key)) {
        this.writtenChunks.delete(key);
      }
    }
  }

  // ─── Player Visuals ──────────────────────────────────────────────────────

  private createPlayerVisual(player: PlayerState, isLocal: boolean): PlayerVisual {
    const { cellW, cellH, charToIndex } = this.atlas;
    const glyphIdx = charToIndex.get("@") ?? 0;

    const glyphSprite = this.add.sprite(0, 0, "glyph-atlas", glyphIdx);
    const color = isLocal ? 0xffffff : parsePlayerColor(player.color);
    glyphSprite.setTint(color);
    glyphSprite.setOrigin(0.5, 0.5);

    const colorCSS = isLocal ? "#ffffff" : "#" + color.toString(16).padStart(6, "0");
    const nameText = this.add.text(cellW * 0.6, 0, player.name, {
      ...FONT_STYLE,
      color: colorCSS,
    });
    nameText.setOrigin(0, 0.5);

    const container = this.add.container(0, 0, [glyphSprite, nameText]);
    container.setDepth(isLocal ? 10 : 5);

    return {
      container,
      glyphSprite,
      nameText,
      targetX: player.worldX * cellW + cellW / 2,
      targetY: player.worldY * cellH + cellH / 2,
    };
  }

  private updatePlayerVisual(visual: PlayerVisual, player: PlayerState): void {
    const { cellW, cellH } = this.atlas;
    visual.targetX = player.worldX * cellW + cellW / 2;
    visual.targetY = player.worldY * cellH + cellH / 2;
  }

  private lerpPlayerVisuals(delta: number): void {
    const factor = Math.min(1, delta * 0.01);

    // Local player
    const lp = this.localPlayer;
    lp.container.x += (lp.targetX - lp.container.x) * factor;
    lp.container.y += (lp.targetY - lp.container.y) * factor;

    // Remote players
    for (const [, visual] of this.remoteVisuals) {
      visual.container.x += (visual.targetX - visual.container.x) * factor;
      visual.container.y += (visual.targetY - visual.container.y) * factor;
    }
  }

  // ─── Input ───────────────────────────────────────────────────────────────

  private setupInput(): void {
    if (!this.input.keyboard) return;

    // Movement keys via Phaser
    const moveKeyNames = ["W", "A", "S", "D", "UP", "DOWN", "LEFT", "RIGHT"];
    for (const keyName of moveKeyNames) {
      const key = this.input.keyboard.addKey(keyName, false);
      key.on("down", () => {
        if (this.gameState.inputMode === "chat") return;
        this.moveKeys.add(keyName);
      });
      key.on("up", () => {
        this.moveKeys.delete(keyName);
      });
    }

    // Action keys via DOM (to avoid Phaser consuming them)
    this.chatInputHandler = (e: KeyboardEvent) => {
      if (this.gameState.inputMode === "chat") {
        this.handleChatKey(e);
        return;
      }

      switch (e.key) {
        case "/":
        case "Tab":
          e.preventDefault();
          this.enterChatMode();
          break;
        case "e":
        case "E":
          this.handleInteract();
          break;
        case "m":
        case "M":
          this.gameState.showMinimap = !this.gameState.showMinimap;
          break;
        case "h":
        case "H":
          this.gameState.showChatHistory = !this.gameState.showChatHistory;
          break;
        case "Escape":
          this.game.events.emit("navigate", "help");
          break;
        case "<":
          this.changeFloor(-1);
          break;
        case ">":
          this.changeFloor(1);
          break;
      }
    };

    document.addEventListener("keydown", this.chatInputHandler);

    // Touch: virtual joystick
    let joystickOrigin: { x: number; y: number } | null = null;

    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (this.gameState.inputMode === "chat") return;
      joystickOrigin = { x: pointer.x, y: pointer.y };
    });

    this.input.on("pointermove", (pointer: Phaser.Input.Pointer) => {
      if (this.gameState.inputMode === "chat" || !joystickOrigin || !pointer.isDown) return;

      const dx = pointer.x - joystickOrigin.x;
      const dy = pointer.y - joystickOrigin.y;
      const deadzone = 12;

      this.moveKeys.clear();
      if (Math.abs(dx) > deadzone || Math.abs(dy) > deadzone) {
        if (Math.abs(dx) > Math.abs(dy) * 0.5) {
          this.moveKeys.add(dx > 0 ? "D" : "A");
        }
        if (Math.abs(dy) > Math.abs(dx) * 0.5) {
          this.moveKeys.add(dy > 0 ? "S" : "W");
        }
      }
    });

    this.input.on("pointerup", () => {
      this.moveKeys.clear();
      joystickOrigin = null;
    });

    // Mouse wheel zoom
    this.input.on("wheel", (_pointer: Phaser.Input.Pointer, _gameObjects: unknown[], _dx: number, deltaY: number) => {
      const cam = this.cameras.main;
      const newZoom = Phaser.Math.Clamp(cam.zoom + (deltaY > 0 ? -0.1 : 0.1), 0.3, 3);
      cam.setZoom(newZoom);
    });
  }

  private processMovement(time: number): void {
    if (this.gameState.inputMode === "chat") return;
    if (this.moveKeys.size === 0) return;
    if (time - this.lastMoveTime < MOVE_REPEAT_MS) return;

    let dx = 0, dy = 0;
    if (this.moveKeys.has("W") || this.moveKeys.has("UP")) dy -= 1;
    if (this.moveKeys.has("S") || this.moveKeys.has("DOWN")) dy += 1;
    if (this.moveKeys.has("A") || this.moveKeys.has("LEFT")) dx -= 1;
    if (this.moveKeys.has("D") || this.moveKeys.has("RIGHT")) dx += 1;

    if (dx === 0 && dy === 0) return;

    this.lastMoveDirection = { dx, dy };
    const moved = movePlayer(this.gameState, dx, dy);
    if (moved) {
      this.lastMoveTime = time;
      this.updatePlayerVisual(this.localPlayer, this.gameState.player);
      this.updateChunksAndTilemap();
      this.trackExploration();
      this.netClient?.sendMove(this.gameState.player.worldX, this.gameState.player.worldY, this.gameState.player.z);
    }
  }

  // ─── Chat ────────────────────────────────────────────────────────────────

  private enterChatMode(): void {
    this.gameState.inputMode = "chat";
    this.gameState.chatInput = "";
    this.moveKeys.clear();
    this.chatOverlay.setInputMode("chat");
  }

  private handleChatKey(e: KeyboardEvent): void {
    const state = this.gameState;

    switch (e.key) {
      case "Enter":
        if (state.chatInput.trim()) {
          this.sendChatMessage(state.chatInput.trim());
        }
        state.chatInput = "";
        state.inputMode = "move";
        this.clearTypingBubble(state.player.id);
        this.cancelTypingDebounce();
        this.netClient?.sendTyping("");
        this.chatOverlay.setInputMode("move");
        break;

      case "Escape":
        state.chatInput = "";
        state.inputMode = "move";
        this.clearTypingBubble(state.player.id);
        this.cancelTypingDebounce();
        this.netClient?.sendTyping("");
        this.chatOverlay.setInputMode("move");
        break;

      case "Backspace":
        state.chatInput = state.chatInput.slice(0, -1);
        this.updateLocalTypingBubble();
        this.scheduleTypingBroadcast();
        this.chatOverlay.setInputMode("chat", state.chatInput);
        break;

      default:
        if (e.key.length === 1 && e.key.charCodeAt(0) >= 32) {
          e.preventDefault();
          state.chatInput += e.key;
          this.updateLocalTypingBubble();
          this.scheduleTypingBroadcast();
          this.chatOverlay.setInputMode("chat", state.chatInput);
        }
        break;
    }
  }

  private sendChatMessage(text: string): void {
    const state = this.gameState;
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      playerId: state.player.id,
      playerName: this.chatDisplayName,
      text,
      worldX: state.player.worldX,
      worldY: state.player.worldY,
      timestamp: Date.now(),
      type: "proximity",
    };

    state.chatLog.push(msg);
    state.bubbles.push({
      playerId: state.player.id,
      playerName: state.player.name,
      text,
      worldX: state.player.worldX,
      worldY: state.player.worldY,
      createdTick: state.tick,
      duration: 100,
    });
    this.chatOverlay.addMessage(msg);
    this.netClient?.sendChat(text);
  }

  private addSystemMessage(text: string): void {
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      playerId: "system",
      playerName: "System",
      text,
      worldX: 0,
      worldY: 0,
      timestamp: Date.now(),
      type: "system",
    };
    this.gameState.chatLog.push(msg);
    this.chatOverlay.addMessage(msg);

    if (this.gameState.chatLog.length > 200) {
      this.gameState.chatLog = this.gameState.chatLog.slice(-100);
    }
  }

  private updateLocalTypingBubble(): void {
    const state = this.gameState;
    const text = state.chatInput;
    if (!text) {
      this.clearTypingBubble(state.player.id);
      return;
    }

    const existing = state.bubbles.find(b => b.playerId === state.player.id && b.typing);
    if (existing) {
      existing.text = text;
      existing.worldX = state.player.worldX;
      existing.worldY = state.player.worldY;
      existing.createdTick = state.tick;
    } else {
      state.bubbles.push({
        playerId: state.player.id,
        playerName: state.player.name,
        text,
        worldX: state.player.worldX,
        worldY: state.player.worldY,
        createdTick: state.tick,
        duration: 9999,
        typing: true,
      });
    }
  }

  private clearTypingBubble(playerId: string): void {
    this.gameState.bubbles = this.gameState.bubbles.filter(
      b => !(b.playerId === playerId && b.typing),
    );
  }

  private scheduleTypingBroadcast(): void {
    if (this.typingDebounceTimer) clearTimeout(this.typingDebounceTimer);
    this.typingDebounceTimer = setTimeout(() => {
      if (!this.netClient) return;
      const text = this.gameState.chatInput;
      if (text !== this.lastTypingSent) {
        this.lastTypingSent = text;
        this.netClient.sendTyping(text);
      }
      this.typingDebounceTimer = null;
    }, TYPING_DEBOUNCE_MS);
  }

  private cancelTypingDebounce(): void {
    if (this.typingDebounceTimer) {
      clearTimeout(this.typingDebounceTimer);
      this.typingDebounceTimer = null;
    }
    this.lastTypingSent = "";
  }

  // ─── Interaction ─────────────────────────────────────────────────────────

  private handleInteract(): void {
    const state = this.gameState;
    const dirs = [
      this.lastMoveDirection,
      { dx: 0, dy: -1 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }, { dx: 1, dy: 0 },
    ];

    for (const dir of dirs) {
      const targetX = state.player.worldX + dir.dx;
      const targetY = state.player.worldY + dir.dy;
      const cx = Math.floor(targetX / CHUNK_SIZE);
      const cy = Math.floor(targetY / CHUNK_SIZE);
      const chunk = state.chunks.get(`${cx},${cy},${state.player.z}`);
      if (!chunk) continue;

      const lx = ((targetX % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
      const ly = ((targetY % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
      const tile = chunk.tiles[ly]?.[lx];

      if (tile?.interactable) {
        this.performInteraction(tile.interactType ?? "unknown");
        return;
      }
    }
  }

  private performInteraction(interactType: string): void {
    const state = this.gameState;
    switch (interactType) {
      case "elevator":
        this.addSystemMessage("Elevator: Press < or > to change floors.");
        break;
      case "stairs_up":
        this.changeFloor(1);
        break;
      case "stairs_down":
        this.changeFloor(-1);
        break;
      case "water_cooler":
        this.addSystemMessage("The water cooler bubbles. A great place for a chat!");
        break;
      case "vending":
        this.addSystemMessage("The vending machine hums. [Coffee Rush coming soon!]");
        break;
      case "coffee":
        this.addSystemMessage("Fresh coffee! You feel energized.");
        state.player.hp = Math.min(state.player.maxHp, state.player.hp + 10);
        break;
      case "sit":
        this.addSystemMessage("You take a seat. Comfortable.");
        break;
      default:
        this.addSystemMessage(`You interact with the ${interactType}.`);
        break;
    }
  }

  // ─── Floor changes ───────────────────────────────────────────────────────

  private changeFloor(delta: number): void {
    const state = this.gameState;
    const newZ = state.player.z + delta;
    if (newZ < 0) {
      this.addSystemMessage("You're already on the ground floor.");
      return;
    }

    const biome = getCityBiome(state.player.worldX, state.player.worldY);
    if (biome !== "building" && biome !== "apartment") {
      this.addSystemMessage("You can only change floors inside buildings.");
      return;
    }

    state.player.z = newZ;
    state.chunks.clear();
    this.writtenChunks.clear();
    this.updateChunksAndTilemap();

    const buildingName = getBuildingNameAt(state.player.worldX, state.player.worldY);
    this.addSystemMessage(`${delta > 0 ? "Up" : "Down"} to Floor ${newZ + 1} - ${buildingName}`);
    grantXp(state.player, 15);
    this.netClient?.sendMove(state.player.worldX, state.player.worldY, state.player.z);
  }

  // ─── Exploration ─────────────────────────────────────────────────────────

  private trackExploration(): void {
    const state = this.gameState;
    const key = `${state.player.worldX},${state.player.worldY},${state.player.z}`;
    if (!this.exploredTiles.has(key)) {
      this.exploredTiles.add(key);
      if (this.exploredTiles.size % 100 === 0) {
        const result = grantXp(state.player, 10);
        this.addSystemMessage(`Explored ${this.exploredTiles.size} tiles! +10 XP`);
        if (result.leveled) {
          this.addSystemMessage(`Level up! You are now level ${result.newLevel} - ${state.player.title}!`);
        }
      }
    }
  }

  // ─── Spawn ───────────────────────────────────────────────────────────────

  private ensureWalkableSpawn(): void {
    const state = this.gameState;
    const cx = Math.floor(state.player.worldX / CHUNK_SIZE);
    const cy = Math.floor(state.player.worldY / CHUNK_SIZE);
    const chunk = state.chunks.get(`${cx},${cy},${state.player.z}`);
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

  // ─── Network ─────────────────────────────────────────────────────────────

  private connectToServer(): void {
    this.netClient = createNetClient(this.gameState, (msg: ServerMessage) => {
      this.handleServerMessage(msg);
    }, this.gameState.worldSlug);
  }

  private handleServerMessage(msg: ServerMessage): void {
    const state = this.gameState;
    switch (msg.type) {
      case "state":
        state.remotePlayers.clear();
        for (const p of msg.players) {
          if (p.id !== state.player.id) {
            state.remotePlayers.set(p.id, p);
          }
        }
        if (msg.you) state.player.id = msg.you;
        if (msg.savedPosition) {
          state.player.worldX = msg.savedPosition.worldX;
          state.player.worldY = msg.savedPosition.worldY;
          state.player.z = msg.savedPosition.z;
          this.writtenChunks.clear();
          this.updateChunksAndTilemap();
          this.ensureWalkableSpawn();
          this.updatePlayerVisual(this.localPlayer, state.player);
        }
        this.syncRemoteVisuals();
        break;

      case "player_join":
        if (msg.player.id !== state.player.id) {
          state.remotePlayers.set(msg.player.id, msg.player);
          this.addSystemMessage(`${msg.player.name} connected.`);
          this.syncRemoteVisuals();
        }
        break;

      case "player_left": {
        const leftPlayer = state.remotePlayers.get(msg.id);
        state.remotePlayers.delete(msg.id);
        if (leftPlayer) {
          this.addSystemMessage(`${leftPlayer.name} disconnected.`);
        }
        this.syncRemoteVisuals();
        break;
      }

      case "player_move": {
        const rp = state.remotePlayers.get(msg.id);
        if (rp) {
          rp.worldX = msg.worldX;
          rp.worldY = msg.worldY;
          rp.z = msg.z;
          const visual = this.remoteVisuals.get(msg.id);
          if (visual) this.updatePlayerVisual(visual, rp);
        }
        break;
      }

      case "player_chat": {
        const dist = Math.hypot(msg.worldX - state.player.worldX, msg.worldY - state.player.worldY);
        if (dist <= PROXIMITY_RADIUS) {
          this.clearTypingBubble(msg.id);
          const chatMsg: ChatMessage = {
            id: crypto.randomUUID(),
            playerId: msg.id,
            playerName: msg.name,
            text: msg.text,
            worldX: msg.worldX,
            worldY: msg.worldY,
            timestamp: Date.now(),
            type: "proximity",
          };
          state.chatLog.push(chatMsg);
          state.bubbles.push({
            playerId: msg.id,
            playerName: msg.name,
            text: msg.text,
            worldX: msg.worldX,
            worldY: msg.worldY,
            createdTick: state.tick,
            duration: 100,
          });
          this.chatOverlay.addMessage(chatMsg);
        }
        break;
      }

      case "player_typing": {
        const dist = Math.hypot(msg.worldX - state.player.worldX, msg.worldY - state.player.worldY);
        if (dist <= PROXIMITY_RADIUS) {
          if (!msg.text) {
            this.clearTypingBubble(msg.id);
          } else {
            const existing = state.bubbles.find(b => b.playerId === msg.id && b.typing);
            if (existing) {
              existing.text = msg.text;
              existing.worldX = msg.worldX;
              existing.worldY = msg.worldY;
              existing.createdTick = state.tick;
            } else {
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

  private syncRemoteVisuals(): void {
    const state = this.gameState;

    // Remove visuals for players who left
    for (const [id, visual] of this.remoteVisuals) {
      if (!state.remotePlayers.has(id)) {
        visual.container.destroy();
        this.remoteVisuals.delete(id);
      }
    }

    // Add visuals for new players
    for (const [id, player] of state.remotePlayers) {
      if (!this.remoteVisuals.has(id)) {
        const visual = this.createPlayerVisual(player, false);
        const { cellW, cellH } = this.atlas;
        visual.container.setPosition(
          player.worldX * cellW + cellW / 2,
          player.worldY * cellH + cellH / 2,
        );
        visual.targetX = visual.container.x;
        visual.targetY = visual.container.y;
        this.remoteVisuals.set(id, visual);
      }
    }
  }

  // ─── Bubbles ─────────────────────────────────────────────────────────────

  private updateBubbleVisuals(): void {
    const state = this.gameState;
    const { cellW, cellH } = this.atlas;

    // Remove expired / orphaned bubble visuals
    this.bubbleVisuals = this.bubbleVisuals.filter(bv => {
      const age = state.tick - bv.bubble.createdTick;
      if (age > bv.bubble.duration + 20) {
        bv.visual.container.destroy();
        return false;
      }

      // Check if the source bubble still exists
      const current = state.bubbles.find(
        b => b.playerId === bv.bubble.playerId && b.typing === bv.bubble.typing,
      );
      if (!current) {
        bv.visual.container.destroy();
        return false;
      }

      // Update position and text
      bv.visual.container.setPosition(
        current.worldX * cellW + cellW / 2,
        current.worldY * cellH - cellH,
      );
      if (current.text !== bv.visual.text.text) {
        bv.visual.text.setText(current.text);
        const w = bv.visual.text.width + 16;
        const h = bv.visual.text.height + 8;
        bv.visual.bg.setSize(w, h);
      }

      // Fade out near end
      const fadeStart = bv.bubble.duration - 20;
      if (age > fadeStart && !bv.bubble.typing) {
        bv.visual.container.setAlpha(1 - (age - fadeStart) / 20);
      }

      bv.bubble = current;
      return true;
    });

    // Add visuals for new bubbles
    for (const bubble of state.bubbles) {
      const existing = this.bubbleVisuals.find(
        bv => bv.bubble.playerId === bubble.playerId && bv.bubble.typing === bubble.typing,
      );
      if (existing) continue;

      const text = this.add.text(0, 0, bubble.text, {
        ...FONT_STYLE,
        fontSize: "10px",
        color: bubble.typing ? "#808080" : "#ffffff",
        wordWrap: { width: 200 },
      });
      text.setOrigin(0.5, 1);

      const w = text.width + 16;
      const h = text.height + 8;
      const bg = this.add.rectangle(0, -text.height / 2, w, h, bubble.typing ? 0x1c1c1c : 0x262626);
      bg.setOrigin(0.5, 0.5);

      const container = this.add.container(
        bubble.worldX * cellW + cellW / 2,
        bubble.worldY * cellH - cellH,
        [bg, text],
      );
      container.setDepth(20);

      this.bubbleVisuals.push({ bubble, visual: { container, bg, text } });
    }
  }

  // ─── Update Loop ─────────────────────────────────────────────────────────

  update(time: number, delta: number): void {
    const state = this.gameState;
    state.tick++;

    // Process movement input
    this.processMovement(time);

    // Lerp player positions
    this.lerpPlayerVisuals(delta);

    // Expire old bubbles
    state.bubbles = state.bubbles.filter(
      b => state.tick - b.createdTick < b.duration + 20,
    );

    // Update bubble visuals
    this.updateBubbleVisuals();

    // Update status bar (throttled internally)
    this.statusBar.update(state);
  }

  // ─── Cleanup ─────────────────────────────────────────────────────────────

  shutdown(): void {
    if (this.chatInputHandler) {
      document.removeEventListener("keydown", this.chatInputHandler);
      this.chatInputHandler = null;
    }
    if (this.netClient) {
      this.netClient.close();
      this.netClient = null;
    }
    this.cancelTypingDebounce();
    this.chatOverlay.hide();
  }
}
