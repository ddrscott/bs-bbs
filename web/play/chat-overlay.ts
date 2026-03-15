// ─── Chat Overlay ────────────────────────────────────────────────────────────
// HTML overlay for chat log and text input. Sits on top of the Phaser canvas.
// Uses real DOM <input> for mobile keyboard support.

import type { ChatMessage, InputMode } from "../../src/types.js";
import type { ChatOverlayAPI } from "../../src/scenes/phaser/world-scene.js";
import { DEFAULT_FG } from "../../src/colors.js";

function hexToCSS(hex: number): string {
  return "#" + hex.toString(16).padStart(6, "0");
}

export function createChatOverlay(container: HTMLElement): ChatOverlayAPI {
  // ── Build DOM structure ──
  const overlay = document.createElement("div");
  overlay.id = "chat-overlay";
  overlay.innerHTML = `
    <div id="chat-log"></div>
    <div id="chat-input-bar">
      <span id="chat-prompt">/ to chat</span>
      <input id="chat-input" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" />
    </div>
  `;
  container.appendChild(overlay);

  const chatLog = overlay.querySelector("#chat-log") as HTMLDivElement;
  const chatInput = overlay.querySelector("#chat-input") as HTMLInputElement;
  const chatPrompt = overlay.querySelector("#chat-prompt") as HTMLSpanElement;

  // ── API ──
  return {
    addMessage(msg: ChatMessage): void {
      const el = document.createElement("div");
      el.className = "chat-msg";

      const time = new Date(msg.timestamp).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        hour12: false,
      });

      let nameColor = hexToCSS(DEFAULT_FG);
      if (msg.type === "system") {
        nameColor = "#ffff33";
      }

      const header = document.createElement("div");
      header.className = "chat-header";

      if (msg.type === "system") {
        header.innerHTML = `<span style="color:${nameColor}">system</span><span class="chat-time">${time}</span>`;
      } else {
        header.innerHTML = `<span style="color:${nameColor}">${escapeHtml(msg.playerName)}</span><span class="chat-time">${time}</span>`;
      }

      const body = document.createElement("div");
      body.className = "chat-body";
      body.textContent = msg.text;

      el.appendChild(header);
      el.appendChild(body);
      chatLog.appendChild(el);

      // Auto-scroll
      chatLog.scrollTop = chatLog.scrollHeight;

      // Keep max 200 messages in DOM
      while (chatLog.children.length > 200) {
        chatLog.removeChild(chatLog.firstChild!);
      }
    },

    setInputMode(mode: InputMode, text?: string): void {
      if (mode === "chat") {
        chatPrompt.style.display = "none";
        chatInput.style.display = "block";
        if (text !== undefined) chatInput.value = text;
        chatInput.focus();
      } else {
        chatPrompt.style.display = "block";
        chatInput.style.display = "none";
        chatInput.value = "";
        chatInput.blur();
      }
    },

    show(): void {
      overlay.style.display = "flex";
    },

    hide(): void {
      overlay.style.display = "none";
    },
  };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
