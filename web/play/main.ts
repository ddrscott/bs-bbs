import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";

import type { SceneContext, InputEmitter, LayoutConfig } from "../../src/types.js";
import { computeTerminalSize, computeLayout } from "../../src/types.js";

import * as titleScene from "../../src/scenes/title.js";
import * as helpScene from "../../src/scenes/help.js";
import * as nameScene from "../../src/scenes/name.js";
import * as worldScene from "../../src/scenes/world.js";
import { createTouchController } from "./touch.js";

// ─── Mobile detection ────────────────────────────────────────────────────────

const isMobile = /Android|iPhone|iPad|iPod|webOS/i.test(navigator.userAgent)
  || (navigator.maxTouchPoints > 0 && window.innerWidth < 1024);

// ─── Font & layout configuration ─────────────────────────────────────────────

/** Read the browser's root font size (user-controlled via browser settings). */
function getBrowserBaseFontSize(): number {
  const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
  // On mobile, scale down to 70% of the browser base for more columns
  return isMobile ? Math.round(rootFontSize * 0.7) : rootFontSize;
}

const FONT_MIN = 6;
const FONT_MAX = 32;
/** Cumulative pinch-zoom delta on top of the browser base font size. */
let zoomDelta = 0;

function currentFontSize(): number {
  return Math.max(FONT_MIN, Math.min(FONT_MAX, getBrowserBaseFontSize() + zoomDelta));
}

function computeSize(): { cols: number; rows: number; fontSize: number } {
  const fontSize = currentFontSize();
  // Use visualViewport when available — it accounts for virtual keyboard on mobile
  const vpWidth = window.visualViewport?.width ?? window.innerWidth;
  const vpHeight = window.visualViewport?.height ?? window.innerHeight;
  const { cols, rows } = computeTerminalSize(vpWidth, vpHeight, fontSize);
  return { cols, rows, fontSize };
}

// ─── Terminal setup ───────────────────────────────────────────────────────────

const initialSize = computeSize();

const term = new Terminal({
  cursorBlink: false,
  cursorStyle: "block",
  customGlyphs: true,
  rescaleOverlappingGlyphs: true,
  fontFamily: "'Roboto Mono', 'IBM Plex Mono', 'Fira Code', 'Menlo', monospace",
  fontSize: initialSize.fontSize,
  cols: initialSize.cols,
  rows: initialSize.rows,
  theme: {
    background: "#0a0a0a",
    foreground: "#c0c0c0",
    cursor: "#00ffff",
    cursorAccent: "#0a0a0a",
    black: "#0a0a0a",
    red: "#ff3333",
    green: "#33ff33",
    yellow: "#ffff33",
    blue: "#3333ff",
    magenta: "#ff33ff",
    cyan: "#33ffff",
    white: "#c0c0c0",
    brightBlack: "#666666",
    brightRed: "#ff6666",
    brightGreen: "#66ff66",
    brightYellow: "#ffff66",
    brightBlue: "#6666ff",
    brightMagenta: "#ff66ff",
    brightCyan: "#66ffff",
    brightWhite: "#ffffff",
  },
  allowTransparency: false,
  scrollback: 0,
  convertEol: true,
});

let currentLayout: LayoutConfig = computeLayout(initialSize.cols, initialSize.rows, isMobile);

const fitAddon = new FitAddon();
term.loadAddon(fitAddon);

// Set initial container height from visualViewport (100vh is too tall on mobile browsers)
if (isMobile && window.visualViewport) {
  const termEl = document.getElementById("terminal");
  if (termEl) termEl.style.height = `${window.visualViewport.height}px`;
}

term.open(document.getElementById("terminal")!);

// Resize handler: recompute cols/rows from window size, resize terminal
let resizeTimer: number | null = null;
function handleResize() {
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    const { cols, rows, fontSize } = computeSize();
    // Update terminal dimensions
    term.options.fontSize = fontSize;
    term.resize(cols, rows);
    // Update layout — the game loop reads ctx.layout each tick, so no
    // need to re-navigate (which would destroy game state and reset position)
    currentLayout = computeLayout(cols, rows, isMobile);
    ctx.cols = cols;
    ctx.rows = rows;
    ctx.layout = currentLayout;
    // Trigger immediate re-render for scenes without a fast game loop
    if (currentSceneName === "name") nameScene.onResize();
  }, 150);
}

