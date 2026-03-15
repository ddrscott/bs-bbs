import type { Chunk, ChunkBiome, Tile } from "../types.js";
import { CHUNK_SIZE, GRID_W, GRID_H, STREET_W } from "../types.js";
import { hashCoords, Rng } from "./seed.js";
import { generatePlotForBiome } from "./procgen.js";
import { TILES } from "./tiles.js";

// ─── City grid coordinate helpers ────────────────────────────────────────────

function cityMod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/** Get the building cell ID for a world position, or null if on a street */
export function getBuildingCell(wx: number, wy: number): { cellX: number; cellY: number } | null {
  const lx = cityMod(wx, GRID_W);
  const ly = cityMod(wy, GRID_H);
  if (lx < STREET_W || ly < STREET_W) return null;
  return {
    cellX: Math.floor(wx / GRID_W),
    cellY: Math.floor(wy / GRID_H),
  };
}

/** Get position within a building plot (0..PLOT_W-1, 0..PLOT_H-1) */
function getBuildingLocalCoord(wx: number, wy: number): { lx: number; ly: number } {
  return {
    lx: cityMod(wx, GRID_W) - STREET_W,
    ly: cityMod(wy, GRID_H) - STREET_W,
  };
}

// ─── Biome at world coordinates ──────────────────────────────────────────────

/** Deterministic biome for a cell, using zone-based assignment */
function getCellBiome(cellX: number, cellY: number): ChunkBiome {
  if (cellX === 0 && cellY === 0) return "plaza";

  const seed = hashCoords(42, cellX, cellY);
  const rng = new Rng(seed);

  // Nature biomes scattered everywhere (~10% total)
  if (rng.chance(0.05)) return "park";
  if (rng.chance(0.053)) return "garden"; // ~5% of remaining

  // Zone based on Manhattan distance from origin
  const dist = Math.abs(cellX) + Math.abs(cellY);
  const roll = rng.next();

  if (dist <= 3) {
    // Downtown: mostly corporate offices
    return "building";
  } else if (dist <= 8) {
    // Commercial district
    if (roll < 0.35) return "building";
    if (roll < 0.55) return "market";
    if (roll < 0.78) return "cafe";
    return "arcade";
  } else if (dist <= 15) {
    // Residential
    if (roll < 0.6) return "suburb";
    return "apartment";
  } else {
    // Fringe
    if (roll < 0.4) return "slums";
    if (roll < 0.7) return "warehouse";
    return "construction";
  }
}

export function getCityBiome(wx: number, wy: number): ChunkBiome {
  const cell = getBuildingCell(wx, wy);
  if (cell === null) return "street";
  return getCellBiome(cell.cellX, cell.cellY);
}

/** Compat: chunk-level biome (samples center tile) */
export function getBiome(cx: number, cy: number): ChunkBiome {
  const wx = cx * CHUNK_SIZE + Math.floor(CHUNK_SIZE / 2);
  const wy = cy * CHUNK_SIZE + Math.floor(CHUNK_SIZE / 2);
  return getCityBiome(wx, wy);
}

// ─── Location names ─────────────────────────────────────────────────────────

const CORP_PREFIXES = [
  "Initech", "Globex", "Dunder", "Hooli", "Pied Piper",
  "Sterling", "Acme", "Cybus", "Tyrell", "Umbrella",
  "Weyland", "Soylent", "Oscorp", "Wayne", "Stark",
  "Vandelay", "Prestige", "Axiom", "Nexus", "Dynamo",
  "Aperture", "Black Mesa", "Massive", "Virtucon", "Rekall",
];

const CORP_SUFFIXES = [
  "Corp", "Inc", "Systems", "Labs", "Solutions",
  "Global", "Tech", "Digital", "Industries", "Group",
  "Dynamics", "Ventures", "Holdings", "Partners", "Co",
];

const CAFE_NAMES = [
  "The Daily Grind", "Bean There", "Brew & Browse",
  "Cup & Saucer", "Morning Fix", "The Roast",
  "Drip Drop", "Grounded", "The Press", "Half & Half",
];

const MARKET_NAMES = [
  "Night Market", "Fresh & Local", "The Bazaar",
  "Corner Market", "Open Air Goods", "The Exchange",
  "Flea Market", "Vendor Row", "Trade Post", "The Stalls",
];

const ARCADE_NAMES = [
  "Pixel Palace", "Neon Nights", "Quarter Up",
  "Game Over", "The Arcade", "High Score",
  "Press Start", "Insert Coin", "8-Bit Bar", "The Cabinet",
];

