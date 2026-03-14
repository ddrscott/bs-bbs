import type { Tile } from "../types.js";

// ─── ANSI color codes ─────────────────────────────────────────────────────────

const R = "\x1b[0m";   // reset (used implicitly)
const DIM = "\x1b[2m";
const BOLD = "\x1b[1m";

// Foreground
const WHITE = "\x1b[37m";
const GRAY = "\x1b[90m";
const RED = "\x1b[31m";
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";
const BLUE = "\x1b[34m";
const MAGENTA = "\x1b[35m";
const CYAN = "\x1b[36m";
const BRIGHT_CYAN = "\x1b[96m";
const BRIGHT_YELLOW = "\x1b[93m";
const BRIGHT_BLUE = "\x1b[94m";
const BRIGHT_GREEN = "\x1b[92m";
const BRIGHT_WHITE = "\x1b[97m";
const BRIGHT_RED = "\x1b[91m";
const BRIGHT_MAGENTA = "\x1b[95m";

// Background
const BG_BLACK = "\x1b[40m";
const BG_DARK = "\x1b[48;5;233m";
const BG_DARKER = "\x1b[48;5;232m";
const BG_FLOOR = "\x1b[48;5;235m";
const BG_CARPET = "\x1b[48;5;52m";
const BG_STREET = "\x1b[48;5;236m";
const BG_SIDEWALK = "\x1b[48;5;239m";
const BG_GRASS = "\x1b[48;5;22m";

// ─── Tile factory helpers ─────────────────────────────────────────────────────

function tile(
  glyph: string,
  fg: string,
  bg: string,
  walkable: boolean,
  interactable: boolean = false,
  interactType?: string,
): Tile {
  return { glyph, fg, bg, walkable, interactable, interactType };
}

// ─── Tile palette ─────────────────────────────────────────────────────────────

