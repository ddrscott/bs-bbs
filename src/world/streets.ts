import type { Tile } from "../types.js";
import { CHUNK_SIZE } from "../types.js";
import { TILES } from "./tiles.js";
import { Rng } from "./seed.js";
import { placeArtOutdoors, getArtPool } from "./art.js";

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

  const roadWidth = 8;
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
  // Lamp posts along road edges
  for (let i = 4; i < CHUNK_SIZE - 4; i += 12) {
    if (direction === "v" || direction === "x") {
      if (roadStart - 2 >= 0) tiles[i]![roadStart - 2] = { ...TILES.lampPost };
      if (roadEnd + 1 < CHUNK_SIZE) tiles[i]![roadEnd + 1] = { ...TILES.lampPost };
    }
    if (direction === "h" || direction === "x") {
      if (roadStart - 2 >= 0) tiles[roadStart - 2]![i] = { ...TILES.lampPost };
      if (roadEnd + 1 < CHUNK_SIZE) tiles[roadEnd + 1]![i] = { ...TILES.lampPost };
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

  // Trees along edges
  for (let i = 2; i < CHUNK_SIZE - 2; i += rng.int(6, 10)) {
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

  // Trees scattered
  for (let i = 0; i < 40; i++) {
    const x = rng.int(1, CHUNK_SIZE - 2);
    const y = rng.int(1, CHUNK_SIZE - 2);
    if (tiles[y]![x]!.glyph === TILES.grass.glyph) {
      tiles[y]![x] = { ...TILES.tree };
    }
  }

  // Fountain in center
  tiles[mid]![mid] = { ...TILES.fountain };
  tiles[mid - 1]![mid] = { ...TILES.fountain };
  tiles[mid + 1]![mid] = { ...TILES.fountain };
  tiles[mid]![mid - 1] = { ...TILES.fountain };
  tiles[mid]![mid + 1] = { ...TILES.fountain };

  // Benches near fountain
  tiles[mid - 2]![mid - 2] = { ...TILES.parkBench };
  tiles[mid - 2]![mid + 2] = { ...TILES.parkBench };
  tiles[mid + 2]![mid - 2] = { ...TILES.parkBench };
  tiles[mid + 2]![mid + 2] = { ...TILES.parkBench };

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
  const pStart = 16;
  const pEnd = CHUNK_SIZE - 16;
  for (let y = pStart; y < pEnd; y++) {
    for (let x = pStart; x < pEnd; x++) {
      tiles[y]![x] = { ...TILES.carpet };
    }
  }

  // Welcome terminal in center
  const mid = Math.floor(CHUNK_SIZE / 2);
  tiles[mid]![mid] = {
    glyph: "█",
    fg: "\x1b[1m\x1b[96m",
    bg: "\x1b[48;5;235m",
    walkable: false,
    interactable: true,
    interactType: "terminal",
  };

  // Notice board
  tiles[mid - 3]![mid] = {
    glyph: "▒",
    fg: "\x1b[1m\x1b[93m",
    bg: "\x1b[48;5;235m",
    walkable: false,
    interactable: true,
    interactType: "notice_board",
  };

  // Decorative plants around plaza
  for (let i = pStart; i < pEnd; i += 4) {
    tiles[pStart]![i] = { ...TILES.plant };
    tiles[pEnd - 1]![i] = { ...TILES.plant };
    tiles[i]![pStart] = { ...TILES.plant };
    tiles[i]![pEnd - 1] = { ...TILES.plant };
  }

  // Benches
  tiles[mid + 3]![mid - 3] = { ...TILES.bench };
  tiles[mid + 3]![mid + 3] = { ...TILES.bench };

  // Trees in corners
  for (let x = 2; x < 14; x += 4) {
    for (let y = 2; y < 14; y += 4) {
      if (rng.chance(0.5)) tiles[y]![x] = { ...TILES.tree };
    }
  }

  // Outdoor ASCII art in plaza
  placeArtOutdoors(tiles, rng, getArtPool());

  return { tiles };
}
