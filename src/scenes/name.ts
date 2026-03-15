import type { SceneContext } from "../types.js";
import { c, hideCursor } from "../render.js";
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
let activeCtx: SceneContext | null = null;

export function enter(ctx: SceneContext, data?: unknown): void {
  const sceneData = data as { worldSlug?: string } | undefined;
  worldSlug = sceneData?.worldSlug ?? "lobby";

  currentName = "";
  discriminator = generateDiscriminator();
  blinkOn = true;
  activeCtx = ctx;

  render(ctx);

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
        // Quick start with a random name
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
  activeCtx = null;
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

/** Called by resize handler to immediately re-render at new dimensions. */
export function onResize(): void {
  if (activeCtx) render(activeCtx);
}

function render(ctx: SceneContext): void {
  const COLS = ctx.cols;
  const ROWS = ctx.rows;
  const lines: string[] = [];

  lines.push(`${c.cyan}╔${"═".repeat(COLS - 2)}╗${c.reset}`);

  const topPad = Math.max(2, Math.floor((ROWS - 24) / 3));
  for (let i = 0; i < topPad; i++) {
    lines.push(bLine("", COLS));
  }

  // Warm, social welcome
  const welcome = "Welcome to BS-BBS";
  const welcomePad = Math.max(0, Math.floor((COLS - 2 - welcome.length) / 2));
  lines.push(bLine(`${" ".repeat(welcomePad)}${c.bold}${c.brightCyan}${welcome}${c.reset}`, COLS));
  lines.push(bLine("", COLS));

  // The question — not "registration", just a friendly ask
  const boxW = Math.min(40, COLS - 6); // fit within narrow terminals
  const boxLeft = Math.max(1, Math.floor((COLS - 2 - boxW) / 2));
  const pad = " ".repeat(boxLeft);

  lines.push(bLine(`${pad}${c.cyan}┌${"─".repeat(boxW - 2)}┐${c.reset}`, COLS));
  lines.push(bLine(`${pad}${c.cyan}│${c.reset}${" ".repeat(boxW - 2)}${c.cyan}│${c.reset}`, COLS));

  const question = boxW >= 34 ? "What should people call you?" : "Your name?";
  const qPad = Math.max(0, boxW - 4 - question.length);
  lines.push(bLine(`${pad}${c.cyan}│${c.reset}  ${c.white}${question}${c.reset}${" ".repeat(qPad)}${c.cyan}│${c.reset}`, COLS));

  lines.push(bLine(`${pad}${c.cyan}│${c.reset}${" ".repeat(boxW - 2)}${c.cyan}│${c.reset}`, COLS));

  // Input with blinking cursor
  const cursor = blinkOn ? "█" : " ";
  const inputDisplay = currentName + cursor;
  const inputPadR = Math.max(0, boxW - 6 - inputDisplay.length);
  lines.push(bLine(`${pad}${c.cyan}│${c.reset}  ${c.dim}>${c.reset} ${c.bold}${c.white}${inputDisplay}${c.reset}${" ".repeat(inputPadR)}${c.cyan}│${c.reset}`, COLS));

  lines.push(bLine(`${pad}${c.cyan}│${c.reset}${" ".repeat(boxW - 2)}${c.cyan}│${c.reset}`, COLS));

  // Show the tag preview or a subtle hint
  if (currentName.length > 0) {
    const tag = `You'll be @${currentName}#${discriminator}`;
    const tagPad = Math.max(0, boxW - 4 - tag.length);
    lines.push(bLine(`${pad}${c.cyan}│${c.reset}  ${c.dim}${c.green}${tag}${c.reset}${" ".repeat(tagPad)}${c.cyan}│${c.reset}`, COLS));
  } else {
    const hint = boxW >= 36 ? "letters, numbers, underscores" : "a-z, 0-9, _";
    const hintPad = Math.max(0, boxW - 4 - hint.length);
    lines.push(bLine(`${pad}${c.cyan}│${c.reset}  ${c.dim}${hint}${c.reset}${" ".repeat(hintPad)}${c.cyan}│${c.reset}`, COLS));
  }

  lines.push(bLine(`${pad}${c.cyan}│${c.reset}${" ".repeat(boxW - 2)}${c.cyan}│${c.reset}`, COLS));

  // Subtle actions — not "controls", just affordances
  const enterValid = isValidName(currentName);
  if (enterValid) {
    const go = "press enter ↵";
    const goPad = Math.max(0, boxW - 4 - go.length);
    lines.push(bLine(`${pad}${c.cyan}│${c.reset}  ${c.brightCyan}${go}${c.reset}${" ".repeat(goPad)}${c.cyan}│${c.reset}`, COLS));
  } else {
    lines.push(bLine(`${pad}${c.cyan}│${c.reset}${" ".repeat(boxW - 2)}${c.cyan}│${c.reset}`, COLS));
  }

  const skip = "esc to skip";
  const skipPad = Math.max(0, boxW - 4 - skip.length);
  lines.push(bLine(`${pad}${c.cyan}│${c.reset}  ${c.dim}${skip}${c.reset}${" ".repeat(skipPad)}${c.cyan}│${c.reset}`, COLS));

  lines.push(bLine(`${pad}${c.cyan}│${c.reset}${" ".repeat(boxW - 2)}${c.cyan}│${c.reset}`, COLS));
  lines.push(bLine(`${pad}${c.cyan}└${"─".repeat(boxW - 2)}┘${c.reset}`, COLS));

  // Pad remaining
  while (lines.length < ROWS - 1) {
    lines.push(bLine("", COLS));
  }

  lines.push(`${c.cyan}╚${"═".repeat(COLS - 2)}╝${c.reset}`);

  ctx.writeFrame(hideCursor + "\x1b[H" + lines.join("\n"));
}

function bLine(content: string, cols: number): string {
  const stripped = content.replace(/\x1b\[[0-9;]*m/g, "");
  const pad = cols - 2 - stripped.length;
  return `${c.cyan}║${c.reset}${content}${" ".repeat(Math.max(0, pad))}${c.cyan}║${c.reset}`;
}
