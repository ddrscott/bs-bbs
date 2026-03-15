import type { Tile, Room, RoomType } from "../types.js";
import { PLOT_W, PLOT_H } from "../types.js";
import { TILES } from "./tiles.js";
import { Rng, hashCoords } from "./seed.js";

// ─── Building types ──────────────────────────────────────────────────────────

type BuildingTheme = "standard" | "startup" | "corporate" | "creative" | "sparse";

const ROOM_POOL: RoomType[] = [
  "office", "office", "office", "office",
  "conference", "break_room", "lobby",
  "server_room", "bathroom",
];

function deriveBuildingTheme(seed: number): BuildingTheme {
  const rng = new Rng(hashCoords(seed, 555, 666));
  const themes: BuildingTheme[] = ["standard", "startup", "corporate", "creative", "sparse"];
  return rng.pick(themes);
}

// ─── Small building generator ────────────────────────────────────────────────

export function generateSmallBuilding(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const theme = deriveBuildingTheme(seed);

  const tiles: Tile[][] = [];
  for (let y = 0; y < PLOT_H; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < PLOT_W; x++) {
      row.push({ ...TILES.floor });
    }
    tiles.push(row);
  }

  // Outer walls
  for (let x = 0; x < PLOT_W; x++) {
    tiles[0]![x] = { ...TILES.wallH };
    tiles[PLOT_H - 1]![x] = { ...TILES.wallH };
  }
  for (let y = 0; y < PLOT_H; y++) {
    tiles[y]![0] = { ...TILES.wallV };
    tiles[y]![PLOT_W - 1] = { ...TILES.wallV };
  }
  tiles[0]![0] = { ...TILES.wallTL };
  tiles[0]![PLOT_W - 1] = { ...TILES.wallTR };
  tiles[PLOT_H - 1]![0] = { ...TILES.wallBL };
  tiles[PLOT_H - 1]![PLOT_W - 1] = { ...TILES.wallBR };

  // Doors facing streets (top and left walls)
  const doorX = Math.floor(PLOT_W / 2);
  const doorY = Math.floor(PLOT_H / 2);
  tiles[0]![doorX] = { ...TILES.doorOpen };
  tiles[doorY]![0] = { ...TILES.doorOpen };

  // Optional extra doors on other walls
  if (rng.chance(0.3)) tiles[PLOT_H - 1]![doorX] = { ...TILES.doorOpen };
  if (rng.chance(0.3)) tiles[doorY]![PLOT_W - 1] = { ...TILES.doorOpen };

  // Apply themed floor
  applyThemedFloor(tiles, theme);

  // Interior dimensions
  const interior = { x: 1, y: 1, w: PLOT_W - 2, h: PLOT_H - 2 };

  // Split into 1 or 2 rooms
  if (rng.chance(0.4) && interior.w >= 8) {
    // Vertical split: two rooms side by side
    const splitX = interior.x + Math.floor(interior.w / 2);
    for (let y = interior.y; y < interior.y + interior.h; y++) {
      tiles[y]![splitX] = { ...TILES.wallV };
    }
    // Door in divider
    const divDoorY = interior.y + rng.int(1, interior.h - 2);
    tiles[divDoorY]![splitX] = { ...TILES.doorClosed };

    // Left room
    const leftType = rng.pick(ROOM_POOL);
    const leftRoom: Room = {
      x: interior.x, y: interior.y,
      w: splitX - interior.x, h: interior.h,
      type: leftType,
    };
    furnishRoom(tiles, leftRoom, rng, theme);

    // Right room
    const rightType = rng.pick(ROOM_POOL);
    const rightRoom: Room = {
      x: splitX + 1, y: interior.y,
      w: interior.x + interior.w - splitX - 1, h: interior.h,
      type: rightType,
    };
    furnishRoom(tiles, rightRoom, rng, theme);
  } else {
    // Single room
    const roomType = rng.pick(ROOM_POOL);
    const room: Room = { ...interior, type: roomType };
    furnishRoom(tiles, room, rng, theme);
  }

  // Stairs in bottom-right corner (for multi-floor access)
  if (tiles[PLOT_H - 2]![PLOT_W - 2]!.walkable && !tiles[PLOT_H - 2]![PLOT_W - 2]!.interactable) {
    tiles[PLOT_H - 2]![PLOT_W - 2] = { ...TILES.stairsUp };
  }

  return tiles;
}