export const TILES = {
  // Void / empty
  void: tile(" ", "", BG_BLACK, false),

  // Walls
  wallV: tile("│", `${DIM}${WHITE}`, BG_DARK, false),
  wallH: tile("─", `${DIM}${WHITE}`, BG_DARK, false),
  wallTL: tile("┌", `${DIM}${WHITE}`, BG_DARK, false),
  wallTR: tile("┐", `${DIM}${WHITE}`, BG_DARK, false),
  wallBL: tile("└", `${DIM}${WHITE}`, BG_DARK, false),
  wallBR: tile("┘", `${DIM}${WHITE}`, BG_DARK, false),
  wallTee: tile("┬", `${DIM}${WHITE}`, BG_DARK, false),
  wallBtee: tile("┴", `${DIM}${WHITE}`, BG_DARK, false),
  wallLtee: tile("├", `${DIM}${WHITE}`, BG_DARK, false),
  wallRtee: tile("┤", `${DIM}${WHITE}`, BG_DARK, false),
  wallCross: tile("┼", `${DIM}${WHITE}`, BG_DARK, false),

  // Floors
  floor: tile("·", GRAY, BG_FLOOR, true),
  carpet: tile("░", `${DIM}${RED}`, BG_CARPET, true),
  tile_floor: tile("·", `${DIM}${CYAN}`, BG_FLOOR, true),

  // Doors
  doorClosed: tile("+", BRIGHT_YELLOW, BG_DARK, true, true, "door"),
  doorOpen: tile("▒", BRIGHT_YELLOW, BG_FLOOR, true),

  // Furniture
  desk: tile("╤", YELLOW, BG_FLOOR, false),
  chair: tile("h", `${DIM}${CYAN}`, BG_FLOOR, true, true, "sit"),
  computer: tile("■", BRIGHT_CYAN, BG_FLOOR, false, true, "computer"),
  filing: tile("▐", `${DIM}${WHITE}`, BG_FLOOR, false),
  whiteboard: tile("▒", BRIGHT_WHITE, BG_FLOOR, false, true, "whiteboard"),
  table: tile("═", `${DIM}${YELLOW}`, BG_FLOOR, false),
  plant: tile("♣", GREEN, BG_FLOOR, false),
  couch: tile("▬", MAGENTA, BG_FLOOR, false, true, "sit"),

  // Startup theme furniture
  beanbag: tile("◙", BRIGHT_GREEN, BG_FLOOR, true, true, "sit"),
  standingDesk: tile("╥", BRIGHT_CYAN, BG_FLOOR, false),
  pingPong: tile("◎", BRIGHT_YELLOW, BG_FLOOR, false, true, "play"),
  minibar: tile("▫", BRIGHT_RED, BG_FLOOR, false, true, "vending"),

  // Corporate theme furniture
  bookshelf: tile("▓", `${DIM}${YELLOW}`, BG_FLOOR, false),
  mahoganyDesk: tile("╤", `${BOLD}${RED}`, BG_FLOOR, false),
  leatherChair: tile("h", `${DIM}${RED}`, BG_FLOOR, true, true, "sit"),
  globe: tile("◎", BRIGHT_BLUE, BG_FLOOR, false),

  // Creative theme furniture
  draftingTable: tile("╤", BRIGHT_MAGENTA, BG_FLOOR, false),
  easel: tile("▲", BRIGHT_YELLOW, BG_FLOOR, false),
  artSupplies: tile("▪", BRIGHT_RED, BG_FLOOR, false),
  stool: tile("h", `${DIM}${MAGENTA}`, BG_FLOOR, true, true, "sit"),

  // Sparse/abandoned furniture
  brokenDesk: tile("╤", `${DIM}${GRAY}`, BG_FLOOR, false),
  cobweb: tile("~", `${DIM}${WHITE}`, BG_FLOOR, true),
  crate: tile("□", `${DIM}${YELLOW}`, BG_FLOOR, false),
  dustyChair: tile("h", `${DIM}${GRAY}`, BG_FLOOR, true, true, "sit"),

  // Extra floors for themes
  woodFloor: tile("·", `${DIM}${YELLOW}`, "\x1b[48;5;94m", true),
  concreteFloor: tile("·", `${DIM}${WHITE}`, "\x1b[48;5;237m", true),

  // Interactive
  waterCooler: tile("O", BRIGHT_BLUE, BG_FLOOR, false, true, "water_cooler"),
  vendingMachine: tile("▌", MAGENTA, BG_FLOOR, false, true, "vending"),
  elevator: tile("▓", BRIGHT_YELLOW, BG_FLOOR, true, true, "elevator"),
  stairsUp: tile("<", WHITE, BG_FLOOR, true, true, "stairs_up"),
  stairsDown: tile(">", WHITE, BG_FLOOR, true, true, "stairs_down"),
  serverRack: tile("█", BRIGHT_GREEN, BG_DARKER, false),
  coffeeMachine: tile("☕", `${BOLD}${YELLOW}`, BG_FLOOR, false, true, "coffee"),
  reception: tile("▄", CYAN, BG_FLOOR, false),

  // Streets
  road: tile(" ", "", BG_STREET, true),
  sidewalk: tile("·", `${DIM}${GRAY}`, BG_SIDEWALK, true),
  crosswalk: tile("═", `${DIM}${WHITE}`, BG_STREET, true),
  lampPost: tile("┬", BRIGHT_YELLOW, BG_SIDEWALK, false),
  mailbox: tile("▪", BLUE, BG_SIDEWALK, false),
  trashCan: tile("○", `${DIM}${WHITE}`, BG_SIDEWALK, false),
  bench: tile("═", `${DIM}${YELLOW}`, BG_SIDEWALK, true, true, "sit"),
  newspaper: tile("□", `${DIM}${WHITE}`, BG_SIDEWALK, false, true, "read"),

  // Park
  grass: tile("·", GREEN, BG_GRASS, true),
  tree: tile("♣", BRIGHT_GREEN, BG_GRASS, false),
  fountain: tile("◎", BRIGHT_BLUE, BG_GRASS, false),
  parkBench: tile("═", `${DIM}${YELLOW}`, BG_GRASS, true, true, "sit"),

  // Building exterior
  buildingWall: tile("█", `${DIM}${GRAY}`, BG_DARKER, false),
  buildingDoor: tile("▓", YELLOW, BG_DARKER, true, true, "enter_building"),
  window: tile("▪", BRIGHT_CYAN, BG_DARKER, false),
} as const;

export type TileId = keyof typeof TILES;
