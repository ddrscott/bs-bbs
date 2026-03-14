import type { SceneContext } from "../types.js";
import { c, hideCursor } from "../render.js";

let keyHandler: ((key: string) => void) | null = null;

const HELP_TEXT = [
  `${c.bold}${c.brightCyan}═══ BS-BBS HELP ═══${c.reset}`,
  "",
  `${c.bold}MOVEMENT${c.reset}`,
  `  ${c.yellow}W/↑${c.reset}  Move up          ${c.yellow}A/←${c.reset}  Move left`,
  `  ${c.yellow}S/↓${c.reset}  Move down        ${c.yellow}D/→${c.reset}  Move right`,
  "",
  `${c.bold}ACTIONS${c.reset}`,
  `  ${c.yellow}E${c.reset}     Interact with adjacent objects`,
  `  ${c.yellow}Tab${c.reset}   Toggle move/chat mode`,
  `  ${c.yellow}/${c.reset}     Quick chat (type message, Enter to send)`,
  `  ${c.yellow}M${c.reset}     Toggle minimap`,
  `  ${c.yellow}Esc${c.reset}   Exit chat mode / cancel`,
  "",
  `${c.bold}CHAT${c.reset}`,
  `  Proximity chat: Messages appear as bubbles above nearby players.`,
  `  Walk up to someone to join their conversation!`,
  `  ${c.dim}/zone <msg>${c.reset}  - Send message to entire zone`,
  `  ${c.dim}/w <name> <msg>${c.reset}  - Whisper to a player`,
  "",
  `${c.bold}INTERACTABLE OBJECTS${c.reset}`,
  `  ${c.brightCyan}■${c.reset} Computer   - Play minigames`,
  `  ${c.blue}O${c.reset} Water Cooler - Social hub & trivia`,
  `  ${c.magenta}▌${c.reset} Vending Machine - Coffee Rush minigame`,
  `  ${c.yellow}▓${c.reset} Elevator   - Change floors`,
  `  ${c.white}<${c.reset} Stairs Up  - Go up one floor`,
  `  ${c.white}>${c.reset} Stairs Down - Go down one floor`,
  "",
  `${c.bold}LEVELING${c.reset}`,
  `  Earn XP by exploring, chatting, and playing minigames.`,
  `  Level up to unlock custom glyphs, colors, and titles!`,
  "",
  `${c.dim}Press any key to return...${c.reset}`,
];

export function enter(ctx: SceneContext): void {
  const COLS = ctx.cols;
  const ROWS = ctx.rows;
  const lines: string[] = [];
  lines.push(`${c.cyan}╔${"═".repeat(COLS - 2)}╗${c.reset}`);

  const topPad = Math.max(2, Math.floor((ROWS - HELP_TEXT.length - 4) / 3));
  for (let i = 0; i < topPad; i++) lines.push(bLine("", COLS));

  for (const line of HELP_TEXT) {
    const pad = 4;
    lines.push(bLine(`${" ".repeat(pad)}${line}`, COLS));
  }

  while (lines.length < ROWS - 1) lines.push(bLine("", COLS));
  lines.push(`${c.cyan}╚${"═".repeat(COLS - 2)}╝${c.reset}`);

  ctx.writeFrame(hideCursor + "\x1b[H" + lines.join("\n"));

  keyHandler = () => {
    ctx.navigate("title");
  };
  ctx.stdin.on("data", keyHandler);
}

export function exit(ctx: SceneContext): void {
  if (keyHandler) {
    ctx.stdin.removeListener("data", keyHandler);
    keyHandler = null;
  }
}

function bLine(content: string, cols: number): string {
  const stripped = content.replace(/\x1b\[[0-9;]*m/g, "");
  const pad = cols - 2 - stripped.length;
  return `${c.cyan}║${c.reset}${content}${" ".repeat(Math.max(0, pad))}${c.cyan}║${c.reset}`;
}
