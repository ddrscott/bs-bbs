import type { Tile, Room, RoomType } from "../types.js";
import { CHUNK_SIZE } from "../types.js";
import { TILES } from "./tiles.js";
import { Rng, hashCoords } from "./seed.js";
import { placeArtInBuilding, getArtPool } from "./art.js";
import { placeStamp, STAMPS } from "./stamps.js";

// ─── BSP Tree ─────────────────────────────────────────────────────────────────

interface BSPNode {
  x: number;
  y: number;
  w: number;
  h: number;
  left?: BSPNode;
  right?: BSPNode;
  room?: Room;
}

function splitBSP(rng: Rng, node: BSPNode, depth: number, minSize: number = 12): void {
  if (depth <= 0 || node.w < minSize || node.h < minSize) return;

  const splitH = node.w > node.h ? false : node.h > node.w ? true : rng.chance(0.5);
  const minHalf = Math.max(6, Math.floor(minSize / 2));

  if (splitH) {
    const split = rng.int(Math.floor(node.h * 0.35), Math.floor(node.h * 0.65));
    if (split < minHalf || node.h - split < minHalf) return;
    node.left = { x: node.x, y: node.y, w: node.w, h: split };
    node.right = { x: node.x, y: node.y + split, w: node.w, h: node.h - split };
  } else {
    const split = rng.int(Math.floor(node.w * 0.35), Math.floor(node.w * 0.65));
    if (split < minHalf || node.w - split < minHalf) return;
    node.left = { x: node.x, y: node.y, w: split, h: node.h };
    node.right = { x: node.x + split, y: node.y, w: node.w - split, h: node.h };
  }

  splitBSP(rng, node.left, depth - 1, minSize);
  splitBSP(rng, node.right, depth - 1, minSize);
}

function collectLeaves(node: BSPNode): BSPNode[] {
  if (!node.left && !node.right) return [node];
  const leaves: BSPNode[] = [];
  if (node.left) leaves.push(...collectLeaves(node.left));
  if (node.right) leaves.push(...collectLeaves(node.right));
  return leaves;
}

// ─── Office Biome Types ──────────────────────────────────────────────────────

/** Size category: controls BSP depth and min room size */
type SizeCategory = "small" | "medium" | "large" | "xl";

/** Layout style: controls room type distribution */
type LayoutStyle = "cubicle_farm" | "open_plan" | "private_offices" | "conference_heavy" | "reception_wing";

/** Furnishing theme: controls what furniture goes in rooms */
type FurnishingTheme = "standard" | "startup" | "corporate" | "creative" | "sparse";

interface OfficeBiome {
  size: SizeCategory;
  layout: LayoutStyle;
  theme: FurnishingTheme;
}

/** Derive biome from seed using independent noise layers */
function deriveOfficeBiome(seed: number): OfficeBiome {
  // Use three independent hash layers so each axis varies independently
  const sizeRng = new Rng(hashCoords(seed, 111, 222));
  const layoutRng = new Rng(hashCoords(seed, 333, 444));
  const themeRng = new Rng(hashCoords(seed, 555, 666));

  const sizes: SizeCategory[] = ["small", "medium", "medium", "large", "xl"];
  const layouts: LayoutStyle[] = ["cubicle_farm", "open_plan", "private_offices", "conference_heavy", "reception_wing"];
  const themes: FurnishingTheme[] = ["standard", "startup", "corporate", "creative", "sparse"];

  return {
    size: sizeRng.pick(sizes),
    layout: layoutRng.pick(layouts),
    theme: themeRng.pick(themes),
  };
}

// ─── Size → BSP parameters ──────────────────────────────────────────────────

function getBSPParams(size: SizeCategory): { depth: number; minSize: number } {
  switch (size) {
    case "small": return { depth: 5, minSize: 10 };   // Many small rooms
    case "medium": return { depth: 4, minSize: 12 };   // Default
    case "large": return { depth: 3, minSize: 16 };    // Fewer, larger rooms
    case "xl": return { depth: 2, minSize: 22 };       // Very few, huge rooms
  }
}

// ─── Layout → Room type assignment ──────────────────────────────────────────

