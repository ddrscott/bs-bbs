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
    // Re-render current scene
    if (currentSceneName) {
      navigate(currentSceneName, currentSceneData);
    }
  }, 150);
}

window.addEventListener("resize", handleResize);
// On mobile, visualViewport resize fires when virtual keyboard appears/disappears
window.visualViewport?.addEventListener("resize", () => {
  // Also adjust terminal container to match visual viewport (avoids keyboard overlap)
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
  // Encode as a special key string the world scene can parse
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

/** Check if text input is active (chat mode, name entry, or overlay focused) */
function isTextInputActive(): boolean {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return true;
  if (chatOverlay && chatOverlay.style.display !== "none") return true;
  // Check if the game scene is in chat input mode
  if (worldScene.isTextInput()) return true;
  // Don't intercept on name scene either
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

// ─── Mobile chat overlay ─────────────────────────────────────────────────────
// On mobile, tapping the input area opens a native text input so the virtual
// keyboard appears. Typed text is forwarded to the game as if typed on a
// physical keyboard, and Enter sends the message.

let chatOverlay: HTMLInputElement | null = null;
/** Current overlay mode: "chat" sends all chars + Enter; "name" streams chars live. */
let overlayMode: "chat" | "name" = "chat";

function createChatOverlay(): void {
  if (chatOverlay) return;

  const input = document.createElement("input");
  input.type = "text";
  input.id = "mobile-chat";
  input.placeholder = "Say something...";
  input.autocomplete = "off";
  input.autocapitalize = "off";
  input.spellcheck = false;
  input.enterKeyHint = "send";

  Object.assign(input.style, {
    position: "fixed",
    bottom: "0",
    left: "0",
    width: "100%",
    height: "44px",
    background: "#111",
    color: "#c0c0c0",
    border: "none",
    borderTop: "1px solid #333",
    padding: "0 12px",
    fontSize: "16px", // prevents iOS zoom on focus
    fontFamily: "'Roboto Mono', monospace",
    zIndex: "1000",
    outline: "none",
    display: "none",
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (overlayMode === "name") {
        // Name mode: Enter confirms the name
        inputEmitter.emit("\r");
        input.value = "";
        hideChatOverlay();
      } else {
        const text = input.value.trim();
        if (text) {
          // Send each character then Enter — the game's chat handler expects
          // individual chars followed by \r
          for (const ch of text) {
            inputEmitter.emit(ch);
          }
          inputEmitter.emit("\r");
        }
        input.value = "";
        hideChatOverlay();
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      input.value = "";
      inputEmitter.emit("\x1b"); // escape to cancel
      hideChatOverlay();
    }
  });

  // In name mode, stream characters live so the name screen renders them
  input.addEventListener("input", () => {
    if (overlayMode !== "name") return;
    // The name screen builds its own `currentName` from individual char events.
    // We need to diff what changed. Simplest: clear game-side name and replay.
    // Send a clear (many backspaces) then the current value.
    // But that's hacky. Instead, track what the game has vs what the input has.
    syncNameInput(input.value);
  });

  // Prevent touch events on the input from being captured by the touch controller
  input.addEventListener("touchstart", (e) => e.stopPropagation());
  input.addEventListener("touchmove", (e) => e.stopPropagation());
  input.addEventListener("touchend", (e) => e.stopPropagation());

  document.body.appendChild(input);
  chatOverlay = input;
}

/** Track what the game-side name handler has received so we can diff. */
let lastSyncedName = "";

function syncNameInput(currentValue: string): void {
  // Delete chars that were removed
  while (lastSyncedName.length > currentValue.length) {
    inputEmitter.emit("\x7f"); // backspace
    lastSyncedName = lastSyncedName.slice(0, -1);
  }
  // Add chars that were added
  while (lastSyncedName.length < currentValue.length) {
    const nextChar = currentValue[lastSyncedName.length]!;
    inputEmitter.emit(nextChar);
    lastSyncedName += nextChar;
  }
  // Handle mid-string edits (user moved cursor): clear and replay
  if (lastSyncedName !== currentValue) {
    // Clear all
    for (let i = 0; i < lastSyncedName.length; i++) {
      inputEmitter.emit("\x7f");
    }
    // Replay
    for (const ch of currentValue) {
      inputEmitter.emit(ch);
    }
    lastSyncedName = currentValue;
  }
}

function showChatOverlay(mode: "chat" | "name" = "chat"): void {
  if (!chatOverlay) createChatOverlay();
  if (!chatOverlay) return;
  overlayMode = mode;
  if (mode === "name") {
    chatOverlay.placeholder = "Your name...";
    chatOverlay.enterKeyHint = "done";
    chatOverlay.maxLength = 16;
    chatOverlay.pattern = "[a-zA-Z0-9_]+";
    lastSyncedName = "";
  } else {
    chatOverlay.placeholder = "Say something...";
    chatOverlay.enterKeyHint = "send";
    chatOverlay.maxLength = 500;
    chatOverlay.pattern = "";
  }
  chatOverlay.value = "";
  chatOverlay.style.display = "block";
  chatOverlay.focus();
}

function hideChatOverlay(): void {
  if (!chatOverlay) return;
  chatOverlay.style.display = "none";
  chatOverlay.blur();
  term.focus();
}

// ─── Mobile chat button ──────────────────────────────────────────────────────
// A floating "chat" button on mobile that opens the chat overlay

function createMobileChatButton(): void {
  if (!isMobile) return;

  const btn = document.createElement("button");
  btn.id = "mobile-chat-btn";
  btn.textContent = "💬";
  btn.setAttribute("aria-label", "Open chat");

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
    // Enter chat mode in-game, then show the overlay for typing
    inputEmitter.emit("/");
    showChatOverlay("chat");
  });

  // Prevent touch from propagating to game touch controller
  btn.addEventListener("touchstart", (e) => e.stopPropagation());
  btn.addEventListener("touchend", (e) => e.stopPropagation());

  document.body.appendChild(btn);
}

createChatOverlay();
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
  hideChatOverlay();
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

  // On mobile, auto-show the text input for the name scene
  if (isMobile && scene === "name") {
    // Small delay to let the scene render first
    setTimeout(() => showChatOverlay("name"), 300);
  }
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

// Re-focus on click (but not if mobile chat input is active)
document.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  if (target.id === "mobile-chat" || target.id === "mobile-chat-btn") return;
  term.focus();
});
document.addEventListener("touchstart", (e) => {
  const target = e.target as HTMLElement;
  if (target.id === "mobile-chat" || target.id === "mobile-chat-btn") return;
  term.focus();
});
