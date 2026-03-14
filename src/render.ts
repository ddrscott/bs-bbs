import type { GameState, ChatMessage, PlayerState, LayoutConfig } from "./types.js";
import { CHUNK_SIZE, DEFAULT_LAYOUT } from "./types.js";
import { getBiome, getBuildingName } from "./world/chunk.js";
import { getNearbyItems, NEARBY_EMOJI } from "./world/nearby.js";

// ─── ANSI helpers ─────────────────────────────────────────────────────────────

export const c = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  white: "\x1b[37m",
  gray: "\x1b[90m",
  brightCyan: "\x1b[96m",
  brightYellow: "\x1b[93m",
  brightGreen: "\x1b[92m",
  brightWhite: "\x1b[97m",
  brightRed: "\x1b[91m",
  bgBlack: "\x1b[40m",
  bgDark: "\x1b[48;5;233m",
};

/** Move cursor to row,col (1-indexed) */
export function moveTo(row: number, col: number): string {
  return `\x1b[${row};${col}H`;
}

/** Clear from cursor to end of line */
export const clearEOL = "\x1b[K";

/** Hide/show cursor */
export const hideCursor = "\x1b[?25l";
export const showCursor = "\x1b[?25h";

// ─── Frame buffer cell ────────────────────────────────────────────────────────

export interface Cell {
  char: string;
  fg: string;
  bg: string;
}

function emptyCell(): Cell {
  return { char: " ", fg: "", bg: "\x1b[40m" };
}

// ─── Frame buffer ─────────────────────────────────────────────────────────────

export function createFrameBuffer(w: number, h: number): Cell[][] {
  const buf: Cell[][] = [];
  for (let y = 0; y < h; y++) {
    const row: Cell[] = [];
    for (let x = 0; x < w; x++) {
      row.push(emptyCell());
    }
    buf.push(row);
  }
  return buf;
}

// ─── Render tile layers into frame buffer ─────────────────────────────────────

