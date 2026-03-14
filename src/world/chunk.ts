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

export function getBuildingName(cx: number, cy: number): string {
  const seed = hashCoords(99, cx, cy);
  const rng = new Rng(seed);
  return `${rng.pick(CORP_PREFIXES)} ${rng.pick(CORP_SUFFIXES)}`;
}

export function getBuildingFloors(cx: number, cy: number): number {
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
      const result = generateBuildingFloor(chunkSeed);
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
  worldX: number,
  worldY: number,
  viewW: number,
  viewH: number,
): Array<{ cx: number; cy: number }> {
  const halfW = Math.ceil(viewW / 2);
  const halfH = Math.ceil(viewH / 2);

  const minCx = Math.floor((worldX - halfW) / CHUNK_SIZE);
  const maxCx = Math.floor((worldX + halfW) / CHUNK_SIZE);
  const minCy = Math.floor((worldY - halfH) / CHUNK_SIZE);
  const maxCy = Math.floor((worldY + halfH) / CHUNK_SIZE);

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
  worldX: number,
  worldY: number,
  z: number,
  viewW: number,
  viewH: number,
): Map<string, Chunk> {
  const required = getRequiredChunks(worldX, worldY, viewW, viewH);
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
