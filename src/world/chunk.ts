import type { Chunk, ChunkBiome, Tile } from "../types.js";
import { CHUNK_SIZE, GRID_W, GRID_H, STREET_W, PLOT_W, PLOT_H } from "../types.js";
import { hashCoords, Rng } from "./seed.js";
import { generateSmallBuilding } from "./procgen.js";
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

function isPark(cellX: number, cellY: number): boolean {
  if (cellX === 0 && cellY === 0) return false;
  const seed = hashCoords(42, cellX, cellY);
  const rng = new Rng(seed);
  return rng.chance(0.10);
}

export function getCityBiome(wx: number, wy: number): ChunkBiome {
  const cell = getBuildingCell(wx, wy);
  if (cell === null) return "street";
  if (cell.cellX === 0 && cell.cellY === 0) return "plaza";
  if (isPark(cell.cellX, cell.cellY)) return "park";
  return "building";
}

/** Compat: chunk-level biome (samples center tile) */
export function getBiome(cx: number, cy: number): ChunkBiome {
  const wx = cx * CHUNK_SIZE + Math.floor(CHUNK_SIZE / 2);
  const wy = cy * CHUNK_SIZE + Math.floor(CHUNK_SIZE / 2);
  return getCityBiome(wx, wy);
}

// ─── Building names ──────────────────────────────────────────────────────────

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

export function getBuildingNameAt(wx: number, wy: number): string {
  const cell = getBuildingCell(wx, wy);
  if (!cell) return "Street";
  if (cell.cellX === 0 && cell.cellY === 0) return "Town Square";
  if (isPark(cell.cellX, cell.cellY)) return "Park";
  const seed = hashCoords(99, cell.cellX, cell.cellY);
  const rng = new Rng(seed);
  return `${rng.pick(CORP_PREFIXES)} ${rng.pick(CORP_SUFFIXES)}`;
}

/** Compat wrapper */
export function getBuildingName(cx: number, cy: number): string {
  const wx = cx * CHUNK_SIZE + Math.floor(CHUNK_SIZE / 2);
  const wy = cy * CHUNK_SIZE + Math.floor(CHUNK_SIZE / 2);
  return getBuildingNameAt(wx, wy);
}

export function getBuildingFloorsAt(wx: number, wy: number): number {
  const cell = getBuildingCell(wx, wy);
  if (!cell) return 1;
  if (cell.cellX === 0 && cell.cellY === 0) return 1;
  if (isPark(cell.cellX, cell.cellY)) return 1;
  const seed = hashCoords(77, cell.cellX, cell.cellY);
  const rng = new Rng(seed);
  return rng.int(2, 5);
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

// ─── Park plot generation ────────────────────────────────────────────────────

function generateParkPlot(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const tiles: Tile[][] = [];

  for (let y = 0; y < PLOT_H; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < PLOT_W; x++) {
      row.push({ ...TILES.grass });
    }
    tiles.push(row);
  }

  // Path through middle
  const midY = Math.floor(PLOT_H / 2);
  for (let x = 0; x < PLOT_W; x++) {
    tiles[midY]![x] = { ...TILES.sidewalk };
  }
  const midX = Math.floor(PLOT_W / 2);
  for (let y = 0; y < PLOT_H; y++) {
    tiles[y]![midX] = { ...TILES.sidewalk };
  }

  // Trees
  for (let i = 0; i < 5; i++) {
    const x = rng.int(0, PLOT_W - 1);
    const y = rng.int(0, PLOT_H - 1);
    if (tiles[y]![x]!.glyph === TILES.grass.glyph) {
      tiles[y]![x] = { ...TILES.tree };
    }
  }

  // Bench near center
  if (rng.chance(0.6)) {
    tiles[midY + 1]![midX + 1] = { ...TILES.parkBench };
  }

  // Fountain
  if (rng.chance(0.3)) {
    tiles[midY - 1]![midX] = { ...TILES.fountain };
  }

  return tiles;
}

// ─── Plaza plot generation ───────────────────────────────────────────────────

function generatePlazaPlot(seed: number): Tile[][] {
  const rng = new Rng(seed);
  const tiles: Tile[][] = [];

  for (let y = 0; y < PLOT_H; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < PLOT_W; x++) {
      row.push({ ...TILES.carpet });
    }
    tiles.push(row);
  }

  // Welcome terminal in center
  const midX = Math.floor(PLOT_W / 2);
  const midY = Math.floor(PLOT_H / 2);
  tiles[midY]![midX] = {
    glyph: "#",
    fg: "\x1b[1m\x1b[96m",
    bg: "\x1b[48;5;52m",
    walkable: false,
    interactable: true,
    interactType: "terminal",
    name: "Welcome Terminal",
  };

  // Benches
  if (midY + 2 < PLOT_H) {
    tiles[midY + 2]![midX - 2] = { ...TILES.bench };
    tiles[midY + 2]![midX + 2] = { ...TILES.bench };
  }

  // Plants in corners
  tiles[1]![1] = { ...TILES.plant };
  tiles[1]![PLOT_W - 2] = { ...TILES.plant };
  tiles[PLOT_H - 2]![1] = { ...TILES.plant };
  tiles[PLOT_H - 2]![PLOT_W - 2] = { ...TILES.plant };

  void rng;
  return tiles;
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
          if (cell.cellX === 0 && cell.cellY === 0) {
            buildingCache.set(key, generatePlazaPlot(plotSeed));
          } else if (isPark(cell.cellX, cell.cellY)) {
            buildingCache.set(key, generateParkPlot(plotSeed));
          } else {
            buildingCache.set(key, generateSmallBuilding(plotSeed));
          }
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
