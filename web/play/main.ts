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
  const { cols, rows } = computeTerminalSize(window.innerWidth, window.innerHeight, fontSize);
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
window.visualViewport?.addEventListener("resize", handleResize);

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
    } else if (e.key === "Escape") {
      e.preventDefault();
      input.value = "";
      inputEmitter.emit("\x1b"); // escape to cancel chat
      hideChatOverlay();
    }
  });

  // Prevent touch events on the input from being captured by the touch controller
  input.addEventListener("touchstart", (e) => e.stopPropagation());
  input.addEventListener("touchmove", (e) => e.stopPropagation());
  input.addEventListener("touchend", (e) => e.stopPropagation());

  document.body.appendChild(input);
  chatOverlay = input;
}

function showChatOverlay(): void {
  if (!chatOverlay) createChatOverlay();
  if (!chatOverlay) return;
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
    showChatOverlay();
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
