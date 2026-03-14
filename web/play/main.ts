import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";

import type { SceneContext, InputEmitter, LayoutConfig } from "../../src/types.js";
import { computeTerminalSize, computeLayout } from "../../src/types.js";

import * as titleScene from "../../src/scenes/title.js";
import * as helpScene from "../../src/scenes/help.js";
import * as nameScene from "../../src/scenes/name.js";
import * as worldScene from "../../src/scenes/world.js";

// ─── Font & layout configuration ─────────────────────────────────────────────

const BASE_FONT_SIZE = 14; // Readable baseline font size (px)

function computeSize(): { cols: number; rows: number; fontSize: number } {
  const fontSize = BASE_FONT_SIZE;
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

let currentLayout: LayoutConfig = computeLayout(initialSize.cols, initialSize.rows);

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
    currentLayout = computeLayout(cols, rows);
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

// Re-focus on click
document.addEventListener("click", () => term.focus());
document.addEventListener("touchstart", () => term.focus());
