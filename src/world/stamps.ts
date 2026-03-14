import type { Tile } from "../types.js";
import { TILES } from "./tiles.js";

// ─── Stamp types ─────────────────────────────────────────────────────────────

export interface Stamp {
  name: string;
  cells: (Tile | null)[][];  // null = transparent (don't place)
}

// ─── Placement ──────────────────────────────────────────────────────────────

/** Set of glyphs considered "empty floor" that stamps can overwrite */
const FLOOR_GLYPHS = new Set(["·", "░", " "]);

/**
 * Place a stamp at (x, y) in the tile grid.
 * Returns true if placed, false if it didn't fit.
 */
export function placeStamp(
  tiles: Tile[][],
  x: number,
  y: number,
  stamp: Stamp,
  force: boolean = false,
): boolean {
  const h = stamp.cells.length;
  const w = Math.max(...stamp.cells.map(row => row.length));

  // Bounds check
  if (y < 0 || x < 0 || y + h > tiles.length || x + w > (tiles[0]?.length ?? 0)) {
    return false;
  }

  // Check all non-null cells land on floor
  if (!force) {
    for (let dy = 0; dy < h; dy++) {
      const row = stamp.cells[dy]!;
      for (let dx = 0; dx < row.length; dx++) {
        if (row[dx] === null) continue;
        const existing = tiles[y + dy]?.[x + dx];
        if (!existing) return false;
        if (!FLOOR_GLYPHS.has(existing.glyph)) return false;
      }
    }
  }

  // Place tiles
  for (let dy = 0; dy < h; dy++) {
    const row = stamp.cells[dy]!;
    for (let dx = 0; dx < row.length; dx++) {
      const cell = row[dx];
      if (cell === null) continue;
      tiles[y + dy]![x + dx] = { ...cell } as Tile;
    }
  }

  return true;
}

// ─── Tile helpers ──────────────────────────────────────────────────────────────

const DIM = "\x1b[2m";
const BOLD = "\x1b[1m";
const WHITE = "\x1b[37m";
const RED = "\x1b[31m";
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";
const CYAN = "\x1b[36m";
const BRIGHT_CYAN = "\x1b[96m";
const BRIGHT_YELLOW = "\x1b[93m";
const BRIGHT_BLUE = "\x1b[94m";
const BRIGHT_GREEN = "\x1b[92m";
const BRIGHT_RED = "\x1b[91m";

const BG_FLOOR = "\x1b[48;5;235m";
const BG_DARK = "\x1b[48;5;233m";
const BG_GRASS = "\x1b[48;5;22m";
const BG_SIDEWALK = "\x1b[48;5;239m";

/** Shorthand for a non-walkable, non-interactive structural tile */
function s(glyph: string, fg: string, bg: string, name?: string): Tile {
  const t: Tile = { glyph, fg, bg, walkable: false, interactable: false };
  if (name) t.name = name;
  return t;
}


// ─── Stamp Library ──────────────────────────────────────────────────────────

// ─── Office Furniture ────────────────────────────────────────────────────────

/** Standard workstation: desk + computer + chair (2x2) */
export const workstation: Stamp = {
  name: "Workstation",
  cells: [
    [{ ...TILES.desk, name: "Desk" }, { ...TILES.computer }],
    [null, { ...TILES.chair }],
  ],
};

/** Cubicle cluster: 2 workstations side-by-side with dividers (7x3) */
export const cubicleCluster: Stamp = {
  name: "Cubicle Cluster",
  cells: [
    [
      s("┌", `${DIM}${WHITE}`, BG_DARK, "Cubicle Wall"),
      s("─", `${DIM}${WHITE}`, BG_DARK),
      s("╤", YELLOW, BG_FLOOR, "Desk"),
      s("┬", `${DIM}${WHITE}`, BG_DARK),
      s("╤", YELLOW, BG_FLOOR, "Desk"),
      s("─", `${DIM}${WHITE}`, BG_DARK),
      s("┐", `${DIM}${WHITE}`, BG_DARK),
    ],
    [
      s("│", `${DIM}${WHITE}`, BG_DARK),
      null,
      { ...TILES.computer },
      s("│", `${DIM}${WHITE}`, BG_DARK),
      { ...TILES.computer },
      null,
      s("│", `${DIM}${WHITE}`, BG_DARK),
    ],
    [
      s("└", `${DIM}${WHITE}`, BG_DARK),
      null,
      { ...TILES.chair },
      s("┴", `${DIM}${WHITE}`, BG_DARK),
      { ...TILES.chair },
      null,
      s("┘", `${DIM}${WHITE}`, BG_DARK),
    ],
  ],
};