// ─── Themed floor ────────────────────────────────────────────────────────────

function applyThemedFloor(tiles: Tile[][], theme: BuildingTheme): void {
  let floorTile: Tile | null = null;
  if (theme === "corporate") floorTile = TILES.woodFloor;
  else if (theme === "sparse") floorTile = TILES.concreteFloor;
  else return;

  for (let y = 1; y < PLOT_H - 1; y++) {
    for (let x = 1; x < PLOT_W - 1; x++) {
      if (tiles[y]![x]!.glyph === TILES.floor.glyph) {
        tiles[y]![x] = { ...floorTile };
      }
    }
  }
}

// ─── Room furnishing ─────────────────────────────────────────────────────────

function furnishRoom(tiles: Tile[][], room: Room, rng: Rng, theme: BuildingTheme): void {
  switch (room.type) {
    case "office":
      furnishOffice(tiles, room, rng, theme);
      break;
    case "conference":
      furnishConference(tiles, room, rng);
      break;
    case "break_room":
      furnishBreakRoom(tiles, room, rng, theme);
      break;
    case "lobby":
      furnishLobby(tiles, room, rng);
      break;
    case "server_room":
      furnishServerRoom(tiles, room);
      break;
    case "bathroom":
      furnishBathroom(tiles, room);
      break;
    default:
      break;
  }
}

function furnishOffice(tiles: Tile[][], room: Room, rng: Rng, theme: BuildingTheme): void {
  // Desk + computer + chair — compact layout
  const dx = room.x + 1;
  const dy = room.y;

  if (theme === "startup") {
    tiles[dy]![dx] = { ...TILES.standingDesk };
    if (dx + 1 < room.x + room.w) tiles[dy]![dx + 1] = { ...TILES.computer };
    if (dy + 1 < room.y + room.h) tiles[dy + 1]![dx] = { ...TILES.beanbag };
    if (rng.chance(0.6)) tiles[dy]![room.x + room.w - 1] = { ...TILES.whiteboard };
    if (rng.chance(0.5)) tiles[room.y + room.h - 1]![room.x] = { ...TILES.plant };
  } else if (theme === "corporate") {
    tiles[dy]![dx] = { ...TILES.mahoganyDesk };
    if (dx + 1 < room.x + room.w) tiles[dy]![dx + 1] = { ...TILES.computer };
    if (dy + 1 < room.y + room.h) tiles[dy + 1]![dx] = { ...TILES.leatherChair };
    if (rng.chance(0.5)) tiles[dy]![room.x + room.w - 1] = { ...TILES.bookshelf };
    if (rng.chance(0.4)) tiles[room.y + room.h - 1]![room.x + room.w - 1] = { ...TILES.globe };
  } else if (theme === "creative") {
    tiles[dy]![dx] = { ...TILES.draftingTable };
    if (dy + 1 < room.y + room.h) tiles[dy + 1]![dx] = { ...TILES.stool };
    if (dx + 2 < room.x + room.w) tiles[dy]![dx + 2] = { ...TILES.easel };
    if (rng.chance(0.5)) tiles[room.y + room.h - 1]![room.x] = { ...TILES.plant };
  } else if (theme === "sparse") {
    tiles[dy]![dx] = { ...TILES.brokenDesk };
    if (dy + 1 < room.y + room.h) tiles[dy + 1]![dx] = { ...TILES.dustyChair };
    if (rng.chance(0.4)) tiles[dy]![room.x + room.w - 1] = { ...TILES.cobweb };
    if (rng.chance(0.3)) tiles[room.y + room.h - 1]![room.x] = { ...TILES.crate };
  } else {
    // Standard
    tiles[dy]![dx] = { ...TILES.desk };
    if (dx + 1 < room.x + room.w) tiles[dy]![dx + 1] = { ...TILES.computer };
    if (dy + 1 < room.y + room.h) tiles[dy + 1]![dx] = { ...TILES.chair };
    if (rng.chance(0.5) && room.w > 3) tiles[dy]![room.x + room.w - 1] = { ...TILES.filing };
    if (rng.chance(0.4)) tiles[room.y + room.h - 1]![room.x] = { ...TILES.plant };
  }

  // Second workstation for wider rooms
  if (room.w >= 6) {
    const dx2 = room.x + room.w - 2;
    if (dx2 > dx + 2) {
      tiles[dy]![dx2] = { ...TILES.desk };
      if (dy + 1 < room.y + room.h) tiles[dy + 1]![dx2] = { ...TILES.chair };
    }
  }
}