export function renderWorldToBuffer(
  buf: Cell[][],
  state: GameState,
  layout: LayoutConfig = DEFAULT_LAYOUT,
): void {
  const { camera, chunks } = state;
  const camX = camera.x;
  const camY = camera.y;
  const { viewportW: VIEWPORT_W, viewportH: VIEWPORT_H } = layout;

  for (let sy = 0; sy < VIEWPORT_H; sy++) {
    for (let sx = 0; sx < VIEWPORT_W; sx++) {
      const wx = camX + sx;
      const wy = camY + sy;

      const cx = Math.floor(wx / CHUNK_SIZE);
      const cy = Math.floor(wy / CHUNK_SIZE);
      const key = `${cx},${cy},${state.player.z}`;
      const chunk = chunks.get(key);

      if (!chunk) {
        // Unloaded chunk - show void
        buf[sy]![sx] = { char: " ", fg: "", bg: "\x1b[40m" };
        continue;
      }

      const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
      const ly = ((wy % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
      const tile = chunk.tiles[ly]?.[lx];

      if (tile) {
        buf[sy]![sx] = { char: tile.glyph, fg: tile.fg, bg: tile.bg };
      }
    }
  }
}

// ─── Render players into buffer ───────────────────────────────────────────────

export function renderPlayersToBuffer(
  buf: Cell[][],
  state: GameState,
  layout: LayoutConfig = DEFAULT_LAYOUT,
): void {
  const { camera, player, remotePlayers } = state;

  // Render remote players
  for (const [, rp] of remotePlayers) {
    if (rp.z !== player.z) continue;
    renderPlayerGlyph(buf, rp, camera, false, layout);
  }

  // Render local player on top
  renderPlayerGlyph(buf, player, camera, true, layout);
}

function renderPlayerGlyph(
  buf: Cell[][],
  p: PlayerState,
  camera: { x: number; y: number },
  isLocal: boolean,
  layout: LayoutConfig = DEFAULT_LAYOUT,
): void {
  const sx = p.worldX - camera.x;
  const sy = p.worldY - camera.y;
  const { viewportW: VIEWPORT_W, viewportH: VIEWPORT_H } = layout;

  if (sx < 0 || sx >= VIEWPORT_W || sy < 0 || sy >= VIEWPORT_H) return;

  // Render inline "@name" on the same row starting at the player's screen position
  const color = isLocal ? "\x1b[1m\x1b[97m" : p.color;
  const label = p.glyph + p.name;
  for (let i = 0; i < label.length; i++) {
    const nx = sx + i;
    if (nx >= 0 && nx < VIEWPORT_W) {
      buf[sy]![nx] = { char: label[i]!, fg: color, bg: i === 0 ? "\x1b[40m" : "" };
    }
  }
}

// ─── Render speech bubbles ────────────────────────────────────────────────────

export function renderBubblesToBuffer(
  buf: Cell[][],
  state: GameState,
  layout: LayoutConfig = DEFAULT_LAYOUT,
): void {
  const { camera, bubbles, tick } = state;
  const { viewportW: VIEWPORT_W, viewportH: VIEWPORT_H } = layout;

  for (const bubble of bubbles) {
    const age = tick - bubble.createdTick;
    if (age > bubble.duration) continue;

    const sx = bubble.worldX - camera.x;
    const sy = bubble.worldY - camera.y;
    if (sx < -30 || sx >= VIEWPORT_W + 30 || sy < -5 || sy >= VIEWPORT_H) continue;

    // Fade effect in last 20 ticks
    const fading = age > bubble.duration - 20;
    const fg = fading ? "\x1b[2m\x1b[37m" : "\x1b[37m";

    // Word wrap at 28 chars
    const maxW = 28;
    const lines = wrapText(bubble.text, maxW);
    const boxW = Math.min(maxW, Math.max(...lines.map(l => l.length))) + 2;
    const boxH = lines.length + 2;
    const boxLeft = sx - Math.floor(boxW / 2);
    const boxTop = sy - 1 - boxH; // above player row

    // Draw bubble box
    drawBubbleBox(buf, boxLeft, boxTop, boxW, boxH, lines, fg, VIEWPORT_W, VIEWPORT_H);

    // Pointer
    const ptrX = sx;
    const ptrY = boxTop + boxH;
    if (ptrY >= 0 && ptrY < VIEWPORT_H && ptrX >= 0 && ptrX < VIEWPORT_W) {
      buf[ptrY]![ptrX] = { char: "▼", fg, bg: "" };
    }
  }
}

function drawBubbleBox(
  buf: Cell[][],
  left: number,
  top: number,
  w: number,
  h: number,
  lines: string[],
  fg: string,
  vpW: number,
  vpH: number,
): void {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const bx = left + x;
      const by = top + y;
      if (bx < 0 || bx >= vpW || by < 0 || by >= vpH) continue;

      let ch = " ";
      if (y === 0 && x === 0) ch = "┌";
      else if (y === 0 && x === w - 1) ch = "┐";
      else if (y === h - 1 && x === 0) ch = "└";
      else if (y === h - 1 && x === w - 1) ch = "┘";
      else if (y === 0 || y === h - 1) ch = "─";
      else if (x === 0 || x === w - 1) ch = "│";
      else {
        const lineIdx = y - 1;
        const charIdx = x - 1;
        const line = lines[lineIdx];
        ch = line && charIdx < line.length ? line[charIdx]! : " ";
      }

      buf[by]![bx] = { char: ch, fg, bg: "\x1b[48;5;234m" };
    }
  }
}

