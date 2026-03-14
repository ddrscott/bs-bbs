// ─── Player Identity ──────────────────────────────────────────────────────────

const STORAGE_KEY = "bs-bbs-identity";

const PLAYER_COLORS = [
  "\x1b[36m",  // cyan
  "\x1b[32m",  // green
  "\x1b[33m",  // yellow
  "\x1b[35m",  // magenta
  "\x1b[91m",  // bright red
  "\x1b[92m",  // bright green
  "\x1b[93m",  // bright yellow
  "\x1b[95m",  // bright magenta
  "\x1b[96m",  // bright cyan
];

export interface PlayerIdentity {
  name: string;           // display name (2-16 chars)
  discriminator: string;  // 4-digit tag
  id: string;             // UUID, stable across sessions
  color: string;          // glyph color
}

/** Load identity from localStorage. Returns null if not found or invalid. */
export function loadIdentity(): PlayerIdentity | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      typeof parsed.name === "string" &&
      typeof parsed.discriminator === "string" &&
      typeof parsed.id === "string" &&
      typeof parsed.color === "string" &&
      parsed.discriminator.length === 4 &&
      parsed.name.length >= 2 &&
      parsed.name.length <= 16
    ) {
      return parsed as PlayerIdentity;
    }
    return null;
  } catch {
    return null;
  }
}

/** Save identity to localStorage. */
export function saveIdentity(identity: PlayerIdentity): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(identity));
}

/** Generate a random 4-digit discriminator (0000-9999). */
export function generateDiscriminator(): string {
  return String(Math.floor(Math.random() * 10000)).padStart(4, "0");
}

/** Format identity as "name#1234". */
export function formatName(identity: PlayerIdentity): string {
  return `${identity.name}#${identity.discriminator}`;
}

/** Pick a random color from the palette. */
export function randomColor(): string {
  return PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)]!;
}

/** Generate a random handle for players who press Esc. */
export function generateRandomName(): string {
  const adjectives = [
    "shadow", "cyber", "null", "dark", "neo", "void", "pixel", "byte",
    "hex", "neon", "ghost", "rogue", "zero", "flux", "glitch", "static",
  ];
  const nouns = [
    "runner", "jack", "blade", "hawk", "fox", "wolf", "cat", "bit",
    "node", "bot", "drone", "wire", "grid", "core", "pulse", "link",
  ];
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)]!;
  const noun = nouns[Math.floor(Math.random() * nouns.length)]!;
  return `${adj}_${noun}`;
}

/** Validate a handle: 2-16 chars, alphanumeric + underscores only. */
export function isValidName(name: string): boolean {
  return /^[a-zA-Z0-9_]{2,16}$/.test(name);
}