window.addEventListener("resize", handleResize);
// On mobile, visualViewport resize fires when virtual keyboard appears/disappears
window.visualViewport?.addEventListener("resize", () => {
  // Adjust terminal container to match visual viewport (avoids keyboard overlap)
  const termEl = document.getElementById("terminal");
  if (termEl && window.visualViewport) {
    termEl.style.height = `${window.visualViewport.height}px`;
  }
  handleResize();
});

// ─── Input emitter ────────────────────────────────────────────────────────────

type DataListener = (key: string) => void;

class WebInputEmitter implements InputEmitter {
  private listeners: DataListener[] = [];

  on(_event: "data", listener: DataListener): void {
    this.listeners.push(listener);
  }

  removeListener(_event: "data", listener: DataListener): void {
    this.listeners = this.listeners.filter((l) => l !== listener);
  }

  emit(data: string): void {
    const current = [...this.listeners];
    for (const listener of current) {
      listener(data);
    }
  }
}

const inputEmitter = new WebInputEmitter();
term.onData((data) => {
  inputEmitter.emit(data);
  // On mobile, dismiss keyboard when not in a text input context
  if (isMobile && !isTextInputActive()) {
    term.blur();
  }
});

// ─── Keyboard held-key tracking for diagonal movement ────────────────────────

const heldKeys = new Set<string>();
const MOVE_KEYS = new Set(["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"]);
const MOVE_TICK_MS = 100; // movement repeat rate
let moveTickTimer: ReturnType<typeof setInterval> | null = null;

function heldDirection(): { dx: number; dy: number } {
  let dx = 0, dy = 0;
  if (heldKeys.has("w") || heldKeys.has("arrowup")) dy -= 1;
  if (heldKeys.has("s") || heldKeys.has("arrowdown")) dy += 1;
  if (heldKeys.has("a") || heldKeys.has("arrowleft")) dx -= 1;
  if (heldKeys.has("d") || heldKeys.has("arrowright")) dx += 1;
  return { dx, dy };
}

function emitMovement(): void {
  const { dx, dy } = heldDirection();
  if (dx === 0 && dy === 0) return;
  // Diagonal keys: q=up-left, x=up-right, z=down-left, c=down-right
  if (dx === -1 && dy === -1) { inputEmitter.emit("q"); return; }
  if (dx === 1 && dy === -1) { inputEmitter.emit("x"); return; }
  if (dx === -1 && dy === 1) { inputEmitter.emit("z"); return; }
  if (dx === 1 && dy === 1) { inputEmitter.emit("c"); return; }
  // Cardinal
  if (dy === -1) { inputEmitter.emit("\x1b[A"); return; }
  if (dy === 1) { inputEmitter.emit("\x1b[B"); return; }
  if (dx === -1) { inputEmitter.emit("\x1b[D"); return; }
  if (dx === 1) { inputEmitter.emit("\x1b[C"); return; }
}

function startMoveLoop(): void {
  if (moveTickTimer) return;
  emitMovement(); // immediate first step
  moveTickTimer = setInterval(emitMovement, MOVE_TICK_MS);
}

function stopMoveLoop(): void {
  if (moveTickTimer) {
    clearInterval(moveTickTimer);
    moveTickTimer = null;
  }
}

/** Check if text input is active (chat mode or name scene) */
function isTextInputActive(): boolean {
  if (worldScene.isTextInput()) return true;
  if (currentSceneName === "name") return true;
  return false;
}

document.addEventListener("keydown", (e) => {
  const key = e.key.toLowerCase();
  if (!MOVE_KEYS.has(key)) return;
  // Don't intercept movement keys when typing text
  if (isTextInputActive()) return;
  if (heldKeys.has(key)) return; // already tracked

  heldKeys.add(key);
  // Suppress xterm.js handling for movement keys — we handle them via the held-key loop
  e.preventDefault();
  e.stopPropagation();
  startMoveLoop();
}, true); // capture phase to intercept before xterm

document.addEventListener("keyup", (e) => {
  const key = e.key.toLowerCase();
  if (!MOVE_KEYS.has(key)) return;
  heldKeys.delete(key);
  if (heldKeys.size === 0 || !Array.from(heldKeys).some(k => MOVE_KEYS.has(k))) {
    stopMoveLoop();
  }
});

// Clear held keys on blur (user switches tabs/windows)
window.addEventListener("blur", () => {
  heldKeys.clear();
  stopMoveLoop();
});

// ─── Touch controls (mobile) ─────────────────────────────────────────────────