const LAYOUT_ROOM_POOLS: Record<LayoutStyle, RoomType[]> = {
  cubicle_farm: ["office", "office", "office", "office", "office", "break_room", "bathroom"],
  open_plan: ["office", "office", "conference", "break_room", "lobby"],
  private_offices: ["office", "office", "office", "conference", "server_room", "bathroom"],
  conference_heavy: ["conference", "conference", "conference", "office", "lobby", "break_room"],
  reception_wing: ["lobby", "lobby", "office", "conference", "break_room", "bathroom"],
};

function assignRoomType(rng: Rng, index: number, total: number, layout: LayoutStyle): RoomType {
  if (index === 0) return "lobby";
  if (index === total - 1 && total > 3) return "break_room";
  return rng.pick(LAYOUT_ROOM_POOLS[layout]);
}

// ─── Theme-aware furniture placement ────────────────────────────────────────

function furnishRoom(tiles: Tile[][], room: Room, rng: Rng, theme: FurnishingTheme): void {
  switch (room.type) {
    case "office":
      placeThemedOffice(tiles, room, rng, theme);
      break;
    case "conference":
      placeThemedConference(tiles, room, rng, theme);
      break;
    case "break_room":
      placeThemedBreakRoom(tiles, room, rng, theme);
      break;
    case "server_room":
      placeServerRoom(tiles, room, rng);
      break;
    case "bathroom":
      placeBathroom(tiles, room, rng);
      break;
    case "lobby":
      placeThemedLobby(tiles, room, rng, theme);
      break;
    default:
      break;
  }
}

// ─── Themed office placement ────────────────────────────────────────────────

function placeThemedOffice(tiles: Tile[][], room: Room, rng: Rng, theme: FurnishingTheme): void {
  // Apply themed floor first
  applyThemedFloor(tiles, room, theme);

  switch (theme) {
    case "startup":
      placeStartupOffice(tiles, room, rng);
      break;
    case "corporate":
      placeCorporateOffice(tiles, room, rng);
      break;
    case "creative":
      placeCreativeOffice(tiles, room, rng);
      break;
    case "sparse":
      placeSparseOffice(tiles, room, rng);
      break;
    default:
      placeStandardOffice(tiles, room, rng);
      break;
  }
}

function placeStandardOffice(tiles: Tile[][], room: Room, rng: Rng): void {
  // Try cubicle clusters for large rooms, workstations for medium
  if (room.w >= 12 && room.h >= 8) {
    // Place cubicle clusters in rows
    for (let y = room.y + 2; y < room.y + room.h - 4; y += 4) {
      for (let x = room.x + 2; x < room.x + room.w - 8; x += 8) {
        placeStamp(tiles, x, y, STAMPS.cubicleCluster);
      }
    }
  } else {
    // Workstations for smaller rooms
    for (let y = room.y + 2; y < room.y + room.h - 3; y += 3) {
      for (let x = room.x + 2; x < room.x + room.w - 3; x += 3) {
        placeStamp(tiles, x, y, STAMPS.workstation);
      }
    }
  }
  if (rng.chance(0.6)) tiles[room.y + 1]![room.x + room.w - 2] = { ...TILES.filing };
  if (rng.chance(0.4)) tiles[room.y + 1]![room.x + 1] = { ...TILES.plant };
}

function placeStartupOffice(tiles: Tile[][], room: Room, rng: Rng): void {
  // Standing desks along walls
  for (let x = room.x + 2; x < room.x + room.w - 2; x += 3) {
    tiles[room.y + 1]![x] = { ...TILES.standingDesk };
    if (x + 1 < room.x + room.w - 1) {
      tiles[room.y + 1]![x + 1] = { ...TILES.computer };
    }
  }
  // Beanbag circle in center
  const midY = room.y + Math.floor(room.h / 2);
  const midX = room.x + Math.floor(room.w / 2);
  if (room.w >= 8 && room.h >= 8) {
    placeStamp(tiles, midX - 1, midY - 1, STAMPS.beanbagCircle);
  } else {
    tiles[midY]![midX] = { ...TILES.beanbag };
    if (midX + 2 < room.x + room.w - 1) tiles[midY]![midX + 2] = { ...TILES.beanbag };
  }
  // Whiteboard on wall
  if (rng.chance(0.8)) {
    tiles[room.y + 1]![room.x + Math.floor(room.w / 2)] = { ...TILES.whiteboard };
  }
  // Plants - startups love plants
  if (rng.chance(0.7)) tiles[room.y + room.h - 2]![room.x + 1] = { ...TILES.plant };
  if (rng.chance(0.5)) tiles[room.y + room.h - 2]![room.x + room.w - 2] = { ...TILES.plant };
}

