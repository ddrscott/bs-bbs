// ─── BS-BBS Browser Entry Point (Phaser 3) ──────────────────────────────────
// Bootstraps the Phaser game engine with ASCII-aesthetic rendering.
// Chat overlay and status bar are HTML elements on top of the canvas.

import Phaser from "phaser";
import { WorldScene } from "../../src/scenes/phaser/world-scene.js";
import { createChatOverlay } from "./chat-overlay.js";
import { createStatusBar } from "./status-bar.js";
import {
  loadIdentity,
  saveIdentity,
  randomColor,
  generateDiscriminator,
  generateRandomName,
  type PlayerIdentity,
} from "../../src/identity.js";

// ─── Mobile detection ────────────────────────────────────────────────────────

const isMobile = /Android|iPhone|iPad|iPod|webOS/i.test(navigator.userAgent)
  || (navigator.maxTouchPoints > 0 && window.innerWidth < 1024);

// ─── Container setup ─────────────────────────────────────────────────────────

const gameContainer = document.getElementById("game-container")!;

// ─── HTML overlays ───────────────────────────────────────────────────────────

const chatOverlay = createChatOverlay(gameContainer);
const statusBar = createStatusBar(gameContainer);

// ─── World slug extraction ───────────────────────────────────────────────────

function getWorldSlug(): string {
  const path = window.location.pathname;
  const match = path.match(/^\/w\/([a-z0-9][a-z0-9-]{1,30}[a-z0-9])$/);
  if (match) return match[1]!;
  return "lobby";
}

// ─── Name scene (HTML-only, no Phaser needed) ────────────────────────────────

function showNameScene(worldSlug: string): void {
  // Import and use the name scene logic as HTML overlay
  const overlay = document.createElement("div");
  overlay.id = "name-overlay";
  overlay.innerHTML = `
    <div class="name-box">
      <h2>Welcome to BS-BBS</h2>
      <p>What should people call you?</p>
      <input id="name-input" type="text" maxlength="16" pattern="[a-zA-Z0-9_]+"
             autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"
             placeholder="your_name" />
      <p id="name-preview" class="dim"></p>
      <p class="hint">press enter to join</p>
      <p class="hint dim">esc for a random name</p>
    </div>
  `;
  gameContainer.appendChild(overlay);

  const input = overlay.querySelector("#name-input") as HTMLInputElement;
  const preview = overlay.querySelector("#name-preview") as HTMLParagraphElement;

  // Generate discriminator
  const discriminator = String(Math.floor(Math.random() * 10000)).padStart(4, "0");

  input.addEventListener("input", () => {
    // Filter to valid chars
    input.value = input.value.replace(/[^a-zA-Z0-9_]/g, "");
    if (input.value.length >= 2) {
      preview.textContent = `You'll be @${input.value}#${discriminator}`;
    } else {
      preview.textContent = "letters, numbers, underscores (2-16 chars)";
    }
  });

  function confirm(name: string): void {
    const identity: PlayerIdentity = {
      name,
      discriminator: generateDiscriminator(),
      id: crypto.randomUUID(),
      color: randomColor(),
    };
    saveIdentity(identity);
    overlay.remove();
    startGame(identity, worldSlug);
  }

  input.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter" && input.value.length >= 2 && /^[a-zA-Z0-9_]+$/.test(input.value)) {
      confirm(input.value);
    }
    if (e.key === "Escape") {
      confirm(generateRandomName());
    }
  });

  // Auto-focus
  setTimeout(() => input.focus(), 100);
}

// ─── Phaser Game ─────────────────────────────────────────────────────────────

let game: Phaser.Game | null = null;

function startGame(identity: ReturnType<typeof loadIdentity>, worldSlug: string): void {
  if (!identity) return;

  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent: "game-container",
    backgroundColor: "#0a0a0a",
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    input: {
      keyboard: true,
      touch: true,
    },
    scene: [],
    render: {
      antialias: false,
      roundPixels: false,
    },
  };

  game = new Phaser.Game(config);

  // Add the world scene and start it with data
  game.scene.add("world", WorldScene, true, {
    identity,
    worldSlug,
    chatOverlay,
    statusBar,
  });

  // Listen for scene navigation events
  game.events.on("navigate", (scene: string) => {
    // For now, help is a simple overlay
    if (scene === "help") {
      showHelpOverlay();
    }
  });
}

// ─── Help overlay (simple HTML) ──────────────────────────────────────────────

function showHelpOverlay(): void {
  // Check if already showing
  if (document.getElementById("help-overlay")) return;

  const overlay = document.createElement("div");
  overlay.id = "help-overlay";
  overlay.innerHTML = `
    <div class="help-box">
      <h2>Getting Around</h2>
      <p><kbd>W A S D</kbd> or <kbd>arrow keys</kbd> to walk</p>
      <p><kbd>E</kbd> to interact with things nearby</p>
      <p><kbd>< ></kbd> stairs up/down inside buildings</p>
      <h2>Talking to People</h2>
      <p><kbd>/</kbd> or <kbd>Tab</kbd> to start typing a message</p>
      <p><kbd>Enter</kbd> to send, <kbd>Esc</kbd> to cancel</p>
      <p>Walk up to someone to see what they're saying.</p>
      <h2>The World</h2>
      <p><kbd>M</kbd> toggles the minimap</p>
      <p>Scroll wheel or pinch to zoom</p>
      <p class="dim">press any key to go back</p>
    </div>
  `;

  gameContainer.appendChild(overlay);

  const dismiss = () => {
    overlay.remove();
    document.removeEventListener("keydown", dismiss);
  };
  // Wait a tick to avoid the same Esc key dismissing it
  setTimeout(() => document.addEventListener("keydown", dismiss), 100);
}

// ─── Start ───────────────────────────────────────────────────────────────────

const worldSlug = getWorldSlug();
const existingIdentity = loadIdentity();

if (existingIdentity) {
  startGame(existingIdentity, worldSlug);
} else {
  showNameScene(worldSlug);
}