/** Conference table with chairs (6x3) */
export const conferenceTable: Stamp = {
  name: "Conference Table",
  cells: [
    [null, { ...TILES.chair }, null, { ...TILES.chair }, null, null],
    [
      s("╔", `${DIM}${YELLOW}`, BG_FLOOR, "Conference Table"),
      s("═", `${DIM}${YELLOW}`, BG_FLOOR),
      s("═", `${DIM}${YELLOW}`, BG_FLOOR),
      s("═", `${DIM}${YELLOW}`, BG_FLOOR),
      s("═", `${DIM}${YELLOW}`, BG_FLOOR),
      s("╗", `${DIM}${YELLOW}`, BG_FLOOR),
    ],
    [null, { ...TILES.chair }, null, { ...TILES.chair }, null, null],
  ],
};

/** Corporate conference: mahogany table with leather chairs (6x3) */
export const corporateConference: Stamp = {
  name: "Corporate Conference Table",
  cells: [
    [null, { ...TILES.leatherChair }, null, { ...TILES.leatherChair }, null, null],
    [
      s("╔", `${BOLD}${RED}`, BG_FLOOR, "Mahogany Table"),
      s("═", `${BOLD}${RED}`, BG_FLOOR),
      s("═", `${BOLD}${RED}`, BG_FLOOR),
      s("═", `${BOLD}${RED}`, BG_FLOOR),
      s("═", `${BOLD}${RED}`, BG_FLOOR),
      s("╗", `${BOLD}${RED}`, BG_FLOOR),
    ],
    [null, { ...TILES.leatherChair }, null, { ...TILES.leatherChair }, null, null],
  ],
};

/** Executive desk with chair (4x3) */
export const executiveDesk: Stamp = {
  name: "Executive Desk",
  cells: [
    [
      s("╔", `${BOLD}${RED}`, BG_FLOOR, "Executive Desk"),
      s("═", `${BOLD}${RED}`, BG_FLOOR),
      s("═", `${BOLD}${RED}`, BG_FLOOR),
      s("╗", `${BOLD}${RED}`, BG_FLOOR),
    ],
    [
      s("║", `${BOLD}${RED}`, BG_FLOOR),
      { ...TILES.computer },
      null,
      s("║", `${BOLD}${RED}`, BG_FLOOR),
    ],
    [null, null, { ...TILES.leatherChair }, null],
  ],
};

/** Reception desk (6x2) */
export const receptionDesk: Stamp = {
  name: "Reception Desk",
  cells: [
    [
      s("▄", CYAN, BG_FLOOR, "Reception Desk"),
      s("▄", CYAN, BG_FLOOR),
      s("▄", CYAN, BG_FLOOR),
      s("▄", CYAN, BG_FLOOR),
      s("▄", CYAN, BG_FLOOR),
      s("▄", CYAN, BG_FLOOR),
    ],
    [
      { ...TILES.chair },
      null,
      null,
      null,
      null,
      { ...TILES.chair },
    ],
  ],
};

/** Server rack bank (4x2) */
export const serverRackBank: Stamp = {
  name: "Server Rack Bank",
  cells: [
    [
      { ...TILES.serverRack },
      { ...TILES.serverRack },
      { ...TILES.serverRack },
      { ...TILES.serverRack },
    ],
    [
      { ...TILES.serverRack },
      { ...TILES.serverRack },
      { ...TILES.serverRack },
      { ...TILES.serverRack },
    ],
  ],
};

