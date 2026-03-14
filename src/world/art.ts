import type { Tile } from "../types.js";
import { Rng } from "./seed.js";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface AsciiArt {
  id: string;
  name: string;
  lines: string[];
  fg: string; // ANSI foreground color
}

// ─── Default bundled art ─────────────────────────────────────────────────────

const DEFAULT_ART: AsciiArt[] = [
  {
    id: "cat",
    name: "Cat",
    lines: [
      " /\\_/\\ ",
      "( o.o )",
      " > ^ < ",
      "  |||  ",
    ],
    fg: "\x1b[93m", // bright yellow
  },
  {
    id: "coffee",
    name: "Coffee Cup",
    lines: [
      "  ) ) )",
      " (___) ",
      " |   |]",
      " \\___/ ",
    ],
    fg: "\x1b[33m", // yellow
  },
  {
    id: "computer",
    name: "Computer",
    lines: [
      " .----.",
      " |>_  |",
      " |____|",
      "  /||\\",
    ],
    fg: "\x1b[96m", // bright cyan
  },
  {
    id: "cactus",
    name: "Cactus",
    lines: [
      "  |  ",
      " |+| ",
      "--++-",
      " |+| ",
      " |+| ",
      " \\+/ ",
    ],
    fg: "\x1b[92m", // bright green
  },
  {
    id: "pizza",
    name: "Pizza",
    lines: [
      "   .   ",
      "  /o\\  ",
      " / o \\ ",
      "/o___o\\",
    ],
    fg: "\x1b[91m", // bright red
  },
  {
    id: "rocket",
    name: "Rocket",
    lines: [
      "  /\\  ",
      " |==| ",
      " |  | ",
      " |  | ",
      " /||\\ ",
      " \\||/ ",
    ],
    fg: "\x1b[97m", // bright white
  },
  {
    id: "heart",
    name: "Heart",
    lines: [
      " ** ** ",
      "*****\\",
      " ***** ",
      "  ***  ",
      "   *   ",
    ],
    fg: "\x1b[91m", // bright red
  },
  {
    id: "smiley",
    name: "Smiley",
    lines: [
      " .--. ",
      "|o  o|",
      "|    |",
      "| \\/ |",
      " '--' ",
    ],
    fg: "\x1b[93m", // bright yellow
  },
  {
    id: "fish",
    name: "Fish",
    lines: [
      "  _   ",
      "><_'> ",
      "  ~   ",
    ],
    fg: "\x1b[94m", // bright blue
  },
  {
    id: "bug",
    name: "Bug",
    lines: [
      " \\o/ ",
      "--O--",
      " /o\\ ",
      " | | ",
    ],
    fg: "\x1b[95m", // bright magenta
  },
];

// ─── Art pool (module-level, can be replaced with CDN fetch) ─────────────────

let artPool: AsciiArt[] = [...DEFAULT_ART];

/** Replace the art pool with fetched data, falling back to defaults. */
export async function fetchArt(url: string): Promise<void> {
  try {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = (await resp.json()) as AsciiArt[];
    if (Array.isArray(data) && data.length > 0) {
      artPool = data;
    }
  } catch {
    // Keep bundled defaults
  }
}

export function getArtPool(): AsciiArt[] {
  return artPool;
}

// ─── Frame border drawing chars ──────────────────────────────────────────────

const FRAME_TL = "╔";
const FRAME_TR = "╗";
const FRAME_BL = "╚";
const FRAME_BR = "╝";
const FRAME_H = "═";
const FRAME_V = "║";
const FRAME_FG = "\x1b[33m"; // yellow frame
const FRAME_BG = "\x1b[48;5;234m";

// ─── Framed art dimensions ──────────────────────────────────────────────────

function framedWidth(art: AsciiArt): number {
  return Math.max(...art.lines.map(l => l.length)) + 2; // +2 for left/right borders
}

function framedHeight(art: AsciiArt): number {
  return art.lines.length + 2; // +2 for top/bottom borders
}

// ─── Stamp framed art into tile grid ─────────────────────────────────────────