/** Convert screen coordinates to terminal row/col */
function screenToTermCell(screenX: number, screenY: number): { col: number; row: number } | null {
  const termEl = document.getElementById("terminal");
  if (!termEl) return null;
  const rect = termEl.getBoundingClientRect();
  const fontSize = currentFontSize();
  const charW = fontSize * 0.6;
  const charH = fontSize * 1.2;
  const col = Math.floor((screenX - rect.left) / charW);
  const row = Math.floor((screenY - rect.top) / charH);
  return { col, row };
}

function initTouch(): void {
  const el = document.getElementById("terminal")!;

  createTouchController({
    element: el,
    onInput(key: string) {
      inputEmitter.emit(key);
    },
    onZoom(delta: number) {
      zoomDelta += delta;
      handleResize();
    },
    onTap(screenX: number, screenY: number): boolean {
      if (!isMobile) return false;

      // Name scene: tap anywhere focuses terminal to show keyboard
      if (currentSceneName === "name") {
        term.focus();
        return true;
      }

      if (currentSceneName !== "world") return false;

      const cell = screenToTermCell(screenX, screenY);
      if (!cell) return false;

      const layout = currentLayout;
      const lastRow = layout.rows - 1; // bottom border
      const inputRow = lastRow - 1;    // input line
      const dividerRow = inputRow - 1;  // input divider

      // Tap on input line or divider → enter chat mode
      if (cell.row === inputRow || cell.row === dividerRow) {
        // Right side: [+] button → toggle chat history
        if (cell.col >= layout.cols - 5) {
          worldScene.toggleChatHistory();
          return true;
        }
        // Left side: enter chat mode
        inputEmitter.emit("/");
        term.focus();
        return true;
      }

      // Tap on player avatar (@ glyph area) → enter chat mode
      // The player is rendered near the viewport center
      const vpStartRow = 3; // top border + status + divider
      const playerScreenRow = vpStartRow + Math.floor(layout.viewportH / 2);
      const playerScreenCol = 1 + Math.floor(layout.viewportW / 2); // +1 for left border
      if (cell.row === playerScreenRow && cell.col >= playerScreenCol && cell.col <= playerScreenCol + 1) {
        inputEmitter.emit("/");
        term.focus();
        return true;
      }

      return false;
    },
  });
}

// Always init touch — works on tablets and touch-enabled laptops too
initTouch();

// ─── Scene system ─────────────────────────────────────────────────────────────

const scenes: Record<string, { enter: (ctx: SceneContext, data?: unknown) => void; exit: (ctx: SceneContext) => void }> = {
  title: titleScene,
  help: helpScene,
  name: nameScene,
  world: worldScene,
};

let currentScene: { exit: (ctx: SceneContext) => void } | null = null;
let currentSceneName: string | null = null;
let currentSceneData: unknown = undefined;

function writeFrame(data: string): void {
  term.write(data);
}

function navigate(scene: string, data?: unknown): void {
  currentScene?.exit(ctx);
  currentSceneName = scene;
  currentSceneData = data;
  writeFrame("\x1b[2J\x1b[H");
  const target = scenes[scene];
  if (!target) {
    console.error(`Unknown scene: ${scene}`);
    return;
  }
  currentScene = target;
  target.enter(ctx, data);
}

function cleanup(): void {
  writeFrame("\x1b[?25h");
}

function exit(): void {
  cleanup();
  navigate("title");
}

const ctx: SceneContext = {
  writeFrame,
  stdin: inputEmitter,
  navigate,
  cleanup,
  exit,
  cols: initialSize.cols,
  rows: initialSize.rows,
  layout: currentLayout,
};

// ─── World slug extraction ────────────────────────────────────────────────────

function getWorldSlug(): string {
  const path = window.location.pathname;
  const match = path.match(/^\/w\/([a-z0-9][a-z0-9-]{1,30}[a-z0-9])$/);
  if (match) return match[1]!;
  return "lobby";
}

// ─── Start — skip title, go straight to name or world ─────────────────────────

import { loadIdentity } from "../../src/identity.js";

const worldSlug = getWorldSlug();

const existingIdentity = loadIdentity();
if (existingIdentity) {
  // Returning user — straight into the world
  navigate("world", { identity: existingIdentity, worldSlug });
} else {
  // First time — pick a name
  navigate("name", { worldSlug });
}

if (!isMobile) {
  // Desktop: always keep terminal focused for keyboard input
  term.focus();
  document.addEventListener("click", () => term.focus());
}
// Mobile: don't auto-focus — keyboard should only appear when entering chat mode