function furnishConference(tiles: Tile[][], room: Room, rng: Rng): void {
  const midX = room.x + Math.floor(room.w / 2);
  const midY = room.y + Math.floor(room.h / 2);

  // Table in center
  tiles[midY]![midX] = { ...TILES.table };
  if (midX - 1 >= room.x) tiles[midY]![midX - 1] = { ...TILES.table };

  // Chairs around table
  if (midY - 1 >= room.y) tiles[midY - 1]![midX] = { ...TILES.chair };
  if (midY + 1 < room.y + room.h) tiles[midY + 1]![midX] = { ...TILES.chair };
  if (midX + 1 < room.x + room.w) tiles[midY]![midX + 1] = { ...TILES.chair };
  if (midX - 2 >= room.x) tiles[midY]![midX - 2] = { ...TILES.chair };

  // Whiteboard on wall
  if (rng.chance(0.7)) tiles[room.y]![midX] = { ...TILES.whiteboard };
}

function furnishBreakRoom(tiles: Tile[][], room: Room, rng: Rng, theme: BuildingTheme): void {
  // Kitchen appliances along top wall
  tiles[room.y]![room.x] = { ...TILES.coffeeMachine };
  if (room.w > 2) tiles[room.y]![room.x + 1] = { ...TILES.waterCooler };
  if (room.w > 4) tiles[room.y]![room.x + 2] = { ...TILES.vendingMachine };

  // Seating
  if (room.h > 3) {
    const seatY = room.y + room.h - 1;
    if (theme === "startup") {
      tiles[seatY]![room.x] = { ...TILES.beanbag };
      if (room.w > 2) tiles[seatY]![room.x + 1] = { ...TILES.beanbag };
    } else {
      tiles[seatY]![room.x] = { ...TILES.couch };
    }
  }

  if (rng.chance(0.4)) tiles[room.y]![room.x + room.w - 1] = { ...TILES.plant };
}

function furnishLobby(tiles: Tile[][], room: Room, rng: Rng): void {
  // Carpet
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      if (tiles[y]![x]!.walkable && !tiles[y]![x]!.interactable) {
        tiles[y]![x] = { ...TILES.carpet };
      }
    }
  }

  // Reception desk
  const midX = room.x + Math.floor(room.w / 2);
  tiles[room.y + 1]![midX] = { ...TILES.reception };
  if (midX + 1 < room.x + room.w) tiles[room.y + 1]![midX + 1] = { ...TILES.reception };

  // Plants
  if (rng.chance(0.6)) tiles[room.y]![room.x] = { ...TILES.plant };
  if (rng.chance(0.6)) tiles[room.y]![room.x + room.w - 1] = { ...TILES.plant };

  // Couch at bottom
  if (room.h > 4) {
    tiles[room.y + room.h - 1]![room.x] = { ...TILES.couch };
  }
}

function furnishServerRoom(tiles: Tile[][], room: Room): void {
  for (let x = room.x; x < room.x + room.w; x += 2) {
    tiles[room.y]![x] = { ...TILES.serverRack };
    if (room.h > 3) tiles[room.y + 2]![x] = { ...TILES.serverRack };
  }
}

function furnishBathroom(tiles: Tile[][], room: Room): void {
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      if (tiles[y]![x]!.walkable) {
        tiles[y]![x] = { ...TILES.tile_floor };
      }
    }
  }
}
