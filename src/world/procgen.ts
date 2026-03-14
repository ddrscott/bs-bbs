import type { Tile, Room, RoomType } from "../types.js";
import { CHUNK_SIZE } from "../types.js";
import { TILES } from "./tiles.js";
import { Rng } from "./seed.js";
import { placeArtInBuilding, getArtPool } from "./art.js";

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

function splitBSP(rng: Rng, node: BSPNode, depth: number): void {
  if (depth <= 0 || node.w < 12 || node.h < 12) return;

  const splitH = node.w > node.h ? false : node.h > node.w ? true : rng.chance(0.5);

  if (splitH) {
    const split = rng.int(Math.floor(node.h * 0.35), Math.floor(node.h * 0.65));
    if (split < 6 || node.h - split < 6) return;
    node.left = { x: node.x, y: node.y, w: node.w, h: split };
    node.right = { x: node.x, y: node.y + split, w: node.w, h: node.h - split };
  } else {
    const split = rng.int(Math.floor(node.w * 0.35), Math.floor(node.w * 0.65));
    if (split < 6 || node.w - split < 6) return;
    node.left = { x: node.x, y: node.y, w: split, h: node.h };
    node.right = { x: node.x + split, y: node.y, w: node.w - split, h: node.h };
  }

  splitBSP(rng, node.left, depth - 1);
  splitBSP(rng, node.right, depth - 1);
}

function collectLeaves(node: BSPNode): BSPNode[] {
  if (!node.left && !node.right) return [node];
  const leaves: BSPNode[] = [];
  if (node.left) leaves.push(...collectLeaves(node.left));
  if (node.right) leaves.push(...collectLeaves(node.right));
  return leaves;
}

// ─── Room type assignment ─────────────────────────────────────────────────────

const ROOM_TYPES: RoomType[] = [
  "office", "office", "office",
  "conference",
  "break_room",
  "server_room",
  "bathroom",
  "lobby",
];

function assignRoomType(rng: Rng, index: number, total: number): RoomType {
  if (index === 0) return "lobby";
  if (index === total - 1 && total > 3) return "break_room";
  return rng.pick(ROOM_TYPES);
}

// ─── Furniture placement ──────────────────────────────────────────────────────

function furnishRoom(tiles: Tile[][], room: Room, rng: Rng): void {
  switch (room.type) {
    case "office":
      placeOffice(tiles, room, rng);
      break;
    case "conference":
      placeConference(tiles, room, rng);
      break;
    case "break_room":
      placeBreakRoom(tiles, room, rng);
      break;
    case "server_room":
      placeServerRoom(tiles, room, rng);
      break;
    case "bathroom":
      placeBathroom(tiles, room, rng);
      break;
    case "lobby":
      placeLobby(tiles, room, rng);
      break;
    default:
      break;
  }
}

function placeOffice(tiles: Tile[][], room: Room, rng: Rng): void {
  // Place desks in rows with chairs and computers
  for (let y = room.y + 2; y < room.y + room.h - 2; y += 3) {
    for (let x = room.x + 2; x < room.x + room.w - 2; x += 4) {
      tiles[y]![x] = { ...TILES.desk };
      if (x + 1 < room.x + room.w - 1) {
        tiles[y]![x + 1] = { ...TILES.computer };
      }
      if (y + 1 < room.y + room.h - 1) {
        tiles[y + 1]![x] = { ...TILES.chair };
      }
    }
  }
  // Filing cabinet in corner
  if (rng.chance(0.6)) {
    tiles[room.y + 1]![room.x + room.w - 2] = { ...TILES.filing };
  }
  // Plant
  if (rng.chance(0.4)) {
    tiles[room.y + 1]![room.x + 1] = { ...TILES.plant };
  }
}

function placeConference(tiles: Tile[][], room: Room, rng: Rng): void {
  // Long table in center
  const tableY = room.y + Math.floor(room.h / 2);
  for (let x = room.x + 2; x < room.x + room.w - 2; x++) {
    tiles[tableY]![x] = { ...TILES.table };
  }
  // Chairs on both sides
  for (let x = room.x + 2; x < room.x + room.w - 2; x += 2) {
    if (tableY - 1 >= room.y + 1) tiles[tableY - 1]![x] = { ...TILES.chair };
    if (tableY + 1 < room.y + room.h - 1) tiles[tableY + 1]![x] = { ...TILES.chair };
  }
  // Whiteboard on wall
  if (rng.chance(0.7)) {
    tiles[room.y + 1]![room.x + Math.floor(room.w / 2)] = { ...TILES.whiteboard };
  }
}