function placeCorporateOffice(tiles: Tile[][], room: Room, rng: Rng): void {
  const midX = room.x + Math.floor(room.w / 2);
  const midY = room.y + Math.floor(room.h / 2);

  // Executive desk stamp in center
  if (room.w >= 8 && room.h >= 8) {
    placeStamp(tiles, midX - 2, midY - 1, STAMPS.executiveDesk);
  } else {
    // Fallback for small rooms
    tiles[midY]![midX] = { ...TILES.mahoganyDesk };
    if (midX - 1 > room.x) tiles[midY]![midX - 1] = { ...TILES.mahoganyDesk };
    if (midY + 1 < room.y + room.h - 1) tiles[midY + 1]![midX] = { ...TILES.leatherChair };
    if (midX + 1 < room.x + room.w - 1) tiles[midY]![midX + 1] = { ...TILES.computer };
  }

  // Bookshelf wall along top
  if (room.w >= 8) {
    placeStamp(tiles, room.x + 1, room.y + 1, STAMPS.bookshelfWall);
  } else {
    for (let x = room.x + 1; x < room.x + room.w - 1; x += 2) {
      if (tiles[room.y + 1]![x]!.glyph === "·" || tiles[room.y + 1]![x]!.glyph === TILES.woodFloor.glyph) {
        tiles[room.y + 1]![x] = { ...TILES.bookshelf };
      }
    }
  }

  // Globe in corner
  if (rng.chance(0.5)) tiles[room.y + room.h - 2]![room.x + room.w - 2] = { ...TILES.globe };
  // Plant
  if (rng.chance(0.6)) tiles[room.y + room.h - 2]![room.x + 1] = { ...TILES.plant };

  // Guest chairs facing desk
  if (midY - 1 > room.y + 1) {
    if (midX - 1 > room.x) tiles[midY - 1]![midX - 1] = { ...TILES.leatherChair };
    if (midX + 1 < room.x + room.w - 1) tiles[midY - 1]![midX + 1] = { ...TILES.leatherChair };
  }
}

function placeCreativeOffice(tiles: Tile[][], room: Room, rng: Rng): void {
  // Drafting tables, easels, art supplies scattered
  for (let y = room.y + 2; y < room.y + room.h - 2; y += 3) {
    for (let x = room.x + 2; x < room.x + room.w - 2; x += 4) {
      tiles[y]![x] = { ...TILES.draftingTable };
      if (y + 1 < room.y + room.h - 1) tiles[y + 1]![x] = { ...TILES.stool };
    }
  }
  // Easels along wall
  if (room.w > 6) {
    tiles[room.y + 1]![room.x + 2] = { ...TILES.easel };
    if (room.x + 4 < room.x + room.w - 1) tiles[room.y + 1]![room.x + 4] = { ...TILES.easel };
  }
  // Art supplies scattered
  for (let i = 0; i < 3; i++) {
    const sx = rng.int(room.x + 1, room.x + room.w - 2);
    const sy = rng.int(room.y + 1, room.y + room.h - 2);
    const t = tiles[sy]![sx]!;
    if (t.glyph === "·" || t.glyph === TILES.woodFloor.glyph) {
      tiles[sy]![sx] = { ...TILES.artSupplies };
    }
  }
  // Plants
  if (rng.chance(0.5)) tiles[room.y + room.h - 2]![room.x + 1] = { ...TILES.plant };
}