/** Couch group: L-shaped seating with table (4x3) */
export const couchGroup: Stamp = {
  name: "Couch Group",
  cells: [
    [null, null, { ...TILES.couch }, null],
    [
      { ...TILES.couch },
      s("▬", `${DIM}${YELLOW}`, BG_FLOOR, "Coffee Table"),
      null,
      { ...TILES.couch },
    ],
    [null, null, null, null],
  ],
};

/** Kitchen corner: coffee + cooler + vending (3x2) */
export const kitchenCorner: Stamp = {
  name: "Kitchen",
  cells: [
    [
      { ...TILES.coffeeMachine },
      { ...TILES.waterCooler },
      { ...TILES.vendingMachine },
    ],
    [null, null, { ...TILES.chair }],
  ],
};

/** Startup lounge: beanbags in a circle (3x3) */
export const beanbagCircle: Stamp = {
  name: "Beanbag Lounge",
  cells: [
    [null, { ...TILES.beanbag }, null],
    [{ ...TILES.beanbag }, null, { ...TILES.beanbag }],
    [null, { ...TILES.beanbag }, null],
  ],
};

/** Ping pong table (4x2) */
export const pingPongTable: Stamp = {
  name: "Ping Pong Table",
  cells: [
    [
      s("┌", `${DIM}${WHITE}`, BG_FLOOR, "Ping Pong Table"),
      s("─", `${DIM}${WHITE}`, BG_FLOOR),
      s("─", `${DIM}${WHITE}`, BG_FLOOR),
      s("┐", `${DIM}${WHITE}`, BG_FLOOR),
    ],
    [
      s("└", `${DIM}${WHITE}`, BG_FLOOR),
      s("⊕", BRIGHT_YELLOW, BG_FLOOR),
      s("─", `${DIM}${WHITE}`, BG_FLOOR),
      s("┘", `${DIM}${WHITE}`, BG_FLOOR),
    ],
  ],
};

/** Bookshelf wall segment (4x1) */
export const bookshelfWall: Stamp = {
  name: "Bookshelf",
  cells: [
    [
      { ...TILES.bookshelf },
      { ...TILES.bookshelf },
      { ...TILES.bookshelf },
      { ...TILES.bookshelf },
    ],
  ],
};

/** Art studio corner: easels + supplies (3x2) */
export const artStudio: Stamp = {
  name: "Art Studio",
  cells: [
    [
      { ...TILES.easel },
      { ...TILES.easel },
      s("▪", BRIGHT_RED, BG_FLOOR, "Art Supplies"),
    ],
    [
      { ...TILES.stool },
      { ...TILES.stool },
      null,
    ],
  ],
};

// ─── Outdoor Stamps ──────────────────────────────────────────────────────────

/** Small tree (1x2 — canopy + trunk) */
export const smallTree: Stamp = {
  name: "Tree",
  cells: [
    [s("♣", BRIGHT_GREEN, BG_GRASS, "Tree")],
    [s("│", `${DIM}${YELLOW}`, BG_GRASS)],
  ],
};

/** Medium tree (3x3) */
export const mediumTree: Stamp = {
  name: "Tree",
  cells: [
    [null, s("♣", BRIGHT_GREEN, BG_GRASS, "Tree"), null],
    [s("♣", BRIGHT_GREEN, BG_GRASS), s("♣", BRIGHT_GREEN, BG_GRASS), s("♣", BRIGHT_GREEN, BG_GRASS)],
    [null, s("│", `${DIM}${YELLOW}`, BG_GRASS, "Tree Trunk"), null],
  ],
};

/** Big tree (5x4) */
export const bigTree: Stamp = {
  name: "Big Tree",
  cells: [
    [null, s("♣", BRIGHT_GREEN, BG_GRASS, "Tree"), s("♣", BRIGHT_GREEN, BG_GRASS), s("♣", BRIGHT_GREEN, BG_GRASS), null],
    [s("♣", BRIGHT_GREEN, BG_GRASS), s("♣", `${BOLD}${GREEN}`, BG_GRASS), s("♣", `${BOLD}${GREEN}`, BG_GRASS), s("♣", `${BOLD}${GREEN}`, BG_GRASS), s("♣", BRIGHT_GREEN, BG_GRASS)],
    [null, s("♣", BRIGHT_GREEN, BG_GRASS), s("♣", BRIGHT_GREEN, BG_GRASS), s("♣", BRIGHT_GREEN, BG_GRASS), null],
    [null, null, s("│", `${DIM}${YELLOW}`, BG_GRASS, "Tree Trunk"), null, null],
  ],
};

