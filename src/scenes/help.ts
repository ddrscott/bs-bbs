import type { SceneContext } from "../types.js";
import { c, hideCursor } from "../render.js";

let keyHandler: ((key: string) => void) | null = null;

const HELP_TEXT = [
  `${c.bold}${c.brightCyan}Getting Around${c.reset}`,
  "",
  `  ${c.yellow}W A S D${c.reset}  or  ${c.yellow}arrow keys${c.reset}  to walk`,
  `  ${c.yellow}E${c.reset}  to interact with things nearby`,
  `  ${c.yellow}< >${c.reset}  stairs up/down inside buildings`,
  "",
  `${c.bold}${c.brightCyan}Talking to People${c.reset}`,
  "",
  `  ${c.yellow}/${c.reset}  or  ${c.yellow}Tab${c.reset}  to start typing a message`,
  `  ${c.yellow}Enter${c.reset}  to send`,
  `  ${c.yellow}Esc${c.reset}  to cancel`,
  "",
  `  Walk up to someone to see what they're saying.`,
  `  Your words appear as a bubble above your head.`,
  "",
  `${c.bold}${c.brightCyan}The World${c.reset}`,
  "",
  `  ${c.brightCyan}■${c.reset} Computers — try interacting with one`,
  `  ${c.blue}O${c.reset} Water coolers — good place to chat`,
  `  ${c.yellow}▒${c.reset} Doors — walk through them`,
  `  ${c.yellow}▓${c.reset} Elevators — explore different floors`,
  "",
  `  ${c.yellow}M${c.reset}  toggles the minimap`,
  "",
  `${c.dim}press any key to go back${c.reset}`,
];

export function enter(ctx: SceneContext): void {
  const COLS = ctx.cols;
  const ROWS = ctx.rows;
  const lines: string[] = [];
  lines.push(`${c.cyan}╔${"═".repeat(COLS - 2)}╗${c.reset}`);

  const topPad = Math.max(2, Math.floor((ROWS - HELP_TEXT.length - 4) / 3));
  for (let i = 0; i < topPad; i++) lines.push(bLine("", COLS));

  for (const line of HELP_TEXT) {
    lines.push(bLine(`    ${line}`, COLS));
  }

  while (lines.length < ROWS - 1) lines.push(bLine("", COLS));
  lines.push(`${c.cyan}╚${"═".repeat(COLS - 2)}╝${c.reset}`);

  ctx.writeFrame(hideCursor + "\x1b[H" + lines.join("\n"));

  keyHandler = () => {
    // Go back to the world, not the title
    ctx.navigate("world");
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
