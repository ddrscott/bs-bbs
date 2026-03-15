import type { Tile } from "../types.js";
import { CHUNK_SIZE } from "../types.js";
import { TILES } from "./tiles.js";
import { Rng } from "./seed.js";
import { placeArtOutdoors, getArtPool } from "./art.js";
import { placeStamp, STAMPS } from "./stamps.js";

/** Generate a street chunk. Direction: "v" = vertical road, "h" = horizontal, "x" = crossroads */
export function generateStreet(
  seed: number,
  direction: "v" | "h" | "x",
): { tiles: Tile[][] } {
  const rng = new Rng(seed);
  const tiles: Tile[][] = [];

  // Initialize with sidewalk
  for (let y = 0; y < CHUNK_SIZE; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < CHUNK_SIZE; x++) {
      row.push({ ...TILES.sidewalk });
    }
    tiles.push(row);
  }

  const roadWidth = 4;
  const mid = Math.floor(CHUNK_SIZE / 2);
  const roadStart = mid - Math.floor(roadWidth / 2);
  const roadEnd = roadStart + roadWidth;

  if (direction === "v" || direction === "x") {
    // Vertical road
    for (let y = 0; y < CHUNK_SIZE; y++) {
      for (let x = roadStart; x < roadEnd; x++) {
        tiles[y]![x] = { ...TILES.road };
      }
      // Road markings (dashed center line)
      if (y % 4 < 2) {
        tiles[y]![mid] = {
          glyph: "│",
          fg: "\x1b[2m\x1b[33m",
          bg: TILES.road.bg,
          walkable: true,
          interactable: false,
        };
      }
    }
  }

  if (direction === "h" || direction === "x") {
    // Horizontal road
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let y = roadStart; y < roadEnd; y++) {
        tiles[y]![x] = { ...TILES.road };
      }
      if (x % 4 < 2) {
        tiles[mid]![x] = {
          glyph: "─",
          fg: "\x1b[2m\x1b[33m",
          bg: TILES.road.bg,
          walkable: true,
          interactable: false,
        };
      }
    }
  }

  if (direction === "x") {
    // Crossroads: clear center, add crosswalks
    for (let y = roadStart; y < roadEnd; y++) {
      for (let x = roadStart; x < roadEnd; x++) {
        tiles[y]![x] = { ...TILES.road };
      }
    }
    // Crosswalks
    for (let x = roadStart; x < roadEnd; x++) {
      tiles[roadStart - 1]![x] = { ...TILES.crosswalk };
      tiles[roadEnd]![x] = { ...TILES.crosswalk };
    }
    for (let y = roadStart; y < roadEnd; y++) {
      tiles[y]![roadStart - 1] = { ...TILES.crosswalk };
      tiles[y]![roadEnd] = { ...TILES.crosswalk };
    }
  }

  // Decorations on sidewalks
  placeStreetDecorations(tiles, rng, direction, roadStart, roadEnd);

  return { tiles };
}

function placeStreetDecorations(
  tiles: Tile[][],
  rng: Rng,
  direction: string,
  roadStart: number,
  roadEnd: number,
): void {
  // Lamp + bench combos along road edges
  for (let i = 3; i < CHUNK_SIZE - 3; i += 6) {
    if (direction === "v" || direction === "x") {
      if (roadStart - 3 >= 0) placeStamp(tiles, roadStart - 3, i, STAMPS.lampBench);
      if (roadEnd + 1 < CHUNK_SIZE) {
        tiles[i]![roadEnd + 1] = { ...TILES.lampPost };
      }
    }
    if (direction === "h" || direction === "x") {
      if (roadStart - 2 >= 0) tiles[roadStart - 2]![i] = { ...TILES.lampPost };
      if (roadEnd + 1 < CHUNK_SIZE) tiles[roadEnd + 1]![i] = { ...TILES.lampPost };
    }
  }

  // Bus stop on one side (30% chance)
  if (rng.chance(0.3)) {
    const bx = rng.chance(0.5) ? roadStart - 4 : roadEnd + 1;
    const by = rng.int(4, CHUNK_SIZE - 6);
    if (bx >= 0 && bx + 3 < CHUNK_SIZE) {
      placeStamp(tiles, bx, by, STAMPS.busStop);
    }
  }

  // Random benches, mailboxes, trash cans on sidewalks
  for (let i = 0; i < 8; i++) {
    const x = rng.int(1, CHUNK_SIZE - 2);
    const y = rng.int(1, CHUNK_SIZE - 2);
    // Only place on sidewalk tiles
    if (tiles[y]![x]!.glyph === TILES.sidewalk.glyph) {
      const deco = rng.pick([TILES.bench, TILES.trashCan, TILES.mailbox]);
      tiles[y]![x] = { ...deco };
    }
  }

  // Trees along edges — mix of single tiles and small stamps
  for (let i = 2; i < CHUNK_SIZE - 2; i += rng.int(4, 7)) {
    if (rng.chance(0.4)) {
      const x = rng.chance(0.5) ? rng.int(1, roadStart - 3) : rng.int(roadEnd + 2, CHUNK_SIZE - 2);
      const y = i;
      if (x >= 0 && x < CHUNK_SIZE && tiles[y]![x]!.glyph === TILES.sidewalk.glyph) {
        tiles[y]![x] = { ...TILES.tree };
      }
    }
  }
}