function placeSparseOffice(tiles: Tile[][], room: Room, rng: Rng): void {
  // Mostly empty, some broken furniture, cobwebs
  // One broken desk somewhere
  const dx = rng.int(room.x + 2, room.x + room.w - 3);
  const dy = rng.int(room.y + 2, room.y + room.h - 3);
  tiles[dy]![dx] = { ...TILES.brokenDesk };
  if (dy + 1 < room.y + room.h - 1) tiles[dy + 1]![dx] = { ...TILES.dustyChair };

  // Crate in corner
  if (rng.chance(0.6)) tiles[room.y + 1]![room.x + 1] = { ...TILES.crate };
  if (rng.chance(0.4)) tiles[room.y + 1]![room.x + room.w - 2] = { ...TILES.crate };

  // Cobwebs in corners
  tiles[room.y + 1]![room.x + room.w - 2] = { ...TILES.cobweb };
  if (rng.chance(0.5)) tiles[room.y + room.h - 2]![room.x + 1] = { ...TILES.cobweb };

  // Scattered cobwebs
  for (let i = 0; i < 2; i++) {
    const cx = rng.int(room.x + 1, room.x + room.w - 2);
    const cy = rng.int(room.y + 1, room.y + room.h - 2);
    const t = tiles[cy]![cx]!;
    if (t.glyph === "·" || t.glyph === TILES.concreteFloor.glyph) {
      tiles[cy]![cx] = { ...TILES.cobweb };
    }
  }
}

// ─── Themed conference rooms ────────────────────────────────────────────────

function placeThemedConference(tiles: Tile[][], room: Room, rng: Rng, theme: FurnishingTheme): void {
  applyThemedFloor(tiles, room, theme);

  const tableY = room.y + Math.floor(room.h / 2);
  const midX = room.x + Math.floor(room.w / 2);

  if (theme === "startup") {
    // Round table style with beanbags
    const startX = room.x + Math.floor(room.w / 3);
    const endX = room.x + Math.floor(room.w * 2 / 3);
    for (let x = startX; x < endX; x++) {
      tiles[tableY]![x] = { ...TILES.table };
    }
    for (let x = startX; x < endX; x += 2) {
      if (tableY - 1 >= room.y + 1) tiles[tableY - 1]![x] = { ...TILES.beanbag };
      if (tableY + 1 < room.y + room.h - 1) tiles[tableY + 1]![x] = { ...TILES.beanbag };
    }
    tiles[room.y + 1]![room.x + 2] = { ...TILES.whiteboard };
    if (room.w > 8) tiles[room.y + 1]![room.x + room.w - 3] = { ...TILES.whiteboard };
  } else if (theme === "corporate") {
    // Corporate conference table stamp
    if (room.w >= 10 && room.h >= 7) {
      placeStamp(tiles, midX - 3, tableY - 1, STAMPS.corporateConference);
    } else {
      for (let x = room.x + 2; x < room.x + room.w - 2; x++) {
        tiles[tableY]![x] = { ...TILES.mahoganyDesk };
      }
      for (let x = room.x + 2; x < room.x + room.w - 2; x += 2) {
        if (tableY - 1 >= room.y + 1) tiles[tableY - 1]![x] = { ...TILES.leatherChair };
        if (tableY + 1 < room.y + room.h - 1) tiles[tableY + 1]![x] = { ...TILES.leatherChair };
      }
    }
    if (rng.chance(0.5)) tiles[room.y + 1]![midX] = { ...TILES.whiteboard };
  } else if (theme === "sparse") {
    tiles[tableY]![midX] = { ...TILES.brokenDesk };
    if (tableY + 1 < room.y + room.h - 1) tiles[tableY + 1]![midX] = { ...TILES.dustyChair };
    tiles[room.y + 1]![room.x + room.w - 2] = { ...TILES.cobweb };
  } else {
    // Standard / creative — use conference table stamp
    if (room.w >= 10 && room.h >= 7) {
      placeStamp(tiles, midX - 3, tableY - 1, STAMPS.conferenceTable);
    } else {
      for (let x = room.x + 2; x < room.x + room.w - 2; x++) {
        tiles[tableY]![x] = { ...TILES.table };
      }
      const chairTile = theme === "creative" ? TILES.stool : TILES.chair;
      for (let x = room.x + 2; x < room.x + room.w - 2; x += 2) {
        if (tableY - 1 >= room.y + 1) tiles[tableY - 1]![x] = { ...chairTile };
        if (tableY + 1 < room.y + room.h - 1) tiles[tableY + 1]![x] = { ...chairTile };
      }
    }
    if (rng.chance(0.7)) {
      tiles[room.y + 1]![midX] = { ...TILES.whiteboard };
    }
  }
}

