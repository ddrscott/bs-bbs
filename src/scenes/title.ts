import type { SceneContext } from "../types.js";
import { c, hideCursor } from "../render.js";
import { loadIdentity } from "../identity.js";

let keyHandler: ((key: string) => void) | null = null;

const LOGO = [
  "██████╗ ███████╗    ██████╗ ██████╗ ███████╗",
  "██╔══██╗██╔════╝    ██╔══██╗██╔══██╗██╔════╝",
  "██████╔╝███████╗    ██████╔╝██████╔╝███████╗",
  "██╔══██╗╚════██║    ██╔══██╗██╔══██╗╚════██║",
  "██████╔╝███████║    ██████╔╝██████╔╝███████║",
  "╚═════╝ ╚══════╝    ╚═════╝ ╚═════╝ ╚══════╝",
];

const SUBTITLE = "BULLETIN  BOARD  SERVICES";
const TAGLINE = "The office never closes.";

const MENU = [
  "[ ENTER ]  Connect to the office",
  "[  H    ]  Help & controls",
  "[  Q    ]  Disconnect",
];

const MOTD = [
  "╔══════════════════════════════════════════════════╗",
  "║           MESSAGE OF THE DAY                     ║",
  "║                                                  ║",
  "║  Welcome to BS-BBS! Walk around, meet people,    ║",
  "║  explore infinite procedural office buildings.    ║",
  "║                                                  ║",
  "║  Pro tip: Find the water cooler for the best     ║",
  "║  conversations.                                  ║",
  "║                                                  ║",
  "║  Today's server uptime: ∞                        ║",
  "╚══════════════════════════════════════════════════╝",
];

export function enter(ctx: SceneContext): void {
  render(ctx);

  keyHandler = (key: string) => {
    switch (key) {
      case "\r":  // Enter
      case "\n": {
        const worldSlug = (typeof window !== "undefined" && (window as unknown as Record<string, string>).__bsBbsWorldSlug) || "lobby";
        const identity = loadIdentity();
        if (identity) {
          // Returning player — skip name selection, go straight to world
          ctx.navigate("world", { identity, worldSlug });
        } else {
          // New player — choose a handle first
          ctx.navigate("name", { worldSlug });
        }
        break;
      }
      case "h":
      case "H":
        ctx.navigate("help");
        break;
      case "q":
      case "Q":
        ctx.exit();
        break;
    }
  };

  ctx.stdin.on("data", keyHandler);
}

export function exit(ctx: SceneContext): void {
  if (keyHandler) {
    ctx.stdin.removeListener("data", keyHandler);
    keyHandler = null;
  }
}

function render(ctx: SceneContext): void {
  const COLS = ctx.cols;
  const ROWS = ctx.rows;
  const lines: string[] = [];

  // Top border
  lines.push(`${c.cyan}╔${"═".repeat(COLS - 2)}╗${c.reset}`);

  // Empty rows for spacing
  const topPad = Math.max(2, Math.floor((ROWS - 40) / 3));
  for (let i = 0; i < topPad; i++) {
    lines.push(bLine("", COLS));
  }

  // BBS-style connection header
  lines.push(bLine(`${c.dim}  Connecting to BS-BBS...${c.reset}`, COLS));
  lines.push(bLine(`${c.dim}  CONNECT 2400/ARQ/V32/LAPM${c.reset}`, COLS));
  lines.push(bLine(`${c.dim}  ═══════════════════════════════════════════════════════${c.reset}`, COLS));
  lines.push(bLine("", COLS));

  // Logo
  for (const line of LOGO) {
    const pad = Math.max(0, Math.floor((COLS - 2 - line.length) / 2));
    lines.push(bLine(`${" ".repeat(pad)}${c.bold}${c.cyan}${line}${c.reset}`, COLS));
  }

  lines.push(bLine("", COLS));

  // Subtitle
  const subPad = Math.max(0, Math.floor((COLS - 2 - SUBTITLE.length) / 2));
  lines.push(bLine(`${" ".repeat(subPad)}${c.dim}${c.yellow}${SUBTITLE}${c.reset}`, COLS));

  lines.push(bLine("", COLS));

  // Tagline
  const tagPad = Math.max(0, Math.floor((COLS - 2 - TAGLINE.length) / 2));
  lines.push(bLine(`${" ".repeat(tagPad)}${c.dim}${c.white}${TAGLINE}${c.reset}`, COLS));

  lines.push(bLine("", COLS));
  lines.push(bLine("", COLS));

  // Menu
  for (const item of MENU) {
    const menuPad = Math.max(0, Math.floor((COLS - 2 - item.length) / 2));
    lines.push(bLine(`${" ".repeat(menuPad)}${c.brightCyan}${item}${c.reset}`, COLS));
  }

  lines.push(bLine("", COLS));
  lines.push(bLine("", COLS));

  // MOTD
  for (const line of MOTD) {
    const motdPad = Math.max(0, Math.floor((COLS - 2 - line.length) / 2));
    lines.push(bLine(`${" ".repeat(motdPad)}${c.dim}${c.green}${line}${c.reset}`, COLS));
  }

  // Pad remaining rows
  while (lines.length < ROWS - 1) {
    lines.push(bLine("", COLS));
  }

  // Bottom border
  lines.push(`${c.cyan}╚${"═".repeat(COLS - 2)}╝${c.reset}`);

  ctx.writeFrame(hideCursor + "\x1b[H" + lines.join("\n"));
}

function bLine(content: string, cols: number): string {
  const stripped = content.replace(/\x1b\[[0-9;]*m/g, "");
  const pad = cols - 2 - stripped.length;
  return `${c.cyan}║${c.reset}${content}${" ".repeat(Math.max(0, pad))}${c.cyan}║${c.reset}`;
}