function placeBreakRoom(tiles: Tile[][], room: Room, rng: Rng): void {
  // Water cooler
  tiles[room.y + 1]![room.x + 1] = { ...TILES.waterCooler };
  // Vending machine
  tiles[room.y + 1]![room.x + room.w - 2] = { ...TILES.vendingMachine };
  // Coffee machine
  if (room.w > 6) {
    tiles[room.y + 1]![room.x + 3] = { ...TILES.coffeeMachine };
  }
  // Tables and chairs
  const midY = room.y + Math.floor(room.h / 2);
  const midX = room.x + Math.floor(room.w / 2);
  tiles[midY]![midX] = { ...TILES.table };
  if (midX - 1 >= room.x + 1) tiles[midY]![midX - 1] = { ...TILES.chair };
  if (midX + 1 < room.x + room.w - 1) tiles[midY]![midX + 1] = { ...TILES.chair };
  // Couch
  if (rng.chance(0.5) && room.h > 6) {
    tiles[room.y + room.h - 2]![room.x + 1] = { ...TILES.couch };
  }
}

function placeServerRoom(tiles: Tile[][], room: Room, rng: Rng): void {
  // Server racks in rows
  for (let y = room.y + 1; y < room.y + room.h - 1; y += 2) {
    for (let x = room.x + 2; x < room.x + room.w - 2; x += 3) {
      tiles[y]![x] = { ...TILES.serverRack };
    }
  }
  void rng;
}

function placeBathroom(tiles: Tile[][], room: Room, rng: Rng): void {
  // Simple: just leave it mostly empty with some tiles
  for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
    for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
      tiles[y]![x] = { ...TILES.tile_floor };
    }
  }
  void rng;
}

function placeLobby(tiles: Tile[][], room: Room, rng: Rng): void {
  // Reception desk
  const midX = room.x + Math.floor(room.w / 2);
  tiles[room.y + 2]![midX] = { ...TILES.reception };
  if (midX + 1 < room.x + room.w - 1) tiles[room.y + 2]![midX + 1] = { ...TILES.reception };
  // Couches
  if (room.h > 6) {
    tiles[room.y + room.h - 2]![room.x + 1] = { ...TILES.couch };
    tiles[room.y + room.h - 2]![room.x + 2] = { ...TILES.couch };
  }
  // Plant
  tiles[room.y + 1]![room.x + 1] = { ...TILES.plant };
  if (room.w > 6) {
    tiles[room.y + 1]![room.x + room.w - 2] = { ...TILES.plant };
  }
  // Carpet floor
  for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
    for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
      if (tiles[y]![x]!.glyph === "·") {
        tiles[y]![x] = { ...TILES.carpet };
      }
    }
  }
  void rng;
}

// ─── Generate building floor ──────────────────────────────────────────────────

export function generateBuildingFloor(seed: number): { tiles: Tile[][]; rooms: Room[] } {
  const rng = new Rng(seed);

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

  // BSP split interior
  const root: BSPNode = { x: 1, y: 1, w: CHUNK_SIZE - 2, h: CHUNK_SIZE - 2 };
  splitBSP(rng, root, 4);

  const leaves = collectLeaves(root);
  const rooms: Room[] = [];

  leaves.forEach((leaf, i) => {
    // Shrink leaf to room with 1-tile margin
    const rx = leaf.x + 1;
    const ry = leaf.y + 1;
    const rw = leaf.w - 2;
    const rh = leaf.h - 2;
    if (rw < 4 || rh < 4) return;

    const roomType = assignRoomType(rng, i, leaves.length);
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

    // Furnish the room
    furnishRoom(tiles, room, rng);
  });

  // ── Carve central corridors connecting all entrances ──
  // This guarantees players can always navigate from any entrance to any room.
  // A cross-shaped hallway runs through the building center.
  const corridorMid = Math.floor(CHUNK_SIZE / 2);
  const corridorWidth = 3; // 3-tile wide corridor for comfortable navigation
  const halfW = Math.floor(corridorWidth / 2);

  // Horizontal corridor (connects left/right entrances)
  for (let x = 1; x < CHUNK_SIZE - 1; x++) {
    for (let dy = -halfW; dy <= halfW; dy++) {
      const cy = corridorMid + dy;
      if (cy > 0 && cy < CHUNK_SIZE - 1) {
        const existing = tiles[cy]![x]!;
        // Replace walls with doors where corridor crosses room boundaries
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

  // Vertical corridor (connects top/bottom entrances)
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

  // Place elevator and stairs at consistent position along the corridor
  const elevX = corridorMid + 3;
  const elevY = corridorMid + 3;
  // Clear area around elevator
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
