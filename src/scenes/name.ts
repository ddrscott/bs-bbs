import type { SceneContext } from "../types.js";
import { c, hideCursor, showCursor } from "../render.js";
import {
  generateDiscriminator,
  generateRandomName,
  isValidName,
  randomColor,
  saveIdentity,
  type PlayerIdentity,
} from "../identity.js";

let keyHandler: ((key: string) => void) | null = null;
let currentName = "";
let discriminator = "";
let blinkOn = true;
let blinkInterval: ReturnType<typeof setInterval> | null = null;
let worldSlug = "lobby";

export function enter(ctx: SceneContext, data?: unknown): void {
  const sceneData = data as { worldSlug?: string } | undefined;
  worldSlug = sceneData?.worldSlug ?? "lobby";

  currentName = "";
  discriminator = generateDiscriminator();
  blinkOn = true;

  render(ctx);

  // Blink cursor at ~2Hz
  blinkInterval = setInterval(() => {
    blinkOn = !blinkOn;
    render(ctx);
  }, 500);

  keyHandler = (key: string) => {
    switch (key) {
      case "\r":
      case "\n":
        if (isValidName(currentName)) {
          confirmIdentity(ctx);
        }
        break;
      case "\x1b":
        // Esc: generate a random name and confirm immediately
        currentName = generateRandomName();
        discriminator = generateDiscriminator();
        confirmIdentity(ctx);
        break;
      case "\x7f":
      case "\b":
        currentName = currentName.slice(0, -1);
        render(ctx);
        break;
      default:
        if (key.length === 1 && key.charCodeAt(0) >= 32 && currentName.length < 16) {
          // Only allow alphanumeric + underscore
          if (/^[a-zA-Z0-9_]$/.test(key)) {
            currentName += key;
            render(ctx);
          }
        }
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
  if (blinkInterval) {
    clearInterval(blinkInterval);
    blinkInterval = null;
  }
  currentName = "";
}

function confirmIdentity(ctx: SceneContext): void {
  const identity: PlayerIdentity = {
    name: currentName,
    discriminator,
    id: crypto.randomUUID(),
    color: randomColor(),
  };
  saveIdentity(identity);
  ctx.navigate("world", { identity, worldSlug });
}

function render(ctx: SceneContext): void {
  const COLS = ctx.cols;
  const ROWS = ctx.rows;
  const lines: string[] = [];

  // Top border
  lines.push(`${c.cyan}╔${"═".repeat(COLS - 2)}╗${c.reset}`);

  // Spacing
  const topPad = Math.max(2, Math.floor((ROWS - 30) / 3));
  for (let i = 0; i < topPad; i++) {
    lines.push(bLine("", COLS));
  }

  // BBS modem header
  lines.push(bLine(`${c.dim}   CONNECTING TO BS-BBS...${c.reset}`, COLS));
  lines.push(bLine(`${c.dim}   CONNECT 2400/ARQ/V32/LAPM${c.reset}`, COLS));
  lines.push(bLine("", COLS));

  // Inner box
  const boxW = 38;
  const boxLeft = Math.max(3, Math.floor((COLS - 2 - boxW) / 2));
  const pad = " ".repeat(boxLeft);

  lines.push(bLine(`${pad}${c.cyan}┌─ NEW USER REGISTRATION ${"─".repeat(Math.max(0, boxW - 26))}┐${c.reset}`, COLS));
  lines.push(bLine(`${pad}${c.cyan}│${c.reset}${" ".repeat(boxW - 2)}${c.cyan}│${c.reset}`, COLS));

  // Handle prompt
  lines.push(bLine(`${pad}${c.cyan}│${c.reset}  ${c.brightCyan}ENTER YOUR HANDLE:${c.reset}${" ".repeat(Math.max(0, boxW - 22))}${c.cyan}│${c.reset}`, COLS));

  // Input line with blinking cursor
  const cursor = blinkOn ? "█" : " ";
  const inputDisplay = currentName + cursor;
  const inputPad = Math.max(0, boxW - 6 - inputDisplay.length);
  lines.push(bLine(`${pad}${c.cyan}│${c.reset}  ${c.dim}>${c.reset} ${c.bold}${c.white}${inputDisplay}${c.reset}${" ".repeat(inputPad)}${c.cyan}│${c.reset}`, COLS));

  lines.push(bLine(`${pad}${c.cyan}│${c.reset}${" ".repeat(boxW - 2)}${c.cyan}│${c.reset}`, COLS));

  // Tag preview
  if (currentName.length > 0) {
    const tag = `Your tag: ${currentName}#${discriminator}`;
    const tagPad = Math.max(0, boxW - 4 - tag.length);
    lines.push(bLine(`${pad}${c.cyan}│${c.reset}  ${c.dim}${c.green}${tag}${c.reset}${" ".repeat(tagPad)}${c.cyan}│${c.reset}`, COLS));
  } else {
    const hint = "2-16 chars: a-z, 0-9, _";
    const hintPad = Math.max(0, boxW - 4 - hint.length);
    lines.push(bLine(`${pad}${c.cyan}│${c.reset}  ${c.dim}${hint}${c.reset}${" ".repeat(hintPad)}${c.cyan}│${c.reset}`, COLS));
  }

  lines.push(bLine(`${pad}${c.cyan}│${c.reset}${" ".repeat(boxW - 2)}${c.cyan}│${c.reset}`, COLS));

  // Controls
  const enterValid = isValidName(currentName);
  const enterColor = enterValid ? c.brightCyan : c.dim;
  const enterLine = `[Enter] Confirm`;
  const enterPad = Math.max(0, boxW - 4 - enterLine.length);
  lines.push(bLine(`${pad}${c.cyan}│${c.reset}  ${enterColor}${enterLine}${c.reset}${" ".repeat(enterPad)}${c.cyan}│${c.reset}`, COLS));

  const escLine = `[Esc] Random name`;
  const escPad = Math.max(0, boxW - 4 - escLine.length);
  lines.push(bLine(`${pad}${c.cyan}│${c.reset}  ${c.dim}${escLine}${c.reset}${" ".repeat(escPad)}${c.cyan}│${c.reset}`, COLS));

  lines.push(bLine(`${pad}${c.cyan}│${c.reset}${" ".repeat(boxW - 2)}${c.cyan}│${c.reset}`, COLS));
  lines.push(bLine(`${pad}${c.cyan}└${"─".repeat(boxW - 2)}┘${c.reset}`, COLS));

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