/** Fountain (5x5) */
export const fountainStamp: Stamp = {
  name: "Fountain",
  cells: [
    [null, null, s("~", BRIGHT_BLUE, BG_GRASS, "Fountain"), null, null],
    [null, s("~", BRIGHT_BLUE, BG_GRASS), s("◎", BRIGHT_CYAN, BG_GRASS, "Fountain"), s("~", BRIGHT_BLUE, BG_GRASS), null],
    [s("~", BRIGHT_BLUE, BG_GRASS), s("◎", BRIGHT_CYAN, BG_GRASS), s("◎", `${BOLD}${BRIGHT_BLUE}`, BG_GRASS), s("◎", BRIGHT_CYAN, BG_GRASS), s("~", BRIGHT_BLUE, BG_GRASS)],
    [null, s("~", BRIGHT_BLUE, BG_GRASS), s("◎", BRIGHT_CYAN, BG_GRASS), s("~", BRIGHT_BLUE, BG_GRASS), null],
    [null, null, s("~", BRIGHT_BLUE, BG_GRASS), null, null],
  ],
};

/** Park bench set: bench between trees (5x2) */
export const parkBenchSet: Stamp = {
  name: "Park Bench Set",
  cells: [
    [s("♣", BRIGHT_GREEN, BG_GRASS, "Tree"), null, null, null, s("♣", BRIGHT_GREEN, BG_GRASS, "Tree")],
    [null, { ...TILES.parkBench }, { ...TILES.parkBench }, { ...TILES.parkBench }, null],
  ],
};

/** Lamp + bench combo for streets (1x3) */
export const lampBench: Stamp = {
  name: "Lamp Post & Bench",
  cells: [
    [s("┬", BRIGHT_YELLOW, BG_SIDEWALK, "Lamp Post")],
    [{ ...TILES.bench }],
    [null],
  ],
};

/** Flower bed (4x2) */
export const flowerBed: Stamp = {
  name: "Flower Bed",
  cells: [
    [
      s("✿", BRIGHT_RED, BG_GRASS, "Flowers"),
      s("✿", BRIGHT_YELLOW, BG_GRASS, "Flowers"),
      s("✿", BRIGHT_CYAN, BG_GRASS, "Flowers"),
      s("✿", BRIGHT_RED, BG_GRASS, "Flowers"),
    ],
    [
      s("✿", BRIGHT_YELLOW, BG_GRASS),
      s("✿", BRIGHT_RED, BG_GRASS),
      s("✿", BRIGHT_YELLOW, BG_GRASS),
      s("✿", BRIGHT_CYAN, BG_GRASS),
    ],
  ],
};

/** Bus stop (3x3) */
export const busStop: Stamp = {
  name: "Bus Stop",
  cells: [
    [s("┬", BRIGHT_YELLOW, BG_SIDEWALK, "Bus Stop"), s("─", `${DIM}${WHITE}`, BG_SIDEWALK), s("─", `${DIM}${WHITE}`, BG_SIDEWALK)],
    [null, { ...TILES.bench }, null],
    [null, null, null],
  ],
};

// ─── Plaza / Special Stamps ─────────────────────────────────────────────────

