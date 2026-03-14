// ─── Tile ─────────────────────────────────────────────────────────────────────

export interface Tile {
  glyph: string;
  fg: string;
  bg: string;
  walkable: boolean;
  interactable: boolean;
  interactType?: string;
  name?: string;
}

// ─── Chunk ────────────────────────────────────────────────────────────────────

export const CHUNK_SIZE = 64;

export type ChunkBiome = "street" | "building" | "park" | "plaza";

export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
  type: RoomType;
}

export type RoomType =
  | "office"
  | "conference"
  | "break_room"
  | "server_room"
  | "bathroom"
  | "lobby"
  | "hallway"
  | "elevator"
  | "stairwell";

export interface Chunk {
  cx: number;
  cy: number;
  z: number;
  biome: ChunkBiome;
  tiles: Tile[][];
  rooms: Room[];
}

// ─── Player ───────────────────────────────────────────────────────────────────

export interface PlayerState {
  id: string;
  name: string;
  glyph: string;
  color: string;
  worldX: number;
  worldY: number;
  z: number;
  level: number;
  xp: number;
  hp: number;
  maxHp: number;
  title: string;
  status: "walking" | "chatting" | "in_minigame" | "idle";
}

// ─── Chat ─────────────────────────────────────────────────────────────────────

export interface ChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  text: string;
  worldX: number;
  worldY: number;
  timestamp: number;
  type: "proximity" | "zone" | "system" | "whisper";
}

export interface Bubble {
  playerId: string;
  playerName: string;
  text: string;
  worldX: number;
  worldY: number;
  createdTick: number;
  duration: number; // ticks
}

// ─── Network ──────────────────────────────────────────────────────────────────

export type ClientMessage =
  | { type: "join"; player: PlayerState }
  | { type: "move"; worldX: number; worldY: number; z: number }
  | { type: "chat"; text: string }
  | { type: "interact"; tileX: number; tileY: number }
  | { type: "ping" };

export type ServerMessage =
  | { type: "state"; players: PlayerState[]; you: string }
  | { type: "player_move"; id: string; worldX: number; worldY: number; z: number }
  | { type: "player_chat"; id: string; name: string; text: string; worldX: number; worldY: number }
  | { type: "player_join"; player: PlayerState }
  | { type: "player_left"; id: string }
  | { type: "pong" };

// ─── Game State ───────────────────────────────────────────────────────────────

export type InputMode = "move" | "chat";

export interface GameState {
  player: PlayerState;
  remotePlayers: Map<string, PlayerState>;
  camera: { x: number; y: number };
  chunks: Map<string, Chunk>;
  chatLog: ChatMessage[];
  bubbles: Bubble[];
  inputMode: InputMode;
  chatInput: string;
  tick: number;
  showMinimap: boolean;
  worldSeed: number;
  worldSlug: string;
}

// ─── World seed derivation ───────────────────────────────────────────────────

/** Derive a deterministic numeric seed from a world slug (FNV-1a hash). */
export function worldSeedFromSlug(slug: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) {
    hash ^= slug.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

// ─── Scene ────────────────────────────────────────────────────────────────────

export interface InputEmitter {
  on(event: "data", listener: (key: string) => void): void;
  removeListener(event: "data", listener: (key: string) => void): void;
}

export interface SceneContext {
  writeFrame: (data: string) => void;
  stdin: InputEmitter;
  navigate: (scene: string, data?: unknown) => void;
  cleanup: () => void;
  exit: () => void;
  cols: number;
  rows: number;
  layout: LayoutConfig;
}

// ─── Layout ───────────────────────────────────────────────────────────────────

export interface LayoutConfig {
  cols: number;
  rows: number;
  viewportW: number;
  viewportH: number;
  chatLines: number;
  statusRow: number;
  viewportStartRow: number;
  chatStartRow: number;
  inputRow: number;
  mobile: boolean;
}

/** Character aspect ratio: width / height (~0.6 for monospace fonts) */
const CHAR_ASPECT = 0.6;

/** Minimum terminal size */
const MIN_COLS = 40;
const MIN_ROWS = 16;

/**
 * Compute terminal cols/rows from window dimensions and a target font size.
 * Font size is derived from the browser's root font size (rem-based) so users
 * control readability via their browser settings.
 */
export function computeTerminalSize(
  windowWidth: number,
  windowHeight: number,
  fontSize: number,
): { cols: number; rows: number } {
  const clampedFont = Math.max(6, Math.min(32, fontSize));
  const charW = clampedFont * CHAR_ASPECT;
  const charH = clampedFont * 1.2; // line-height factor
  const cols = Math.max(MIN_COLS, Math.floor(windowWidth / charW));
  const rows = Math.max(MIN_ROWS, Math.floor(windowHeight / charH));
  return { cols, rows };
}

/**
 * Derive all layout constants from dynamic cols/rows.
 * The viewport is kept visually square by using ~2:1 cols:rows
 * (accounting for char aspect ratio).
 */
export function computeLayout(cols: number, rows: number, mobile: boolean = false): LayoutConfig {
  // Reserve rows: top border(1) + status(1) + divider(1) + ... + chat divider(1) + chat + input divider(1) + input(1) + bottom border(1)
  // Overhead = 7 rows (top border, status, divider above viewport, divider below viewport, input divider, input, bottom border)
  const overhead = 7;
  const viewportW = cols - 2; // minus left/right borders

  // Chat gets a proportional share — roughly 15% of available content rows, min 2 (mobile) or 4, max 20
  const contentRows = rows - overhead;
  const minChat = mobile ? 2 : 4;
  const chatLines = Math.max(minChat, Math.min(20, Math.floor(contentRows * 0.15)));
  let viewportH = contentRows - chatLines;

  // Keep the viewport visually square-ish.
  // Characters are ~0.6:1 (width:height), so visual width = viewportW * 0.6.
  // For a square viewport: viewportH ≈ viewportW * 0.6
  // We cap height to not exceed the visual width equivalent, plus some margin.
  const maxSquareH = Math.floor(viewportW * CHAR_ASPECT * 1.1);
  viewportH = Math.min(viewportH, maxSquareH);

  // Clamp viewport to ensure it's positive (lower min on mobile)
  const minVpH = mobile ? 4 : 10;
  const clampedViewportH = Math.max(minVpH, viewportH);

  // Recalculate chat lines from remaining space (viewport cap may free rows)
  const actualChatLines = Math.max(minChat, Math.max(chatLines, contentRows - clampedViewportH));

  const statusRow = 1;
  const viewportStartRow = 3;
  const chatStartRow = viewportStartRow + clampedViewportH + 1; // +1 for divider
  const inputRow = rows - 2; // 1-indexed, above bottom border

  return {
    cols,
    rows,
    viewportW,
    viewportH: clampedViewportH,
    chatLines: actualChatLines,
    statusRow,
    viewportStartRow,
    chatStartRow,
    inputRow,
    mobile,
  };
}

// ─── Default layout (fallback) ────────────────────────────────────────────────

export const DEFAULT_LAYOUT = computeLayout(120, 50);

