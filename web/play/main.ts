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
    // Update layout
    currentLayout = computeLayout(cols, rows, isMobile);
    ctx.cols = cols;
    ctx.rows = rows;
    ctx.layout = currentLayout;
    // Re-render current scene with new layout
    if (currentSceneName) {
      navigate(currentSceneName, currentSceneData);
    }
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
  });
}

// Always init touch — works on tablets and touch-enabled laptops too
initTouch();

// ─── Mobile chat history button ──────────────────────────────────────────────
// A floating button on mobile that toggles between game view and chat history.

function createMobileChatButton(): void {
  if (!isMobile) return;

  const btn = document.createElement("button");
  btn.id = "mobile-chat-btn";
  btn.textContent = "...";
  btn.setAttribute("aria-label", "Toggle chat history");

  Object.assign(btn.style, {
    position: "fixed",
    bottom: "12px",
    right: "12px",
    width: "48px",
    height: "48px",
    borderRadius: "50%",
    background: "#1a1a2e",
    border: "2px solid #33ffff",
    color: "#33ffff",
    fontSize: "20px",
    lineHeight: "1",
    cursor: "pointer",
    zIndex: "999",
    touchAction: "manipulation",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "0",
  });

  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    worldScene.toggleChatHistory();
  });

  // Prevent touch from propagating to game touch controller
  btn.addEventListener("touchstart", (e) => e.stopPropagation());
  btn.addEventListener("touchend", (e) => e.stopPropagation());

  // Keep button above the virtual keyboard
  function repositionBtn() {
    const vp = window.visualViewport;
    if (vp) {
      const bottomOffset = window.innerHeight - vp.height - vp.offsetTop;
      btn.style.bottom = `${Math.max(12, bottomOffset + 12)}px`;
    }
  }
  window.visualViewport?.addEventListener("resize", repositionBtn);
  window.visualViewport?.addEventListener("scroll", repositionBtn);

  document.body.appendChild(btn);
}

createMobileChatButton();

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

term.focus();

// Re-focus terminal on click/touch (xterm's textarea handles keyboard input)
document.addEventListener("click", () => term.focus());
document.addEventListener("touchstart", (e) => {
  const target = e.target as HTMLElement;
  if (target.id === "mobile-chat-btn") return;
  term.focus();
});
