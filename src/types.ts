// ─── Tile ─────────────────────────────────────────────────────────────────────

export interface Tile {
  glyph: string;
  fg: string;
  bg: string;
  walkable: boolean;
  interactable: boolean;
  interactType?: string;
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
}

// ─── Layout Constants ─────────────────────────────────────────────────────────

export const COLS = 200;
export const ROWS = 120;
export const VIEWPORT_W = 198; // COLS - 2 borders
export const VIEWPORT_H = 100; // rows 3-102
export const CHAT_LINES = 14;  // rows 104-117
export const STATUS_ROW = 1;
export const VIEWPORT_START_ROW = 3;
export const CHAT_START_ROW = 104;
export const INPUT_ROW = 119;