function stampArt(
  tiles: Tile[][],
  art: AsciiArt,
  startX: number,
  startY: number,
  bgColor: string,
): void {
  const contentW = Math.max(...art.lines.map(l => l.length));
  const fw = contentW + 2;
  const fh = art.lines.length + 2;

  for (let dy = 0; dy < fh; dy++) {
    for (let dx = 0; dx < fw; dx++) {
      const tx = startX + dx;
      const ty = startY + dy;
      if (ty < 0 || ty >= tiles.length || tx < 0 || tx >= (tiles[0]?.length ?? 0)) continue;

      let glyph: string;
      let fg: string;

      if (dy === 0 && dx === 0) { glyph = FRAME_TL; fg = FRAME_FG; }
      else if (dy === 0 && dx === fw - 1) { glyph = FRAME_TR; fg = FRAME_FG; }
      else if (dy === fh - 1 && dx === 0) { glyph = FRAME_BL; fg = FRAME_FG; }
      else if (dy === fh - 1 && dx === fw - 1) { glyph = FRAME_BR; fg = FRAME_FG; }
      else if (dy === 0 || dy === fh - 1) { glyph = FRAME_H; fg = FRAME_FG; }
      else if (dx === 0 || dx === fw - 1) { glyph = FRAME_V; fg = FRAME_FG; }
      else {
        // Content character
        const lineIdx = dy - 1;
        const charIdx = dx - 1;
        const line = art.lines[lineIdx] ?? "";
        glyph = charIdx < line.length ? (line[charIdx] === " " ? " " : line[charIdx]!) : " ";
        fg = glyph === " " ? "" : art.fg;
      }

      tiles[ty]![tx] = {
        glyph,
        fg,
        bg: FRAME_BG || bgColor,
        walkable: false,
        interactable: false,
      };
    }
  }
}

// ─── Check if area is clear for art placement ───────────────────────────────

function isAreaClear(
  tiles: Tile[][],
  x: number,
  y: number,
  w: number,
  h: number,
  allowedGlyphs: Set<string>,
): boolean {
  if (y < 0 || x < 0) return false;
  if (y + h > tiles.length || x + w > (tiles[0]?.length ?? 0)) return false;

  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const tile = tiles[y + dy]?.[x + dx];
      if (!tile) return false;
      if (!allowedGlyphs.has(tile.glyph)) return false;
      if (tile.interactable) return false;
    }
  }
  return true;
}

// ─── Place art along walls inside rooms ──────────────────────────────────────

export function placeArtInBuilding(
  tiles: Tile[][],
  rooms: Array<{ x: number; y: number; w: number; h: number; type: string }>,
  rng: Rng,
  pool: AsciiArt[] = artPool,
): void {
  if (pool.length === 0) return;

  // Eligible room types for art
  const eligible = new Set(["lobby", "break_room", "conference", "office"]);
  const floorGlyphs = new Set(["·", "░", " "]);
  let placed = 0;
  const maxArt = rng.int(1, 3);

  // Shuffle rooms so placement varies per seed
  const shuffled = rng.shuffle([...rooms].filter(r => eligible.has(r.type)));

  for (const room of shuffled) {
    if (placed >= maxArt) break;

    const art = rng.pick(pool);
    const fw = framedWidth(art);
    const fh = framedHeight(art);

    // Try placing against the top wall of the room (just below wall)
    // The art sits inside the room, against the wall
    const artY = room.y + 1;
    const maxX = room.x + room.w - 1 - fw;
    const minX = room.x + 1;

    if (maxX <= minX || artY + fh >= room.y + room.h - 1) continue;

    // Try a few random positions along the wall
    let didPlace = false;
    for (let attempt = 0; attempt < 5; attempt++) {
      const artX = rng.int(minX, maxX);
      if (isAreaClear(tiles, artX, artY, fw, fh, floorGlyphs)) {
        stampArt(tiles, art, artX, artY, "\x1b[48;5;235m");
        didPlace = true;
        break;
      }
    }

    if (didPlace) placed++;
  }
}

// ─── Place art outdoors (parks, plazas) ──────────────────────────────────────

export function placeArtOutdoors(
  tiles: Tile[][],
  rng: Rng,
  pool: AsciiArt[] = artPool,
): void {
  if (pool.length === 0) return;

  // 50% chance of having outdoor art at all
  if (!rng.chance(0.5)) return;

  const art = rng.pick(pool);
  const fw = framedWidth(art);
  const fh = framedHeight(art);
  const grassGlyphs = new Set(["·"]);
  const size = tiles.length;

  // Try a few random positions in the chunk
  for (let attempt = 0; attempt < 10; attempt++) {
    const x = rng.int(4, size - fw - 4);
    const y = rng.int(4, size - fh - 4);
    if (isAreaClear(tiles, x, y, fw, fh, grassGlyphs)) {
      stampArt(tiles, art, x, y, "\x1b[48;5;22m");
      return;
    }
  }
}
