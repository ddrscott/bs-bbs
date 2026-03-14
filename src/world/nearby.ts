import type { GameState } from "../types.js";
import { CHUNK_SIZE } from "../types.js";

export interface NearbyItem {
  name: string;
  glyph: string;
  distance: number;
  interactable: boolean;
}

/**
 * Scan tiles within radius of the player and return notable nearby items.
 * Deduplicates by name, keeps closest instance, caps at maxItems.
 */
export function getNearbyItems(
  state: GameState,
  radius: number = 3,
  maxItems: number = 5,
): NearbyItem[] {
  const { player, chunks } = state;
  const items = new Map<string, NearbyItem>();

  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx === 0 && dy === 0) continue; // skip player's own tile

      const wx = player.worldX + dx;
      const wy = player.worldY + dy;
      const cx = Math.floor(wx / CHUNK_SIZE);
      const cy = Math.floor(wy / CHUNK_SIZE);
      const key = `${cx},${cy},${player.z}`;
      const chunk = chunks.get(key);
      if (!chunk) continue;

      const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
      const ly = ((wy % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
      const tile = chunk.tiles[ly]?.[lx];
      if (!tile?.name) continue;

      const dist = Math.abs(dx) + Math.abs(dy); // manhattan distance
      const existing = items.get(tile.name);
      if (!existing || dist < existing.distance) {
        items.set(tile.name, {
          name: tile.name,
          glyph: tile.glyph,
          distance: dist,
          interactable: tile.interactable,
        });
      }
    }
  }

  return [...items.values()]
    .sort((a, b) => a.distance - b.distance)
    .slice(0, maxItems);
}

/** Emoji lookup for nearby display (used in render.ts status line, not in frame buffer) */
export const NEARBY_EMOJI: Record<string, string> = {
  "Coffee Machine": "☕",
  "Tree": "🌳",
  "Big Tree": "🌳",
  "Plant": "🌿",
  "Chair": "🪑",
  "Leather Chair": "🪑",
  "Stool": "🪑",
  "Dusty Chair": "🪑",
  "Beanbag": "🛋️",
  "Couch": "🛋️",
  "Desk": "🖥️",
  "Mahogany Desk": "🖥️",
  "Standing Desk": "🖥️",
  "Drafting Table": "🖥️",
  "Executive Desk": "🖥️",
  "Computer": "💻",
  "Bookshelf": "📚",
  "Elevator": "🛗",
  "Stairs Up": "⬆️",
  "Stairs Down": "⬇️",
  "Water Cooler": "💧",
  "Vending Machine": "🍫",
  "Minibar": "🍷",
  "Filing Cabinet": "🗄️",
  "Whiteboard": "📋",
  "Server Rack": "🖥️",
  "Fountain": "⛲",
  "Bench": "💺",
  "Park Bench": "💺",
  "Door": "🚪",
  "Doorway": "🚪",
  "Building Entrance": "🏢",
  "Reception Desk": "🏢",
  "Easel": "🎨",
  "Art Supplies": "🎨",
  "Ping Pong Table": "🏓",
  "Globe": "🌍",
  "Lamp Post": "💡",
  "Mailbox": "📬",
  "Trash Can": "🗑️",
  "Newspaper": "📰",
  "Flowers": "🌸",
  "Bus Stop": "🚏",
  "Welcome Terminal": "🖥️",
  "Welcome Kiosk": "🖥️",
  "Notice Board": "📌",
  "Crate": "📦",
  "Cobweb": "🕸️",
  "Broken Desk": "🪓",
  "Crosswalk": "🚶",
  "Planter": "🌱",
};
