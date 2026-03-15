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

export const CHUNK_SIZE = 32;

// ─── City Grid ──────────────────────────────────────────────────────────────
// Buildings and streets interleave at the world-coordinate level.
// Think GameBoy villages: small buildings, narrow streets, dense variety.

export const PLOT_W = 12;      // building footprint width (including walls)
export const PLOT_H = 10;      // building footprint height (including walls)
export const STREET_W = 3;     // street width: sidewalk + road + sidewalk
export const GRID_W = PLOT_W + STREET_W;  // 15 — repeating cell width
export const GRID_H = PLOT_H + STREET_W;  // 13 — repeating cell height

export type ChunkBiome =
  | "street"
  | "building"
  | "park"
  | "plaza"
  | "market"
  | "cafe"
  | "arcade"
  | "suburb"
  | "apartment"
  | "slums"
  | "warehouse"
  | "construction"
  | "garden";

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
  typing?: boolean; // true = in-progress typing bubble (dimmer, no border)
}

// ─── Network ──────────────────────────────────────────────────────────────────

export type ClientMessage =
  | { type: "join"; player: PlayerState }
  | { type: "move"; worldX: number; worldY: number; z: number }
  | { type: "chat"; text: string }
  | { type: "typing"; text: string }
  | { type: "interact"; tileX: number; tileY: number }
  | { type: "ping" };

export type ServerMessage =
  | { type: "state"; players: PlayerState[]; you: string; savedPosition?: { worldX: number; worldY: number; z: number } }
  | { type: "player_move"; id: string; worldX: number; worldY: number; z: number }
  | { type: "player_chat"; id: string; name: string; text: string; worldX: number; worldY: number }
  | { type: "player_typing"; id: string; text: string; worldX: number; worldY: number }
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
  showChatHistory: boolean;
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
  // Desktop split layout (sidebar + main viewport)
  splitLayout: boolean;
  sidebarW: number;       // inner width of sidebar (0 on mobile/stacked)
  mainW: number;          // inner width of right panel
  infoPanelRows: number;  // rows for info panel in sidebar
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
  // Desktop split layout: sidebar (1/4) + main viewport (3/4)
  const useSplit = !mobile && cols >= 80;

  if (useSplit) {
    // 3 border/divider columns: left border + center divider + right border
    const innerW = cols - 3;
    const sidebarW = Math.max(16, Math.floor(innerW / 4));
    const mainW = innerW - sidebarW;

    // Right panel: top border + status + divider + viewport + bottom border
    // Viewport gets all inner rows minus status(1) + divider(1) = 2 overhead inside the panel
    const viewportH = Math.max(10, rows - 4); // -4: top border, status, divider, bottom border
    const viewportW = mainW;

    // Sidebar: top border + info panel + divider + chat + divider + input + bottom border
    // Inner rows = rows - 2 (top/bottom borders)
    const sidebarInnerRows = rows - 2;
    // Info panel gets ~40% of sidebar, chat gets the rest minus dividers(2) and input(1)
    const infoPanelRows = Math.max(4, Math.floor(sidebarInnerRows * 0.4));
    const chatLines = Math.max(2, sidebarInnerRows - infoPanelRows - 3); // -3: 2 dividers + 1 input

    return {
      cols,
      rows,
      viewportW,
      viewportH,
      chatLines,
      statusRow: 1,
      viewportStartRow: 3,
      chatStartRow: 0, // not used in split
      inputRow: 0,      // not used in split
      mobile,
      splitLayout: true,
      sidebarW,
      mainW,
      infoPanelRows,
    };
  }

  // ─── Mobile / narrow stacked layout ───────────────────────────────────────
  const viewportW = cols - 2;

  if (mobile) {
    // Mobile: no chat panel — messages show as in-world speech bubbles.
    // Overhead: top border(1) + status(1) + divider(1) + divider(1) + input(1) + bottom border(1) = 6
    const mobileOverhead = 6;
    const viewportH = Math.max(4, rows - mobileOverhead);

    return {
      cols,
      rows,
      viewportW,
      viewportH,
      chatLines: 0,
      statusRow: 1,
      viewportStartRow: 3,
      chatStartRow: 0, // no chat panel
      inputRow: rows - 2,
      mobile,
      splitLayout: false,
      sidebarW: 0,
      mainW: viewportW,
      infoPanelRows: 0,
    };
  }

  // ─── Desktop stacked layout ───────────────────────────────────────────────
  const overhead = 7;
  const contentRows = rows - overhead;
  const chatLines = Math.max(4, Math.min(20, Math.floor(contentRows * 0.15)));
  let viewportH = contentRows - chatLines;

  const maxSquareH = Math.floor(viewportW * CHAR_ASPECT * 1.1);
  viewportH = Math.min(viewportH, maxSquareH);

  const clampedViewportH = Math.max(10, viewportH);

  const actualChatLines = Math.max(4, Math.max(chatLines, contentRows - clampedViewportH));

  return {
    cols,
    rows,
    viewportW,
    viewportH: clampedViewportH,
    chatLines: actualChatLines,
    statusRow: 1,
    viewportStartRow: 3,
    chatStartRow: 3 + clampedViewportH + 1,
    inputRow: rows - 2,
    mobile,
    splitLayout: false,
    sidebarW: 0,
    mainW: viewportW,
    infoPanelRows: 0,
  };
}

// ─── Default layout (fallback) ────────────────────────────────────────────────

export const DEFAULT_LAYOUT = computeLayout(120, 50);

