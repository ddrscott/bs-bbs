// ─── ANSI escape code to hex color converter ─────────────────────────────────
// Parses ANSI terminal color codes and returns numeric hex colors for Phaser.
// Supports: standard (30-37), bright (90-97), 256-color (38;5;N / 48;5;N),
// bold (1), dim (2) modifiers.

// Terminal palette — matches the xterm.js theme in main.ts
const STANDARD: number[] = [
  0x0a0a0a, // 0 black
  0xff3333, // 1 red
  0x33ff33, // 2 green
  0xffff33, // 3 yellow
  0x3333ff, // 4 blue
  0xff33ff, // 5 magenta
  0x33ffff, // 6 cyan
  0xc0c0c0, // 7 white
];

const BRIGHT: number[] = [
  0x666666, // 0 bright black
  0xff6666, // 1 bright red
  0x66ff66, // 2 bright green
  0xffff66, // 3 bright yellow
  0x6666ff, // 4 bright blue
  0xff66ff, // 5 bright magenta
  0x66ffff, // 6 bright cyan
  0xffffff, // 7 bright white
];

function color256(index: number): number {
  if (index < 8) return STANDARD[index]!;
  if (index < 16) return BRIGHT[index - 8]!;
  if (index < 232) {
    const n = index - 16;
    const ri = Math.floor(n / 36);
    const gi = Math.floor((n % 36) / 6);
    const bi = n % 6;
    const r = ri === 0 ? 0 : 55 + ri * 40;
    const g = gi === 0 ? 0 : 55 + gi * 40;
    const b = bi === 0 ? 0 : 55 + bi * 40;
    return (r << 16) | (g << 8) | b;
  }
  // Grayscale 232-255
  const gray = 8 + (index - 232) * 10;
  return (gray << 16) | (gray << 8) | gray;
}

function dimColor(color: number): number {
  const r = (color >> 16) & 0xff;
  const g = (color >> 8) & 0xff;
  const b = color & 0xff;
  return (Math.floor(r * 0.5) << 16) | (Math.floor(g * 0.5) << 8) | Math.floor(b * 0.5);
}

export const DEFAULT_FG = 0xc0c0c0;
export const DEFAULT_BG = 0x0a0a0a;

// ─── Caches ──────────────────────────────────────────────────────────────────

const fgCache = new Map<string, number>();
const bgCache = new Map<string, number>();

// ─── ANSI escape code regex ──────────────────────────────────────────────────

const ANSI_RE = /\x1b\[([0-9;]+)m/g;

/** Parse an ANSI fg color string (may contain modifiers + fg code) to hex. */
export function parseFgColor(ansiStr: string): number {
  if (!ansiStr) return DEFAULT_FG;
  const cached = fgCache.get(ansiStr);
  if (cached !== undefined) return cached;

  let color = DEFAULT_FG;
  let bold = false;
  let dim = false;

  ANSI_RE.lastIndex = 0;
  let match;
  while ((match = ANSI_RE.exec(ansiStr)) !== null) {
    const parts = match[1]!.split(";").map(Number);
    let i = 0;
    while (i < parts.length) {
      const code = parts[i]!;
      if (code === 0) { bold = false; dim = false; color = DEFAULT_FG; }
      else if (code === 1) bold = true;
      else if (code === 2) dim = true;
      else if (code >= 30 && code <= 37) {
        color = bold ? BRIGHT[code - 30]! : STANDARD[code - 30]!;
      }
      else if (code >= 90 && code <= 97) {
        color = BRIGHT[code - 90]!;
      }
      else if (code === 38 && parts[i + 1] === 5) {
        color = color256(parts[i + 2]!);
        i += 2;
      }
      i++;
    }
  }

  if (dim) color = dimColor(color);

  fgCache.set(ansiStr, color);
  return color;
}

/** Parse an ANSI bg color string to hex. */
export function parseBgColor(ansiStr: string): number {
  if (!ansiStr) return DEFAULT_BG;
  const cached = bgCache.get(ansiStr);
  if (cached !== undefined) return cached;

  let color = DEFAULT_BG;

  ANSI_RE.lastIndex = 0;
  let match;
  while ((match = ANSI_RE.exec(ansiStr)) !== null) {
    const parts = match[1]!.split(";").map(Number);
    let i = 0;
    while (i < parts.length) {
      const code = parts[i]!;
      if (code >= 40 && code <= 47) {
        color = STANDARD[code - 40]!;
      }
      else if (code >= 100 && code <= 107) {
        color = BRIGHT[code - 100]!;
      }
      else if (code === 48 && parts[i + 1] === 5) {
        color = color256(parts[i + 2]!);
        i += 2;
      }
      i++;
    }
  }

  bgCache.set(ansiStr, color);
  return color;
}

/** Parse a player color string (ANSI fg code) to hex for Phaser tinting. */
export function parsePlayerColor(ansiStr: string): number {
  return parseFgColor(ansiStr);
}
