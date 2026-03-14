import type { SceneContext } from "../types.js";
import { c, hideCursor } from "../render.js";
import { COLS, ROWS } from "../types.js";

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
      case "\n":
        ctx.navigate("world");
        break;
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
  const lines: string[] = [];

  // Top border
  lines.push(`${c.cyan}╔${"═".repeat(COLS - 2)}╗${c.reset}`);

  // Empty rows for spacing
  const topPad = 8;
  for (let i = 0; i < topPad; i++) {
    lines.push(bLine(""));
  }

  // BBS-style connection header
  lines.push(bLine(`${c.dim}  Connecting to BS-BBS...${c.reset}`));
  lines.push(bLine(`${c.dim}  CONNECT 2400/ARQ/V32/LAPM${c.reset}`));
  lines.push(bLine(`${c.dim}  ═══════════════════════════════════════════════════════${c.reset}`));
  lines.push(bLine(""));

  // Logo
  for (const line of LOGO) {
    const pad = Math.floor((COLS - 2 - line.length) / 2);
    lines.push(bLine(`${" ".repeat(pad)}${c.bold}${c.cyan}${line}${c.reset}`));
  }

  lines.push(bLine(""));

  // Subtitle
  const subPad = Math.floor((COLS - 2 - SUBTITLE.length) / 2);
  lines.push(bLine(`${" ".repeat(subPad)}${c.dim}${c.yellow}${SUBTITLE}${c.reset}`));

  lines.push(bLine(""));

  // Tagline
  const tagPad = Math.floor((COLS - 2 - TAGLINE.length) / 2);
  lines.push(bLine(`${" ".repeat(tagPad)}${c.dim}${c.white}${TAGLINE}${c.reset}`));

  lines.push(bLine(""));
  lines.push(bLine(""));

  // Menu
  for (const item of MENU) {
    const menuPad = Math.floor((COLS - 2 - item.length) / 2);
    lines.push(bLine(`${" ".repeat(menuPad)}${c.brightCyan}${item}${c.reset}`));
  }

  lines.push(bLine(""));
  lines.push(bLine(""));

  // MOTD
  for (const line of MOTD) {
    const motdPad = Math.floor((COLS - 2 - line.length) / 2);
    lines.push(bLine(`${" ".repeat(motdPad)}${c.dim}${c.green}${line}${c.reset}`));
  }

  // Pad remaining rows
  while (lines.length < ROWS - 1) {
    lines.push(bLine(""));
  }

  // Bottom border
  lines.push(`${c.cyan}╚${"═".repeat(COLS - 2)}╝${c.reset}`);

  ctx.writeFrame(hideCursor + "\x1b[H" + lines.join("\n"));
}

function bLine(content: string): string {
  const stripped = content.replace(/\x1b\[[0-9;]*m/g, "");
  const pad = COLS - 2 - stripped.length;
  return `${c.cyan}║${c.reset}${content}${" ".repeat(Math.max(0, pad))}${c.cyan}║${c.reset}`;
}