/** Welcome kiosk (5x4) */
export const welcomeKiosk: Stamp = {
  name: "Welcome Kiosk",
  cells: [
    [
      s("╔", BRIGHT_CYAN, BG_FLOOR, "Welcome Kiosk"),
      s("═", BRIGHT_CYAN, BG_FLOOR),
      s("═", BRIGHT_CYAN, BG_FLOOR),
      s("═", BRIGHT_CYAN, BG_FLOOR),
      s("╗", BRIGHT_CYAN, BG_FLOOR),
    ],
    [
      s("║", BRIGHT_CYAN, BG_FLOOR),
      null,
      {
        glyph: "█",
        fg: `${BOLD}${BRIGHT_CYAN}`,
        bg: BG_FLOOR,
        walkable: false,
        interactable: true,
        interactType: "terminal",
        name: "Welcome Terminal",
      },
      null,
      s("║", BRIGHT_CYAN, BG_FLOOR),
    ],
    [
      s("║", BRIGHT_CYAN, BG_FLOOR),
      null,
      null,
      null,
      s("║", BRIGHT_CYAN, BG_FLOOR),
    ],
    [
      s("╚", BRIGHT_CYAN, BG_FLOOR),
      s("═", BRIGHT_CYAN, BG_FLOOR),
      s("═", BRIGHT_CYAN, BG_FLOOR),
      s("═", BRIGHT_CYAN, BG_FLOOR),
      s("╝", BRIGHT_CYAN, BG_FLOOR),
    ],
  ],
};

/** Notice board (5x3) */
export const noticeBoard: Stamp = {
  name: "Notice Board",
  cells: [
    [
      s("╔", BRIGHT_YELLOW, BG_FLOOR, "Notice Board"),
      s("═", BRIGHT_YELLOW, BG_FLOOR),
      s("═", BRIGHT_YELLOW, BG_FLOOR),
      s("═", BRIGHT_YELLOW, BG_FLOOR),
      s("╗", BRIGHT_YELLOW, BG_FLOOR),
    ],
    [
      s("║", BRIGHT_YELLOW, BG_FLOOR),
      {
        glyph: "▒",
        fg: `${BOLD}${BRIGHT_YELLOW}`,
        bg: BG_FLOOR,
        walkable: false,
        interactable: true,
        interactType: "notice_board",
        name: "Notice Board",
      },
      s("▒", BRIGHT_YELLOW, BG_FLOOR),
      s("▒", BRIGHT_YELLOW, BG_FLOOR),
      s("║", BRIGHT_YELLOW, BG_FLOOR),
    ],
    [
      s("╚", BRIGHT_YELLOW, BG_FLOOR),
      s("═", BRIGHT_YELLOW, BG_FLOOR),
      s("═", BRIGHT_YELLOW, BG_FLOOR),
      s("═", BRIGHT_YELLOW, BG_FLOOR),
      s("╝", BRIGHT_YELLOW, BG_FLOOR),
    ],
  ],
};

/** Planter box (4x3) */
export const planterBox: Stamp = {
  name: "Planter Box",
  cells: [
    [
      s("┌", `${DIM}${YELLOW}`, BG_FLOOR, "Planter"),
      s("─", `${DIM}${YELLOW}`, BG_FLOOR),
      s("─", `${DIM}${YELLOW}`, BG_FLOOR),
      s("┐", `${DIM}${YELLOW}`, BG_FLOOR),
    ],
    [
      s("│", `${DIM}${YELLOW}`, BG_FLOOR),
      s("✦", GREEN, BG_FLOOR, "Plant"),
      s("✦", BRIGHT_GREEN, BG_FLOOR, "Plant"),
      s("│", `${DIM}${YELLOW}`, BG_FLOOR),
    ],
    [
      s("└", `${DIM}${YELLOW}`, BG_FLOOR),
      s("─", `${DIM}${YELLOW}`, BG_FLOOR),
      s("─", `${DIM}${YELLOW}`, BG_FLOOR),
      s("┘", `${DIM}${YELLOW}`, BG_FLOOR),
    ],
  ],
};

// ─── All stamps for easy access ─────────────────────────────────────────────

export const STAMPS = {
  // Office
  workstation,
  cubicleCluster,
  conferenceTable,
  corporateConference,
  executiveDesk,
  receptionDesk,
  serverRackBank,
  couchGroup,
  kitchenCorner,
  beanbagCircle,
  pingPongTable,
  bookshelfWall,
  artStudio,
  // Outdoor
  smallTree,
  mediumTree,
  bigTree,
  fountainStamp,
  parkBenchSet,
  lampBench,
  flowerBed,
  busStop,
  // Plaza/Special
  welcomeKiosk,
  noticeBoard,
  planterBox,
} as const;