function wrapText(text: string, maxW: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    if (line.length + word.length + (line ? 1 : 0) > maxW) {
      if (line) lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [""];
}

// ─── Render minimap ───────────────────────────────────────────────────────────

export function renderMinimapToBuffer(
  buf: Cell[][],
  state: GameState,
  layout: LayoutConfig = DEFAULT_LAYOUT,
): void {
  if (!state.showMinimap) return;
  const { viewportW: VIEWPORT_W, viewportH: VIEWPORT_H } = layout;

  // Scale minimap to ~30% of viewport, portrait on mobile, landscape on desktop
  const mmW = Math.min(24, Math.max(8, Math.floor(VIEWPORT_W * 0.3)));
  const isPortrait = VIEWPORT_H > VIEWPORT_W;
  const mmH = isPortrait
    ? Math.min(20, Math.max(8, Math.floor(VIEWPORT_H * 0.3)))
    : Math.min(12, Math.max(6, Math.floor(mmW / 2)));
  const mmX = VIEWPORT_W - mmW - 1;
  const mmY = 1;

  // Player's chunk coordinates (center of minimap)
  const playerCx = Math.floor(state.player.worldX / CHUNK_SIZE);
  const playerCy = Math.floor(state.player.worldY / CHUNK_SIZE);

  // Inner area dimensions (excluding border)
  const innerW = mmW - 2;
  const innerH = mmH - 2;

  // Draw border and content
  for (let y = 0; y < mmH; y++) {
    for (let x = 0; x < mmW; x++) {
      const bx = mmX + x;
      const by = mmY + y;
      if (bx < 0 || bx >= VIEWPORT_W || by < 0 || by >= VIEWPORT_H) continue;

      if (y === 0 || y === mmH - 1 || x === 0 || x === mmW - 1) {
        // Border
        let borderCh = "│";
        if (y === 0 && x === 0) borderCh = "┌";
        else if (y === 0 && x === mmW - 1) borderCh = "┐";
        else if (y === mmH - 1 && x === 0) borderCh = "└";
        else if (y === mmH - 1 && x === mmW - 1) borderCh = "┘";
        else if (y === 0 || y === mmH - 1) borderCh = "─";
        buf[by]![bx] = { char: borderCh, fg: "\x1b[2m\x1b[36m", bg: "\x1b[48;5;232m" };
      } else {
        // Each inner cell = one chunk, centered on player's chunk
        const ix = x - 1; // inner x (0-based)
        const iy = y - 1; // inner y (0-based)
        const cx = playerCx + ix - Math.floor(innerW / 2);
        const cy = playerCy + iy - Math.floor(innerH / 2);

        const biome = getBiome(cx, cy);
        let ch = " ";
        let fg = "\x1b[2m\x1b[90m";

        switch (biome) {
          case "building":
            ch = "█";
            fg = "\x1b[2m\x1b[37m";
            break;
          case "street":
            ch = " ";
            fg = "\x1b[2m\x1b[90m";
            break;
          case "park":
            ch = "░";
            fg = "\x1b[32m";
            break;
          case "plaza":
            ch = "◊";
            fg = "\x1b[33m";
            break;
        }

        // Show player position (current chunk)
        if (cx === playerCx && cy === playerCy) {
          ch = "@";
          fg = "\x1b[1m\x1b[97m";
        }

        // Show other players
        for (const [, rp] of state.remotePlayers) {
          if (rp.z !== state.player.z) continue;
          const rpCx = Math.floor(rp.worldX / CHUNK_SIZE);
          const rpCy = Math.floor(rp.worldY / CHUNK_SIZE);
          if (rpCx === cx && rpCy === cy && !(cx === playerCx && cy === playerCy)) {
            ch = "·";
            fg = "\x1b[1m\x1b[92m";
          }
        }

        buf[by]![bx] = { char: ch, fg, bg: "\x1b[48;5;232m" };
      }
    }
  }
}

// ─── Serialize frame buffer to ANSI string ────────────────────────────────────

function serializeRow(row: Cell[]): string {
  let out = "";
  let lastFg = "";
  let lastBg = "";

  for (const cell of row) {
    if (cell.fg !== lastFg || cell.bg !== lastBg) {
      out += c.reset;
      if (cell.bg) out += cell.bg;
      if (cell.fg) out += cell.fg;
      lastFg = cell.fg;
      lastBg = cell.bg;
    }
    out += cell.char;
  }
  out += c.reset;
  return out;
}

// ─── Full frame render ────────────────────────────────────────────────────────

export function renderFrame(state: GameState, layout: LayoutConfig = DEFAULT_LAYOUT): string {
  const { cols: COLS, viewportW: VIEWPORT_W, viewportH: VIEWPORT_H, chatLines: CHAT_LINES } = layout;
  const lines: string[] = [];

  // ── Top border ──
  lines.push(`${c.cyan}╔${"═".repeat(COLS - 2)}╗${c.reset}`);

  // ── Status bar ──
  const playerCx = Math.floor(state.player.worldX / CHUNK_SIZE);
  const playerCy = Math.floor(state.player.worldY / CHUNK_SIZE);
  const biome = getBiome(playerCx, playerCy);
  let loc: string;
  if (biome === "building") {
    const name = getBuildingName(playerCx, playerCy);
    loc = `${name} - Floor ${state.player.z + 1}`;
  } else if (biome === "plaza") {
    loc = "Plaza";
  } else if (biome === "park") {
    loc = "Park";
  } else {
    loc = "Street";
  }
  const onlineCount = state.remotePlayers.size + 1;

  // Adaptive status bar: compact for narrow terminals (mobile)
  const innerW = COLS - 2;
  let statusContent: string;
  if (innerW < 60) {
    // Compact: "♦ loc  N on"
    const shortLoc = loc.length > innerW - 14 ? loc.slice(0, innerW - 17) + "..." : loc;
    statusContent = ` ${c.bold}${c.brightCyan}♦${c.reset} ${c.dim}${shortLoc}${c.reset}`;
    const rightCompact = `${c.green}${onlineCount}on${c.reset} `;
    const compactPad = innerW - stripAnsi(statusContent).length - stripAnsi(rightCompact).length;
    statusContent += " ".repeat(Math.max(1, compactPad)) + rightCompact;
  } else {
    const lvl = `Lv.${state.player.level}`;
    const xpBar = renderBar(state.player.xp, xpForLevel(state.player.level), 10);
    const hp = "♥".repeat(Math.ceil(state.player.hp / 20));
    const clock = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
    const worldLabel = state.worldSlug === "lobby" ? "" : ` ${c.yellow}[${state.worldSlug}]${c.reset}`;
    const leftStatus = ` ${c.bold}${c.brightCyan}♦ BS-BBS${c.reset}${worldLabel}  ${c.dim}${loc}${c.reset}`;
    const rightStatus = `${c.dim}${lvl}${c.reset} ${c.yellow}${xpBar}${c.reset}  ${c.red}${hp}${c.reset}  ${c.dim}${clock}${c.reset}  ${c.green}${onlineCount} online${c.reset} `;
    const statusPadding = innerW - stripAnsi(leftStatus).length - stripAnsi(rightStatus).length;
    statusContent = leftStatus + " ".repeat(Math.max(0, statusPadding)) + rightStatus;
  }
  // Ensure status fits exactly within innerW
  if (stripAnsi(statusContent).length > innerW) {
    statusContent = truncateAnsi(statusContent, innerW);
  }
  const statusVisLen = stripAnsi(statusContent).length;
  if (statusVisLen < innerW) {
    statusContent += " ".repeat(innerW - statusVisLen);
  }
  lines.push(`${c.cyan}║${c.reset}${statusContent}${c.cyan}║${c.reset}`);

  // ── Divider ──
  lines.push(`${c.cyan}╠${"═".repeat(COLS - 2)}╣${c.reset}`);

  // ── Game viewport ──
  const buf = createFrameBuffer(VIEWPORT_W, VIEWPORT_H);
  renderWorldToBuffer(buf, state, layout);
  renderPlayersToBuffer(buf, state, layout);
  renderMinimapToBuffer(buf, state, layout);
  renderBubblesToBuffer(buf, state, layout);

  for (let y = 0; y < VIEWPORT_H; y++) {
    lines.push(`${c.cyan}║${c.reset}${serializeRow(buf[y]!)}${c.reset}${c.cyan}║${c.reset}`);
  }

  // ── Chat divider ──
  lines.push(`${c.cyan}╠${"═".repeat(COLS - 2)}╣${c.reset}`);

  // ── Chat history (with wrapping) ──
  const chatWidth = COLS - 2;
  const wrappedLines = renderChatLines(state.chatLog, chatWidth, CHAT_LINES);
  for (let i = 0; i < CHAT_LINES; i++) {
    const line = wrappedLines[i];
    if (line !== undefined) {
      const padLen = chatWidth - stripAnsi(line).length;
      lines.push(`${c.cyan}║${c.reset}${line}${" ".repeat(Math.max(0, padLen))}${c.cyan}║${c.reset}`);
    } else {
      lines.push(`${c.cyan}║${" ".repeat(chatWidth)}${c.cyan}║${c.reset}`);
    }
  }

  // ── Input divider ──
  lines.push(`${c.cyan}╠${"═".repeat(COLS - 2)}╣${c.reset}`);

  // ── Input line — nearby items or platform hints ──
  let inputLine: string;
  if (state.inputMode === "chat") {
    // Truncate chat input to fit: "say: " (5) + cursor (1) + border (2) = 8 overhead
    const maxInput = COLS - 2 - 7;
    const visibleInput = state.chatInput.length > maxInput
      ? state.chatInput.slice(state.chatInput.length - maxInput)
      : state.chatInput;
    inputLine = ` ${c.dim}say:${c.reset} ${c.bold}${visibleInput}${c.reset}█`;
  } else {
    const nearby = getNearbyItems(state);
    if (nearby.length > 0) {
      const items = nearby.map(item => {
        const emoji = NEARBY_EMOJI[item.name] ?? item.glyph;
        const label = item.interactable ? `${c.brightCyan}${item.name}${c.reset}` : `${c.dim}${item.name}${c.reset}`;
        return `${emoji} ${label}`;
      }).join(` ${c.dim}·${c.reset} `);
      const chatHint = layout.mobile ? "" : `${c.dim}/ to chat${c.reset}`;
      inputLine = ` ${c.dim}near:${c.reset} ${items}`;
      // Append chat hint on right if it fits
      const nearbyLen = stripAnsi(inputLine).length;
      const hintLen = stripAnsi(chatHint).length;
      if (chatHint && nearbyLen + hintLen + 4 < COLS - 2) {
        const gap = COLS - 2 - nearbyLen - hintLen - 1;
        inputLine += " ".repeat(Math.max(1, gap)) + chatHint;
      }
    } else if (layout.mobile) {
      inputLine = ` ${c.dim}drag left to walk${c.reset} ${c.dim}·${c.reset} ${c.dim}tap right to interact${c.reset}`;
    } else {
      inputLine = ` ${c.dim}press ${c.reset}/${c.dim} to say something${c.reset}`;
    }
  }
  // Truncate input line to fit within border
  if (stripAnsi(inputLine).length > COLS - 2) {
    inputLine = truncateAnsi(inputLine, COLS - 2);
  }
  const inputPad = COLS - 2 - stripAnsi(inputLine).length;
  lines.push(`${c.cyan}║${c.reset}${inputLine}${" ".repeat(Math.max(0, inputPad))}${c.cyan}║${c.reset}`);

  // ── Bottom border ──
  lines.push(`${c.cyan}╚${"═".repeat(COLS - 2)}╝${c.reset}`);

  return hideCursor + "\x1b[H" + lines.join("\n");
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function stripAnsi(str: string): string {
  return str.replace(/\x1b\[[0-9;]*m/g, "");
}

function renderBar(value: number, max: number, width: number): string {
  const filled = Math.round((value / Math.max(1, max)) * width);
  return "█".repeat(Math.min(width, Math.max(0, filled))) + "░".repeat(Math.max(0, width - filled));
}

function xpForLevel(level: number): number {
  return level * level * 20 + 80;
}

/**
 * Render chat log into wrapped display lines, most recent at bottom.
 * Each message gets a header line (timestamp + name) and wraps its text
 * across multiple lines if needed, with continuation indent.
 */
function renderChatLines(chatLog: ChatMessage[], width: number, maxLines: number): string[] {
  // Build all display lines from messages (newest last)
  const allLines: string[] = [];

  for (const msg of chatLog) {
    const time = new Date(msg.timestamp).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: false });

    let prefix: string;
    let textColor = "";
    switch (msg.type) {
      case "proximity":
        prefix = ` ${c.dim}[${time}]${c.reset} ${c.bold}${msg.playerName}${c.reset}: `;
        break;
      case "zone":
        prefix = ` ${c.dim}[${time}]${c.reset} ${c.cyan}[zone]${c.reset} ${c.bold}${msg.playerName}${c.reset}: `;
        break;
      case "system":
        prefix = ` ${c.dim}[${time}]${c.reset} ${c.yellow}★${c.reset} `;
        break;
      case "whisper":
        prefix = ` ${c.dim}[${time}]${c.reset} ${c.magenta}→ ${msg.playerName} whispers${c.reset}: `;
        textColor = c.magenta;
        break;
    }

    const prefixLen = stripAnsi(prefix).length;
    const textWidth = width - prefixLen;

    if (textWidth <= 5) {
      // Too narrow to wrap meaningfully — just truncate
      const line = prefix + textColor + msg.text;
      allLines.push(stripAnsi(line).length > width ? truncateAnsi(line, width) : line);
      continue;
    }

    // Wrap the message text
    const wrappedText = wrapPlainText(msg.text, textWidth);
    // First line: prefix + first chunk
    allLines.push(prefix + textColor + wrappedText[0]!);
    // Continuation lines: indent to align with text start
    const indent = " ".repeat(prefixLen);
    for (let i = 1; i < wrappedText.length; i++) {
      allLines.push(indent + textColor + wrappedText[i]!);
    }
  }

  // Take the last maxLines lines
  return allLines.slice(-maxLines);
}

/** Word-wrap plain text (no ANSI) to fit within maxWidth characters. */
function wrapPlainText(text: string, maxWidth: number): string[] {
  if (text.length <= maxWidth) return [text];

  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    if (line.length + word.length + (line ? 1 : 0) > maxWidth) {
      if (line) lines.push(line);
      // Handle words longer than maxWidth
      if (word.length > maxWidth) {
        for (let i = 0; i < word.length; i += maxWidth) {
          lines.push(word.slice(i, i + maxWidth));
        }
        line = "";
      } else {
        line = word;
      }
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [""];
}

/** Truncate a string with ANSI codes to a visible width, preserving escape sequences. */
function truncateAnsi(str: string, maxVisible: number): string {
  let visible = 0;
  let result = "";
  let i = 0;
  while (i < str.length && visible < maxVisible) {
    if (str[i] === "\x1b") {
      // Consume the entire escape sequence
      const seqStart = i;
      i++; // skip \x1b
      if (i < str.length && str[i] === "[") {
        i++; // skip [
        while (i < str.length && str[i] !== "m") i++;
        if (i < str.length) i++; // skip m
      }
      result += str.slice(seqStart, i);
    } else {
      result += str[i];
      visible++;
      i++;
    }
  }
  result += c.reset;
  return result;
}