// ─── Themed break rooms ─────────────────────────────────────────────────────

function placeThemedBreakRoom(tiles: Tile[][], room: Room, rng: Rng, theme: FurnishingTheme): void {
  applyThemedFloor(tiles, room, theme);

  if (theme === "startup") {
    // Ping pong + minibar + beanbags
    tiles[room.y + 1]![room.x + 1] = { ...TILES.coffeeMachine };
    tiles[room.y + 1]![room.x + room.w - 2] = { ...TILES.minibar };
    const midY = room.y + Math.floor(room.h / 2);
    const midX = room.x + Math.floor(room.w / 2);
    if (room.w >= 8 && room.h >= 6) {
      placeStamp(tiles, midX - 2, midY, STAMPS.pingPongTable);
    } else {
      tiles[midY]![midX] = { ...TILES.pingPong };
    }
    if (room.h > 6) {
      placeStamp(tiles, room.x + 1, room.y + room.h - 4, STAMPS.beanbagCircle);
    }
    if (rng.chance(0.5)) tiles[room.y + 1]![room.x + 3] = { ...TILES.plant };
  } else if (theme === "corporate") {
    // Kitchen corner + couch group
    placeStamp(tiles, room.x + 1, room.y + 1, STAMPS.kitchenCorner);
    if (rng.chance(0.5) && room.h > 7 && room.w >= 8) {
      placeStamp(tiles, room.x + Math.floor(room.w / 2) - 2, room.y + room.h - 4, STAMPS.couchGroup);
    }
    tiles[room.y + 1]![room.x + room.w - 2] = { ...TILES.plant };
  } else if (theme === "sparse") {
    tiles[room.y + 1]![room.x + 1] = { ...TILES.waterCooler };
    if (rng.chance(0.3)) {
      tiles[room.y + 1]![room.x + room.w - 2] = { ...TILES.crate };
    }
    tiles[room.y + room.h - 2]![room.x + room.w - 2] = { ...TILES.cobweb };
  } else {
    // Standard / creative break room — kitchen corner + table
    placeStamp(tiles, room.x + 1, room.y + 1, STAMPS.kitchenCorner);
    const midY = room.y + Math.floor(room.h / 2);
    const midX = room.x + Math.floor(room.w / 2);
    tiles[midY]![midX] = { ...TILES.table };
    if (midX - 1 >= room.x + 1) tiles[midY]![midX - 1] = { ...TILES.chair };
    if (midX + 1 < room.x + room.w - 1) tiles[midY]![midX + 1] = { ...TILES.chair };
    if (rng.chance(0.5) && room.h > 6) {
      tiles[room.y + room.h - 2]![room.x + 1] = { ...TILES.couch };
    }
  }
}

// ─── Themed lobbies ─────────────────────────────────────────────────────────

