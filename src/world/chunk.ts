import type { Chunk, ChunkBiome } from "../types.js";
import { CHUNK_SIZE } from "../types.js";
import { hashCoords, Rng } from "./seed.js";
import { generateBuildingFloor } from "./procgen.js";
import { generateStreet, generatePark, generatePlaza } from "./streets.js";

// ─── Biome determination ──────────────────────────────────────────────────────

export function getBiome(cx: number, cy: number): ChunkBiome {
  // Spawn plaza
  if (cx === 0 && cy === 0) return "plaza";

  const isStreetX = ((cx % 3) + 3) % 3 === 0;
  const isStreetY = ((cy % 3) + 3) % 3 === 0;

  if (isStreetX || isStreetY) return "street";

  // Occasional parks
  const seed = hashCoords(42, cx, cy);
  const rng = new Rng(seed);
  if (rng.chance(0.08)) return "park";

  return "building";
}

// ─── Street direction ─────────────────────────────────────────────────────────

function getStreetDirection(cx: number, cy: number): "v" | "h" | "x" {
  const isStreetX = ((cx % 3) + 3) % 3 === 0;
  const isStreetY = ((cy % 3) + 3) % 3 === 0;
  if (isStreetX && isStreetY) return "x";
  if (isStreetX) return "v";
  return "h";
}

// ─── Building groups (multi-chunk buildings) ────────────────────────────────

/**
 * Building group info: which chunks belong together as one building.
 * A group is identified by an "anchor" chunk (the top-left chunk of the group).
 * The anchor's coordinates are used for the shared name and seed.
 */
export interface BuildingGroup {
  /** Anchor chunk coordinates (top-left of group) */
  anchorCx: number;
  anchorCy: number;
  /** Which sides of this chunk are internal (no outer wall needed) */
  openTop: boolean;
  openBottom: boolean;
  openLeft: boolean;
  openRight: boolean;
  /** Shape name for debugging */
  shape: string;
}

/**
 * Get the "block-local" position of a chunk within its 3x3 street grid block.
 * Returns (0,0) or (0,1) or (1,0) or (1,1) — the position among building slots.
 */
function getBlockLocal(cx: number, cy: number): { bx: number; by: number; blockCx: number; blockCy: number } {
  // Street grid repeats every 3: street at 0, buildings at 1 and 2
  // Block origin is the street chunk at (cx - ((cx%3+3)%3), cy - ((cy%3+3)%3))
  const modX = ((cx % 3) + 3) % 3; // 1 or 2 for buildings
  const modY = ((cy % 3) + 3) % 3; // 1 or 2 for buildings
  const blockCx = cx - modX; // street column for this block
  const blockCy = cy - modY; // street row for this block
  return { bx: modX - 1, by: modY - 1, blockCx, blockCy }; // bx/by are 0 or 1
}

/**
 * Determine if all 4 slots in a block are buildings (no parks).
 * This is needed to know if multi-chunk buildings are possible.
 */
function getBlockBiomes(blockCx: number, blockCy: number): ChunkBiome[][] {
  // blockCx, blockCy is the street corner; building slots are at +1,+1 through +2,+2
  return [
    [getBiome(blockCx + 1, blockCy + 1), getBiome(blockCx + 2, blockCy + 1)],
    [getBiome(blockCx + 1, blockCy + 2), getBiome(blockCx + 2, blockCy + 2)],
  ];
}

/** Shape definitions: which slots (bx,by) are included */
type ShapeDef = { name: string; cells: Array<[number, number]> };

const MULTI_SHAPES: ShapeDef[] = [
  // 2-chunk shapes
  { name: "wide", cells: [[0, 0], [1, 0]] },                     // 2x1 horizontal
  { name: "tall", cells: [[0, 0], [0, 1]] },                     // 1x2 vertical
  // 4-chunk shape
  { name: "quad", cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },    // 2x2
  // L-shapes (4 rotations, 3 cells each)
  { name: "L_BR", cells: [[0, 0], [0, 1], [1, 1]] },            // L bottom-right
  { name: "L_BL", cells: [[1, 0], [0, 1], [1, 1]] },            // L bottom-left
  { name: "L_TR", cells: [[0, 0], [1, 0], [0, 1]] },            // L top-right
  { name: "L_TL", cells: [[0, 0], [1, 0], [1, 1]] },            // L top-left
];

/**
 * Deterministically decide if a block of building chunks forms a multi-chunk building.
 * Returns the BuildingGroup for a given chunk, or null if it's a standalone 1x1 building.
 *
 * This is fully deterministic per block — no neighbor loading needed.
 */
