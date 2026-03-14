import type { Tile } from "../types.js";

// ─── ANSI color codes ─────────────────────────────────────────────────────────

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
  name?: string,
): Tile {
  const t: Tile = { glyph, fg, bg, walkable, interactable };
  if (interactType) t.interactType = interactType;
  if (name) t.name = name;
  return t;
}

// ─── Tile palette ─────────────────────────────────────────────────────────────

export const TILES = {
  // Void / empty
  void: tile(" ", "", BG_BLACK, false),

  // Walls (no name — background)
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

  // Floors (no name — background)
  floor: tile("·", GRAY, BG_FLOOR, true),
  carpet: tile("░", `${DIM}${RED}`, BG_CARPET, true),
  tile_floor: tile("·", `${DIM}${CYAN}`, BG_FLOOR, true),

  // Doors
  doorClosed: tile("+", "\x1b[38;5;130m", BG_DARK, true, true, "door", "Door"),
  doorOpen: tile("▒", "\x1b[38;5;130m", BG_FLOOR, true, false, undefined, "Doorway"),

  // Furniture
  desk: tile("╤", YELLOW, BG_FLOOR, false, false, undefined, "Desk"),
  chair: tile("h", `${DIM}${CYAN}`, BG_FLOOR, true, true, "sit", "Chair"),
  computer: tile("■", BRIGHT_CYAN, BG_FLOOR, false, true, "computer", "Computer"),
  filing: tile("▐", `${DIM}${WHITE}`, BG_FLOOR, false, false, undefined, "Filing Cabinet"),
  whiteboard: tile("▯", BRIGHT_WHITE, BG_FLOOR, false, true, "whiteboard", "Whiteboard"),
  table: tile("▬", `${DIM}${YELLOW}`, BG_FLOOR, false, false, undefined, "Table"),
  plant: tile("✦", GREEN, BG_FLOOR, false, false, undefined, "Plant"),
  couch: tile("▬", MAGENTA, BG_FLOOR, false, true, "sit", "Couch"),

  // Startup theme furniture
  beanbag: tile("◙", BRIGHT_GREEN, BG_FLOOR, true, true, "sit", "Beanbag"),
  standingDesk: tile("╥", BRIGHT_CYAN, BG_FLOOR, false, false, undefined, "Standing Desk"),
  pingPong: tile("⊕", BRIGHT_YELLOW, BG_FLOOR, false, true, "play", "Ping Pong Table"),
  minibar: tile("▫", BRIGHT_RED, BG_FLOOR, false, true, "vending", "Minibar"),

  // Corporate theme furniture
  bookshelf: tile("▓", `${DIM}${YELLOW}`, BG_FLOOR, false, false, undefined, "Bookshelf"),
  mahoganyDesk: tile("╦", `${BOLD}${RED}`, BG_FLOOR, false, false, undefined, "Mahogany Desk"),
  leatherChair: tile("Ω", `${DIM}${RED}`, BG_FLOOR, true, true, "sit", "Leather Chair"),
  globe: tile("⊗", BRIGHT_BLUE, BG_FLOOR, false, false, undefined, "Globe"),

  // Creative theme furniture
  draftingTable: tile("╫", BRIGHT_MAGENTA, BG_FLOOR, false, false, undefined, "Drafting Table"),
  easel: tile("▲", BRIGHT_YELLOW, BG_FLOOR, false, false, undefined, "Easel"),
  artSupplies: tile("▪", BRIGHT_RED, BG_FLOOR, false, false, undefined, "Art Supplies"),
  stool: tile("π", `${DIM}${MAGENTA}`, BG_FLOOR, true, true, "sit", "Stool"),

  // Sparse/abandoned furniture
  brokenDesk: tile("╧", `${DIM}${GRAY}`, BG_FLOOR, false, false, undefined, "Broken Desk"),
  cobweb: tile("~", `${DIM}${WHITE}`, BG_FLOOR, true, false, undefined, "Cobweb"),
  crate: tile("□", `${DIM}${YELLOW}`, BG_FLOOR, false, false, undefined, "Crate"),
  dustyChair: tile("ρ", `${DIM}${GRAY}`, BG_FLOOR, true, true, "sit", "Dusty Chair"),

  // Extra floors for themes (no name — background)
  woodFloor: tile("·", `${DIM}${YELLOW}`, "\x1b[48;5;94m", true),
  concreteFloor: tile("·", `${DIM}${WHITE}`, "\x1b[48;5;237m", true),

  // Interactive
  waterCooler: tile("O", BRIGHT_BLUE, BG_FLOOR, false, true, "water_cooler", "Water Cooler"),
  vendingMachine: tile("▌", MAGENTA, BG_FLOOR, false, true, "vending", "Vending Machine"),
  elevator: tile("⊞", BRIGHT_YELLOW, BG_FLOOR, true, true, "elevator", "Elevator"),
  stairsUp: tile("<", WHITE, BG_FLOOR, true, true, "stairs_up", "Stairs Up"),
  stairsDown: tile(">", WHITE, BG_FLOOR, true, true, "stairs_down", "Stairs Down"),
  serverRack: tile("█", BRIGHT_GREEN, BG_DARKER, false, false, undefined, "Server Rack"),
  coffeeMachine: tile("♨", `${BOLD}${YELLOW}`, BG_FLOOR, false, true, "coffee", "Coffee Machine"),
  reception: tile("▄", CYAN, BG_FLOOR, false, false, undefined, "Reception Desk"),

  // Streets (no name for road/sidewalk — background)
  road: tile(" ", "", BG_STREET, true),
  sidewalk: tile("·", `${DIM}${GRAY}`, BG_SIDEWALK, true),
  crosswalk: tile("═", `${DIM}${WHITE}`, BG_STREET, true, false, undefined, "Crosswalk"),
  lampPost: tile("┬", BRIGHT_YELLOW, BG_SIDEWALK, false, false, undefined, "Lamp Post"),
  mailbox: tile("▪", BLUE, BG_SIDEWALK, false, false, undefined, "Mailbox"),
  trashCan: tile("○", `${DIM}${WHITE}`, BG_SIDEWALK, false, false, undefined, "Trash Can"),
  bench: tile("═", `${DIM}${YELLOW}`, BG_SIDEWALK, true, true, "sit", "Bench"),
  newspaper: tile("□", `${DIM}${WHITE}`, BG_SIDEWALK, false, true, "read", "Newspaper"),

  // Park
  grass: tile("·", GREEN, BG_GRASS, true),
  tree: tile("♣", BRIGHT_GREEN, BG_GRASS, false, false, undefined, "Tree"),
  fountain: tile("◎", BRIGHT_BLUE, BG_GRASS, false, false, undefined, "Fountain"),
  parkBench: tile("═", `${DIM}${YELLOW}`, BG_GRASS, true, true, "sit", "Park Bench"),

  // Building exterior
  buildingWall: tile("█", `${DIM}${GRAY}`, BG_DARKER, false),
  buildingDoor: tile("▣", YELLOW, BG_DARKER, true, true, "enter_building", "Building Entrance"),
  window: tile("▪", BRIGHT_CYAN, BG_DARKER, false),
} as const;

export type TileId = keyof typeof TILES;