/** Generate a park chunk */
export function generatePark(seed: number): { tiles: Tile[][] } {
  const rng = new Rng(seed);
  const tiles: Tile[][] = [];

  for (let y = 0; y < CHUNK_SIZE; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < CHUNK_SIZE; x++) {
      row.push({ ...TILES.grass });
    }
    tiles.push(row);
  }

  // Paths through the park
  const mid = Math.floor(CHUNK_SIZE / 2);
  for (let x = 0; x < CHUNK_SIZE; x++) {
    tiles[mid]![x] = { ...TILES.sidewalk };
  }
  for (let y = 0; y < CHUNK_SIZE; y++) {
    tiles[y]![mid] = { ...TILES.sidewalk };
  }

  // Trees — mix of sizes (scaled for compact chunks)
  for (let i = 0; i < 6; i++) {
    const x = rng.int(2, CHUNK_SIZE - 6);
    const y = rng.int(2, CHUNK_SIZE - 6);
    const size = rng.pick(["small", "medium", "medium"] as const);
    if (size === "medium" && rng.chance(0.5)) {
      placeStamp(tiles, x, y, STAMPS.mediumTree);
    } else {
      if (tiles[y]![x]!.glyph === TILES.grass.glyph) {
        tiles[y]![x] = { ...TILES.tree };
      }
    }
  }

  // Extra scattered single trees to fill gaps
  for (let i = 0; i < 8; i++) {
    const x = rng.int(1, CHUNK_SIZE - 2);
    const y = rng.int(1, CHUNK_SIZE - 2);
    if (tiles[y]![x]!.glyph === TILES.grass.glyph) {
      tiles[y]![x] = { ...TILES.tree };
    }
  }

  // Fountain stamp in center (replaces 5 individual tiles)
  placeStamp(tiles, mid - 2, mid - 2, STAMPS.fountainStamp, true);

  // Park bench sets near fountain
  placeStamp(tiles, mid - 5, mid - 4, STAMPS.parkBenchSet);
  placeStamp(tiles, mid - 5, mid + 3, STAMPS.parkBenchSet);

  // Flower beds in corners
  if (rng.chance(0.6)) placeStamp(tiles, rng.int(2, 8), rng.int(2, 8), STAMPS.flowerBed);
  if (rng.chance(0.6)) placeStamp(tiles, rng.int(CHUNK_SIZE - 10, CHUNK_SIZE - 6), rng.int(2, 8), STAMPS.flowerBed);

  // Outdoor ASCII art
  placeArtOutdoors(tiles, rng, getArtPool());

  return { tiles };
}

/** Generate the spawn plaza (chunk 0,0) */
export function generatePlaza(seed: number): { tiles: Tile[][] } {
  const rng = new Rng(seed);
  const tiles: Tile[][] = [];

  // Sidewalk base
  for (let y = 0; y < CHUNK_SIZE; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < CHUNK_SIZE; x++) {
      row.push({ ...TILES.sidewalk });
    }
    tiles.push(row);
  }

  // Central plaza area with carpet
  const pStart = 8;
  const pEnd = CHUNK_SIZE - 8;
  for (let y = pStart; y < pEnd; y++) {
    for (let x = pStart; x < pEnd; x++) {
      tiles[y]![x] = { ...TILES.carpet };
    }
  }

  // Welcome kiosk stamp in center
  const mid = Math.floor(CHUNK_SIZE / 2);
  placeStamp(tiles, mid - 2, mid - 2, STAMPS.welcomeKiosk, true);

  // Notice board stamp
  placeStamp(tiles, mid - 2, mid - 5, STAMPS.noticeBoard, true);

  // Planter boxes around plaza edges
  for (let i = pStart + 1; i < pEnd - 5; i += 6) {
    placeStamp(tiles, i, pStart, STAMPS.planterBox, true);
    placeStamp(tiles, i, pEnd - 3, STAMPS.planterBox, true);
  }

  // Benches
  tiles[mid + 3]![mid - 2] = { ...TILES.bench };
  tiles[mid + 3]![mid + 2] = { ...TILES.bench };

  // Trees in corners
  for (let x = 1; x < 7; x += 3) {
    for (let y = 1; y < 7; y += 3) {
      if (rng.chance(0.5)) {
        tiles[y]![x] = { ...TILES.tree };
      }
    }
  }

  // Outdoor ASCII art in plaza
  placeArtOutdoors(tiles, rng, getArtPool());

  return { tiles };
}
