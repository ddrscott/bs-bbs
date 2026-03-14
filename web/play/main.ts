import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";

import type { SceneContext, InputEmitter } from "../../src/types.js";
import { COLS, ROWS } from "../../src/types.js";

import * as titleScene from "../../src/scenes/title.js";
import * as helpScene from "../../src/scenes/help.js";
import * as worldScene from "../../src/scenes/world.js";

// ─── Terminal setup ───────────────────────────────────────────────────────────

const term = new Terminal({
  cursorBlink: false,
  cursorStyle: "block",
  customGlyphs: true,
  rescaleOverlappingGlyphs: true,
  fontFamily: "'Roboto Mono', 'IBM Plex Mono', 'Fira Code', 'Menlo', monospace",
  fontSize: computeFontSize(),
  cols: COLS,
  rows: ROWS,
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

const fitAddon = new FitAddon();
term.loadAddon(fitAddon);
term.open(document.getElementById("terminal")!);

function computeFontSize(): number {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const charWidthRatio = 0.6;
  const charHeightRatio = 1.2;
  const fontByWidth = vw / (COLS * charWidthRatio);
  const fontByHeight = vh / (ROWS * charHeightRatio);
  return Math.max(4, Math.floor(Math.min(fontByWidth, fontByHeight)));
}

// Resize handler
let resizeTimer: number | null = null;
function handleResize() {
  if (resizeTimer) clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    const fontSize = computeFontSize();
    term.options.fontSize = fontSize;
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
  cols: COLS,
  rows: ROWS,
};

// ─── Start ────────────────────────────────────────────────────────────────────

navigate("title");
term.focus();

// Re-focus on click
document.addEventListener("click", () => term.focus());
document.addEventListener("touchstart", () => term.focus());