export function getBuildingGroup(cx: number, cy: number): BuildingGroup | null {
  const biome = getBiome(cx, cy);
  if (biome !== "building") return null;

  const { bx, by, blockCx, blockCy } = getBlockLocal(cx, cy);

  // Use a seed based on the block position to decide the group shape
  const blockSeed = hashCoords(1337, blockCx, blockCy);
  const rng = new Rng(blockSeed);

  // ~35% chance of a multi-chunk building in this block
  if (!rng.chance(0.35)) return null;

  // Get biomes for all 4 slots in the block
  const biomes = getBlockBiomes(blockCx, blockCy);

  // Count how many are buildings (parks can't be part of building groups)
  const buildingSlots: Array<[number, number]> = [];
  for (let by2 = 0; by2 < 2; by2++) {
    for (let bx2 = 0; bx2 < 2; bx2++) {
      if (biomes[by2]![bx2] === "building") {
        buildingSlots.push([bx2, by2]);
      }
    }
  }

  // Need at least 2 building slots for a multi-chunk building
  if (buildingSlots.length < 2) return null;

  // Filter shapes to only those whose cells are all buildings
  const validShapes = MULTI_SHAPES.filter(shape =>
    shape.cells.every(([sx, sy]) =>
      biomes[sy]?.[sx] === "building"
    )
  );

  if (validShapes.length === 0) return null;

  // Pick a shape deterministically
  const shape = rng.pick(validShapes);

  // Check if this chunk is part of the chosen shape
  const isInShape = shape.cells.some(([sx, sy]) => sx === bx && sy === by);
  if (!isInShape) return null;

  // The anchor is the top-left cell of the shape
  const anchorBx = Math.min(...shape.cells.map(([sx]) => sx));
  const anchorBy = Math.min(...shape.cells.map(([, sy]) => sy));
  const anchorCx = blockCx + 1 + anchorBx;
  const anchorCy = blockCy + 1 + anchorBy;

  // Determine which sides are internal (adjacent to another chunk in the group)
  const hasNeighbor = (dx: number, dy: number): boolean =>
    shape.cells.some(([sx, sy]) => sx === bx + dx && sy === by + dy);

  return {
    anchorCx,
    anchorCy,
    openTop: hasNeighbor(0, -1),
    openBottom: hasNeighbor(0, 1),
    openLeft: hasNeighbor(-1, 0),
    openRight: hasNeighbor(1, 0),
    shape: shape.name,
  };
}

// ─── Building names ───────────────────────────────────────────────────────────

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

/** Multi-chunk buildings get grander name suffixes */
const MULTI_SUFFIXES = [
  "Campus", "Tower", "Complex", "Center", "Headquarters",
  "Plaza", "Pavilion", "Commons", "Hub", "Exchange",
];

export function getBuildingName(cx: number, cy: number): string {
  const group = getBuildingGroup(cx, cy);
  if (group) {
    // Use anchor coords for consistent name across all chunks in group
    const seed = hashCoords(99, group.anchorCx, group.anchorCy);
    const rng = new Rng(seed);
    return `${rng.pick(CORP_PREFIXES)} ${rng.pick(MULTI_SUFFIXES)}`;
  }
  const seed = hashCoords(99, cx, cy);
  const rng = new Rng(seed);
  return `${rng.pick(CORP_PREFIXES)} ${rng.pick(CORP_SUFFIXES)}`;
}

export function getBuildingFloors(cx: number, cy: number): number {
  const group = getBuildingGroup(cx, cy);
  if (group) {
    // Multi-chunk buildings share floor count from anchor
    const seed = hashCoords(77, group.anchorCx, group.anchorCy);
    const rng = new Rng(seed);
    return rng.int(3, 10); // Taller buildings for multi-chunk
  }
  const seed = hashCoords(77, cx, cy);
  const rng = new Rng(seed);
  return rng.int(2, 8);
}

// ─── Chunk generation ─────────────────────────────────────────────────────────

export function generateChunk(worldSeed: number, cx: number, cy: number, z: number): Chunk {
  const biome = getBiome(cx, cy);
  const chunkSeed = hashCoords(worldSeed, cx, cy, z);

  let tiles;
  let rooms: Chunk["rooms"] = [];

  switch (biome) {
    case "plaza": {
      const result = generatePlaza(chunkSeed);
      tiles = result.tiles;
      break;
    }
    case "street": {
      const dir = getStreetDirection(cx, cy);
      const result = generateStreet(chunkSeed, dir);
      tiles = result.tiles;
      break;
    }
    case "park": {
      const result = generatePark(chunkSeed);
      tiles = result.tiles;
      break;
    }
    case "building": {
      const group = getBuildingGroup(cx, cy);
      const result = generateBuildingFloor(chunkSeed, group ?? undefined);
      tiles = result.tiles;
      rooms = result.rooms;
      break;
    }
  }

  return { cx, cy, z, biome, tiles, rooms };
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

  // Remove chunks no longer needed
  for (const key of currentChunks.keys()) {
    if (!requiredKeys.has(key)) {
      currentChunks.delete(key);
    }
  }

  // Generate missing chunks
  for (const { cx, cy } of required) {
    const key = chunkKey(cx, cy, z);
    if (!currentChunks.has(key)) {
      currentChunks.set(key, generateChunk(worldSeed, cx, cy, z));
    }
  }

  return currentChunks;
}