function placeThemedLobby(tiles: Tile[][], room: Room, rng: Rng, theme: FurnishingTheme): void {
  // All lobbies get carpet
  for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
    for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
      if (tiles[y]![x]!.walkable) {
        tiles[y]![x] = { ...TILES.carpet };
      }
    }
  }

  const midX = room.x + Math.floor(room.w / 2);

  if (theme === "startup") {
    // Reception desk + beanbag circle
    if (room.w >= 10) {
      placeStamp(tiles, midX - 3, room.y + 2, STAMPS.receptionDesk);
    } else {
      tiles[room.y + 2]![midX] = { ...TILES.reception };
      if (midX + 1 < room.x + room.w - 1) tiles[room.y + 2]![midX + 1] = { ...TILES.reception };
    }
    if (room.h > 7 && room.w >= 7) {
      placeStamp(tiles, room.x + 1, room.y + room.h - 4, STAMPS.beanbagCircle);
    } else if (room.h > 6) {
      tiles[room.y + room.h - 2]![room.x + 1] = { ...TILES.beanbag };
      tiles[room.y + room.h - 2]![room.x + 2] = { ...TILES.beanbag };
    }
    tiles[room.y + 1]![room.x + 1] = { ...TILES.plant };
    if (room.w > 6) tiles[room.y + 1]![room.x + room.w - 2] = { ...TILES.plant };
  } else if (theme === "corporate") {
    // Grand reception desk
    if (room.w >= 10) {
      placeStamp(tiles, midX - 3, room.y + 2, STAMPS.receptionDesk);
    } else {
      tiles[room.y + 2]![midX] = { ...TILES.reception };
      if (midX + 1 < room.x + room.w - 1) tiles[room.y + 2]![midX + 1] = { ...TILES.reception };
    }
    // Bookshelves on side walls
    for (let y = room.y + 2; y < room.y + room.h - 2; y += 2) {
      tiles[y]![room.x + 1] = { ...TILES.bookshelf };
    }
    if (room.h > 7 && room.w >= 8) {
      placeStamp(tiles, room.x + 2, room.y + room.h - 4, STAMPS.couchGroup);
    } else if (room.h > 6) {
      tiles[room.y + room.h - 2]![room.x + 1] = { ...TILES.couch };
      tiles[room.y + room.h - 2]![room.x + 2] = { ...TILES.couch };
    }
    tiles[room.y + 1]![room.x + 1] = { ...TILES.plant };
    if (room.w > 6) tiles[room.y + 1]![room.x + room.w - 2] = { ...TILES.plant };
    if (rng.chance(0.6) && room.w > 8) {
      tiles[room.y + room.h - 2]![room.x + room.w - 2] = { ...TILES.globe };
    }
  } else if (theme === "sparse") {
    tiles[room.y + 2]![midX] = { ...TILES.brokenDesk };
    tiles[room.y + 1]![room.x + 1] = { ...TILES.cobweb };
    tiles[room.y + 1]![room.x + room.w - 2] = { ...TILES.cobweb };
    if (rng.chance(0.4)) tiles[room.y + room.h - 2]![room.x + 1] = { ...TILES.crate };
  } else {
    // Standard / creative lobby — reception desk + couch group
    if (room.w >= 10) {
      placeStamp(tiles, midX - 3, room.y + 2, STAMPS.receptionDesk);
    } else {
      tiles[room.y + 2]![midX] = { ...TILES.reception };
      if (midX + 1 < room.x + room.w - 1) tiles[room.y + 2]![midX + 1] = { ...TILES.reception };
    }
    if (room.h > 7 && room.w >= 8) {
      placeStamp(tiles, room.x + 2, room.y + room.h - 4, STAMPS.couchGroup);
    } else if (room.h > 6) {
      tiles[room.y + room.h - 2]![room.x + 1] = { ...TILES.couch };
      tiles[room.y + room.h - 2]![room.x + 2] = { ...TILES.couch };
    }
    tiles[room.y + 1]![room.x + 1] = { ...TILES.plant };
    if (room.w > 6) tiles[room.y + 1]![room.x + room.w - 2] = { ...TILES.plant };
    if (theme === "creative") {
      if (room.w > 8) tiles[room.y + room.h - 2]![room.x + room.w - 2] = { ...TILES.easel };
    }
  }
  void rng;
}

// ─── Unchanged room types ───────────────────────────────────────────────────

function placeServerRoom(tiles: Tile[][], room: Room, _rng: Rng): void {
  // Try server rack bank stamps, fall back to individual racks
  if (room.w >= 8 && room.h >= 6) {
    for (let y = room.y + 1; y < room.y + room.h - 3; y += 3) {
      for (let x = room.x + 2; x < room.x + room.w - 5; x += 5) {
        placeStamp(tiles, x, y, STAMPS.serverRackBank);
      }
    }
  } else {
    for (let y = room.y + 1; y < room.y + room.h - 1; y += 2) {
      for (let x = room.x + 2; x < room.x + room.w - 2; x += 3) {
        tiles[y]![x] = { ...TILES.serverRack };
      }
    }
  }
}

function placeBathroom(tiles: Tile[][], room: Room, _rng: Rng): void {
  for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
    for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
      tiles[y]![x] = { ...TILES.tile_floor };
    }
  }
}