const GARDEN_NAMES = [
  "Community Garden", "Green Space", "The Greenhouse",
  "Urban Roots", "Bloom & Grow", "The Patch",
];

const APT_NAMES = [
  "Oakwood", "Riverside", "Sunset", "Parkview", "Elm",
  "Maple", "Cedar", "Birch", "Linden", "Willow",
];

const SLUMS_NAMES = [
  "The Hollow", "Rust Row", "Scrap Alley",
  "Gutter Lane", "The Stacks", "Tin Town",
];

const STREET_NAMES = [
  "Oak", "Elm", "Maple", "Pine", "Cedar",
  "Birch", "Ash", "Willow", "Main", "Park",
];

const STREET_SUFFIXES = [
  "St", "Ave", "Ln", "Dr", "Ct", "Way", "Rd",
];

export function getBuildingNameAt(wx: number, wy: number): string {
  const cell = getBuildingCell(wx, wy);
  if (!cell) return "Street";
  const biome = getCellBiome(cell.cellX, cell.cellY);
  const seed = hashCoords(99, cell.cellX, cell.cellY);
  const rng = new Rng(seed);

  switch (biome) {
    case "plaza": return "Town Square";
    case "park": return "Park";
    case "garden": return rng.pick(GARDEN_NAMES);
    case "market": return rng.pick(MARKET_NAMES);
    case "cafe": return rng.pick(CAFE_NAMES);
    case "arcade": return rng.pick(ARCADE_NAMES);
    case "suburb": return `${rng.int(1, 99)} ${rng.pick(STREET_NAMES)} ${rng.pick(STREET_SUFFIXES)}`;
    case "apartment": return `${rng.pick(APT_NAMES)} Apartments`;
    case "slums": return rng.pick(SLUMS_NAMES);
    case "warehouse": return `Warehouse ${rng.int(1, 99)}`;
    case "construction": return "Construction Site";
    case "building":
    default: return `${rng.pick(CORP_PREFIXES)} ${rng.pick(CORP_SUFFIXES)}`;
  }
}

/** Compat wrapper */
export function getBuildingName(cx: number, cy: number): string {
  const wx = cx * CHUNK_SIZE + Math.floor(CHUNK_SIZE / 2);
  const wy = cy * CHUNK_SIZE + Math.floor(CHUNK_SIZE / 2);
  return getBuildingNameAt(wx, wy);
}

export function getBuildingFloorsAt(wx: number, wy: number): number {
  const biome = getCityBiome(wx, wy);
  if (biome === "building") {
    const cell = getBuildingCell(wx, wy);
    if (!cell) return 1;
    const seed = hashCoords(77, cell.cellX, cell.cellY);
    const rng = new Rng(seed);
    return rng.int(2, 5);
  }
  if (biome === "apartment") {
    const cell = getBuildingCell(wx, wy);
    if (!cell) return 1;
    const seed = hashCoords(77, cell.cellX, cell.cellY);
    const rng = new Rng(seed);
    return rng.int(3, 8);
  }
  return 1;
}

export function getBuildingFloors(cx: number, cy: number): number {
  const wx = cx * CHUNK_SIZE + Math.floor(CHUNK_SIZE / 2);
  const wy = cy * CHUNK_SIZE + Math.floor(CHUNK_SIZE / 2);
  return getBuildingFloorsAt(wx, wy);
}

// ─── Street tile generation ──────────────────────────────────────────────────

