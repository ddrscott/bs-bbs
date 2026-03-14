import type { GameState } from "../types.js";
import { CHUNK_SIZE } from "../types.js";

/** Move player by delta, returns true if moved */
export function movePlayer(state: GameState, dx: number, dy: number): boolean {
  const newX = state.player.worldX + dx;
  const newY = state.player.worldY + dy;

  // Check collision at target position
  const cx = Math.floor(newX / CHUNK_SIZE);
  const cy = Math.floor(newY / CHUNK_SIZE);
  const key = `${cx},${cy},${state.player.z}`;
  const chunk = state.chunks.get(key);

  if (!chunk) return false;

  const lx = ((newX % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const ly = ((newY % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const tile = chunk.tiles[ly]?.[lx];

  if (!tile || !tile.walkable) return false;

  state.player.worldX = newX;
  state.player.worldY = newY;

  return true;
}

/** Get the tile the player is standing on */
export function getPlayerTile(state: GameState) {
  const { worldX, worldY, z } = state.player;
  const cx = Math.floor(worldX / CHUNK_SIZE);
  const cy = Math.floor(worldY / CHUNK_SIZE);
  const key = `${cx},${cy},${z}`;
  const chunk = state.chunks.get(key);
  if (!chunk) return null;

  const lx = ((worldX % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const ly = ((worldY % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  return chunk.tiles[ly]?.[lx] ?? null;
}

/** Get the tile adjacent to the player in the given direction */
export function getAdjacentTile(state: GameState, dx: number, dy: number) {
  const wx = state.player.worldX + dx;
  const wy = state.player.worldY + dy;
  const cx = Math.floor(wx / CHUNK_SIZE);
  const cy = Math.floor(wy / CHUNK_SIZE);
  const key = `${cx},${cy},${state.player.z}`;
  const chunk = state.chunks.get(key);
  if (!chunk) return null;

  const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const ly = ((wy % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  return { tile: chunk.tiles[ly]?.[lx] ?? null, worldX: wx, worldY: wy };
}

/** Find nearest walkable tile to target position */
export function findWalkableSpawn(state: GameState, targetX: number, targetY: number): { x: number; y: number } {
  // Spiral search from target
  for (let r = 0; r < 20; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const wx = targetX + dx;
        const wy = targetY + dy;
        const cx = Math.floor(wx / CHUNK_SIZE);
        const cy = Math.floor(wy / CHUNK_SIZE);
        const key = `${cx},${cy},${state.player.z}`;
        const chunk = state.chunks.get(key);
        if (!chunk) continue;

        const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        const ly = ((wy % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        const tile = chunk.tiles[ly]?.[lx];
        if (tile?.walkable) return { x: wx, y: wy };
      }
    }
  }
  return { x: targetX, y: targetY };
}