// ─── Apply themed floor tiles ───────────────────────────────────────────────

function applyThemedFloor(tiles: Tile[][], room: Room, theme: FurnishingTheme): void {
  let floorTile: Tile | null = null;
  switch (theme) {
    case "corporate":
      floorTile = TILES.woodFloor;
      break;
    case "sparse":
      floorTile = TILES.concreteFloor;
      break;
    default:
      return; // standard/startup/creative keep default floor
  }
  for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
    for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
      if (tiles[y]![x]!.glyph === "·") {
        tiles[y]![x] = { ...floorTile };
      }
    }
  }
}

// ─── Generate building floor ──────────────────────────────────────────────────

export function generateBuildingFloor(seed: number): { tiles: Tile[][]; rooms: Room[] } {
  const rng = new Rng(seed);
  const biome = deriveOfficeBiome(seed);
  const bspParams = getBSPParams(biome.size);

  // Initialize with floor
  const tiles: Tile[][] = [];
  for (let y = 0; y < CHUNK_SIZE; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < CHUNK_SIZE; x++) {
      row.push({ ...TILES.floor });
    }
    tiles.push(row);
  }

  // Outer walls
  for (let x = 0; x < CHUNK_SIZE; x++) {
    tiles[0]![x] = { ...TILES.wallH };
    tiles[CHUNK_SIZE - 1]![x] = { ...TILES.wallH };
  }
  for (let y = 0; y < CHUNK_SIZE; y++) {
    tiles[y]![0] = { ...TILES.wallV };
    tiles[y]![CHUNK_SIZE - 1] = { ...TILES.wallV };
  }
  tiles[0]![0] = { ...TILES.wallTL };
  tiles[0]![CHUNK_SIZE - 1] = { ...TILES.wallTR };
  tiles[CHUNK_SIZE - 1]![0] = { ...TILES.wallBL };
  tiles[CHUNK_SIZE - 1]![CHUNK_SIZE - 1] = { ...TILES.wallBR };

  // Entrance doors on each outer wall for building access from streets
  const mid = Math.floor(CHUNK_SIZE / 2);
  const entranceOffsets = [-4, 0, 4];
  for (const offset of entranceOffsets) {
    const pos = mid + offset;
    if (pos > 0 && pos < CHUNK_SIZE - 1) {
      tiles[0]![pos] = { ...TILES.doorOpen };              // top wall
      tiles[CHUNK_SIZE - 1]![pos] = { ...TILES.doorOpen };  // bottom wall
      tiles[pos]![0] = { ...TILES.doorOpen };               // left wall
      tiles[pos]![CHUNK_SIZE - 1] = { ...TILES.doorOpen };  // right wall
    }
  }

  // BSP split interior — depth and min size vary by biome size
  const root: BSPNode = { x: 1, y: 1, w: CHUNK_SIZE - 2, h: CHUNK_SIZE - 2 };
  splitBSP(rng, root, bspParams.depth, bspParams.minSize);

  const leaves = collectLeaves(root);
  const rooms: Room[] = [];

  leaves.forEach((leaf, i) => {
    // Shrink leaf to room with 1-tile margin
    const rx = leaf.x + 1;
    const ry = leaf.y + 1;
    const rw = leaf.w - 2;
    const rh = leaf.h - 2;
    if (rw < 4 || rh < 4) return;

    const roomType = assignRoomType(rng, i, leaves.length, biome.layout);
    const room: Room = { x: rx, y: ry, w: rw, h: rh, type: roomType };
    rooms.push(room);

    // Draw room walls
    for (let x = rx; x < rx + rw; x++) {
      tiles[ry]![x] = { ...TILES.wallH };
      tiles[ry + rh - 1]![x] = { ...TILES.wallH };
    }
    for (let y = ry; y < ry + rh; y++) {
      tiles[y]![rx] = { ...TILES.wallV };
      tiles[y]![rx + rw - 1] = { ...TILES.wallV };
    }
    tiles[ry]![rx] = { ...TILES.wallTL };
    tiles[ry]![rx + rw - 1] = { ...TILES.wallTR };
    tiles[ry + rh - 1]![rx] = { ...TILES.wallBL };
    tiles[ry + rh - 1]![rx + rw - 1] = { ...TILES.wallBR };

    // Fill room interior with floor
    for (let y = ry + 1; y < ry + rh - 1; y++) {
      for (let x = rx + 1; x < rx + rw - 1; x++) {
        tiles[y]![x] = { ...TILES.floor };
      }
    }

    // Place doors on each wall (1-2 per room)
    const doorCount = rng.int(1, 2);
    const sides = rng.shuffle(["top", "bottom", "left", "right"]);
    for (let d = 0; d < doorCount; d++) {
      const side = sides[d]!;
      let dx: number, dy: number;
      switch (side) {
        case "top":
          dx = rx + rng.int(2, rw - 3);
          dy = ry;
          break;
        case "bottom":
          dx = rx + rng.int(2, rw - 3);
          dy = ry + rh - 1;
          break;
        case "left":
          dx = rx;
          dy = ry + rng.int(2, rh - 3);
          break;
        case "right":
          dx = rx + rw - 1;
          dy = ry + rng.int(2, rh - 3);
          break;
        default:
          continue;
      }
      tiles[dy]![dx] = { ...TILES.doorClosed };
    }

    // Furnish the room with theme
    furnishRoom(tiles, room, rng, biome.theme);
  });

  // ── Carve central corridors connecting all entrances ──
  const corridorMid = Math.floor(CHUNK_SIZE / 2);
  const corridorWidth = 3;
  const halfW = Math.floor(corridorWidth / 2);

  // Horizontal corridor
  for (let x = 1; x < CHUNK_SIZE - 1; x++) {
    for (let dy = -halfW; dy <= halfW; dy++) {
      const cy = corridorMid + dy;
      if (cy > 0 && cy < CHUNK_SIZE - 1) {
        const existing = tiles[cy]![x]!;
        if (!existing.walkable && !existing.interactable) {
          if (existing.glyph === "│" || existing.glyph === "├" || existing.glyph === "┤") {
            tiles[cy]![x] = { ...TILES.doorOpen };
          } else if (existing.glyph === "┌" || existing.glyph === "┐" || existing.glyph === "└" || existing.glyph === "┘" ||
                     existing.glyph === "─" || existing.glyph === "┬" || existing.glyph === "┴") {
            tiles[cy]![x] = { ...TILES.doorOpen };
          } else {
            tiles[cy]![x] = { ...TILES.floor };
          }
        }
      }
    }
  }

  // Vertical corridor
  for (let y = 1; y < CHUNK_SIZE - 1; y++) {
    for (let dx = -halfW; dx <= halfW; dx++) {
      const cx = corridorMid + dx;
      if (cx > 0 && cx < CHUNK_SIZE - 1) {
        const existing = tiles[y]![cx]!;
        if (!existing.walkable && !existing.interactable) {
          if (existing.glyph === "─" || existing.glyph === "┬" || existing.glyph === "┴") {
            tiles[y]![cx] = { ...TILES.doorOpen };
          } else if (existing.glyph === "│" || existing.glyph === "├" || existing.glyph === "┤" ||
                     existing.glyph === "┌" || existing.glyph === "┐" || existing.glyph === "└" || existing.glyph === "┘") {
            tiles[y]![cx] = { ...TILES.doorOpen };
          } else {
            tiles[y]![cx] = { ...TILES.floor };
          }
        }
      }
    }
  }

  // Place elevator and stairs
  const elevX = corridorMid + 3;
  const elevY = corridorMid + 3;
  for (let y = elevY - 1; y <= elevY + 2; y++) {
    for (let x = elevX - 1; x <= elevX + 2; x++) {
      if (y > 0 && y < CHUNK_SIZE - 1 && x > 0 && x < CHUNK_SIZE - 1) {
        tiles[y]![x] = { ...TILES.floor };
      }
    }
  }
  tiles[elevY]![elevX] = { ...TILES.elevator };
  tiles[elevY]![elevX + 1] = { ...TILES.stairsUp };
  tiles[elevY + 1]![elevX] = { ...TILES.stairsDown };

  // Place ASCII art paintings on walls
  placeArtInBuilding(tiles, rooms, rng, getArtPool());

  return { tiles, rooms };
}