function getStreetTile(wx: number, wy: number): Tile {
  const lx = cityMod(wx, GRID_W);
  const ly = cityMod(wy, GRID_H);
  const isVStreet = lx < STREET_W;
  const isHStreet = ly < STREET_W;
  const isVRoad = lx === 1;
  const isHRoad = ly === 1;

  // Road center line
  if ((isVStreet && isVRoad && !isHStreet) || (isHStreet && isHRoad && !isVStreet)) {
    // Dashed markings
    if (isVRoad && cityMod(wy, 4) < 2) {
      return { glyph: "|", fg: "\x1b[2m\x1b[33m", bg: TILES.road.bg, walkable: true, interactable: false };
    }
    if (isHRoad && cityMod(wx, 4) < 2) {
      return { glyph: "-", fg: "\x1b[2m\x1b[33m", bg: TILES.road.bg, walkable: true, interactable: false };
    }
    return { ...TILES.road };
  }

  // Intersection: both street layers overlap
  if (isVStreet && isHStreet) {
    if (isVRoad || isHRoad) return { ...TILES.road };
    return { ...TILES.sidewalk };
  }

  // Sidewalk with decorations
  const decoSeed = hashCoords(123, wx, wy);
  const chance = (decoSeed >>> 0) / 0xFFFFFFFF;

  // Lamp posts periodically along streets
  if (isVStreet && lx === 0 && cityMod(wy, 8) === 0 && !isHStreet) {
    return { ...TILES.lampPost };
  }
  if (isVStreet && lx === 2 && cityMod(wy, 10) === 3 && !isHStreet) {
    return { ...TILES.bench };
  }
  if (isHStreet && ly === 0 && cityMod(wx, 8) === 0 && !isVStreet) {
    return { ...TILES.lampPost };
  }
  if (isHStreet && ly === 2 && cityMod(wx, 10) === 3 && !isVStreet) {
    return { ...TILES.bench };
  }

  // Sparse random decorations
  if (chance < 0.02) return { ...TILES.trashCan };
  if (chance < 0.03) return { ...TILES.mailbox };

  return { ...TILES.sidewalk };
}

// ─── Chunk generation ────────────────────────────────────────────────────────

export function generateChunk(worldSeed: number, cx: number, cy: number, z: number): Chunk {
  const tiles: Tile[][] = [];
  const buildingCache = new Map<string, Tile[][]>();

  for (let ly = 0; ly < CHUNK_SIZE; ly++) {
    const row: Tile[] = [];
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = cx * CHUNK_SIZE + lx;
      const wy = cy * CHUNK_SIZE + ly;

      const cell = getBuildingCell(wx, wy);

      if (cell === null) {
        row.push(getStreetTile(wx, wy));
      } else {
        const key = `${cell.cellX},${cell.cellY}`;
        if (!buildingCache.has(key)) {
          const plotSeed = hashCoords(worldSeed, cell.cellX, cell.cellY, z);
          const biome = getCellBiome(cell.cellX, cell.cellY);
          buildingCache.set(key, generatePlotForBiome(biome, plotSeed));
        }
        const bldg = buildingCache.get(key)!;
        const { lx: blx, ly: bly } = getBuildingLocalCoord(wx, wy);
        row.push({ ...bldg[bly]![blx]! });
      }
    }
    tiles.push(row);
  }

  const centerWx = cx * CHUNK_SIZE + Math.floor(CHUNK_SIZE / 2);
  const centerWy = cy * CHUNK_SIZE + Math.floor(CHUNK_SIZE / 2);
  const biome = getCityBiome(centerWx, centerWy);

  return { cx, cy, z, biome, tiles, rooms: [] };
}

// ─── Chunk cache ──────────────────────────────────────────────────────────────

export function chunkKey(cx: number, cy: number, z: number): string {
  return `${cx},${cy},${z}`;
}

export function getRequiredChunks(
  camX: number,
  camY: number,
  viewW: number,
  viewH: number,
): Array<{ cx: number; cy: number }> {
  const minCx = Math.floor(camX / CHUNK_SIZE);
  const maxCx = Math.floor((camX + viewW - 1) / CHUNK_SIZE);
  const minCy = Math.floor(camY / CHUNK_SIZE);
  const maxCy = Math.floor((camY + viewH - 1) / CHUNK_SIZE);

  const chunks: Array<{ cx: number; cy: number }> = [];
  for (let cy = minCy; cy <= maxCy; cy++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      chunks.push({ cx, cy });
    }
  }
  return chunks;
}

/** Load/unload chunks as needed. Returns updated chunk map. */
export function updateChunks(
  currentChunks: Map<string, Chunk>,
  worldSeed: number,
  camX: number,
  camY: number,
  z: number,
  viewW: number,
  viewH: number,
): Map<string, Chunk> {
  const required = getRequiredChunks(camX, camY, viewW, viewH);
  const requiredKeys = new Set(required.map(c => chunkKey(c.cx, c.cy, z)));

  for (const key of currentChunks.keys()) {
    if (!requiredKeys.has(key)) {
      currentChunks.delete(key);
    }
  }

  for (const { cx, cy } of required) {
    const key = chunkKey(cx, cy, z);
    if (!currentChunks.has(key)) {
      currentChunks.set(key, generateChunk(worldSeed, cx, cy, z));
    }
  }

  return currentChunks;
}
