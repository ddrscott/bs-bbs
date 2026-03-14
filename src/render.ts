import type { GameState, ChatMessage, PlayerState, LayoutConfig } from "./types.js";
import { CHUNK_SIZE, DEFAULT_LAYOUT } from "./types.js";
import { getBiome, getBuildingName } from "./world/chunk.js";
import { getNearbyItems } from "./world/nearby.js";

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
  const { camera, player, remotePlayers, tick } = state;

  // Render remote players
  for (const [, rp] of remotePlayers) {
    if (rp.z !== player.z) continue;
    const isTyping = state.bubbles.some(b => b.playerId === rp.id && b.typing);
    renderPlayerGlyph(buf, rp, camera, false, isTyping, tick, layout);
  }

  // Render local player on top
  const localTyping = state.inputMode === "chat";
  renderPlayerGlyph(buf, player, camera, true, localTyping, tick, layout);
}

function renderPlayerGlyph(
  buf: Cell[][],
  p: PlayerState,
  camera: { x: number; y: number },
  isLocal: boolean,
  isTyping: boolean,
  tick: number,
  layout: LayoutConfig = DEFAULT_LAYOUT,
): void {
  const sx = p.worldX - camera.x;
  const sy = p.worldY - camera.y;
  const { viewportW: VIEWPORT_W, viewportH: VIEWPORT_H } = layout;

  if (sx < 0 || sx >= VIEWPORT_W || sy < 0 || sy >= VIEWPORT_H) return;

  // Render inline "@name" on the same row starting at the player's screen position
  const color = isLocal ? "\x1b[1m\x1b[97m" : p.color;
  // When typing, show a blinking cursor glyph instead of @
  const blinkOn = Math.floor(tick / 10) % 2 === 0;
  const glyph = isTyping ? (blinkOn ? "█" : "▏") : p.glyph;
  const label = glyph + p.name;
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

    if (bubble.typing) {
      // Typing bubble: dimmer, no border, blinking cursor
      const displayText = bubble.text + ((tick % 20 < 10) ? "_" : " ");
      const maxW = 28;
      const lines = wrapText(displayText, maxW);
      const boxW = Math.min(maxW, Math.max(...lines.map(l => l.length)));
      const boxH = lines.length;
      const boxLeft = sx - Math.floor(boxW / 2);
      const boxTop = sy - 1 - boxH;

      const typingFg = "\x1b[2m\x1b[37m"; // dim white
      const typingBg = "\x1b[48;5;235m";  // subtle dark bg

      for (let y = 0; y < boxH; y++) {
        for (let x = 0; x < boxW; x++) {
          const bx = boxLeft + x;
          const by = boxTop + y;
          if (bx < 0 || bx >= VIEWPORT_W || by < 0 || by >= VIEWPORT_H) continue;

          const line = lines[y];
          const ch = line && x < line.length ? line[x]! : " ";
          buf[by]![bx] = { char: ch, fg: typingFg, bg: typingBg };
        }
      }

      // Dim pointer
      const ptrX = sx;
      const ptrY = boxTop + boxH;
      if (ptrY >= 0 && ptrY < VIEWPORT_H && ptrX >= 0 && ptrX < VIEWPORT_W) {
        buf[ptrY]![ptrX] = { char: ".", fg: typingFg, bg: "" };
      }
    } else {
      // Finalized bubble: full border
      const fading = age > bubble.duration - 20;
      const fg = fading ? "\x1b[2m\x1b[37m" : "\x1b[37m";

      const maxW = 28;
      const lines = wrapText(bubble.text, maxW);
      const boxW = Math.min(maxW, Math.max(...lines.map(l => l.length))) + 2;
      const boxH = lines.length + 2;
      const boxLeft = sx - Math.floor(boxW / 2);
      const boxTop = sy - 1 - boxH;

      drawBubbleBox(buf, boxLeft, boxTop, boxW, boxH, lines, fg, VIEWPORT_W, VIEWPORT_H);

      const ptrX = sx;
      const ptrY = boxTop + boxH;
      if (ptrY >= 0 && ptrY < VIEWPORT_H && ptrX >= 0 && ptrX < VIEWPORT_W) {
        buf[ptrY]![ptrX] = { char: "▼", fg, bg: "" };
      }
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
  // On mobile, skip the minimap — use edge arrows instead
  if (layout.mobile) return;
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

// ─── Render off-screen player arrows ─────────────────────────────────────────
// On mobile (or when minimap is off), show arrows at viewport edges pointing
// toward nearby players who are off-screen.

export function renderEdgeArrowsToBuffer(
  buf: Cell[][],
  state: GameState,
  layout: LayoutConfig = DEFAULT_LAYOUT,
): void {
  const { viewportW: VPW, viewportH: VPH } = layout;
  const { camera, player, remotePlayers } = state;
  const arrowFg = "\x1b[1m\x1b[92m"; // bright green

  for (const [, rp] of remotePlayers) {
    if (rp.z !== player.z) continue;

    // Screen position of remote player
    const sx = rp.worldX - camera.x;
    const sy = rp.worldY - camera.y;

    // Skip if already visible
    if (sx >= 0 && sx < VPW && sy >= 0 && sy < VPH) continue;

    // Skip if too far away (beyond 2x viewport)
    if (Math.abs(sx - VPW / 2) > VPW || Math.abs(sy - VPH / 2) > VPH) continue;

    // Clamp to edge and pick arrow character
    let ax: number, ay: number, arrow: string;
    if (Math.abs(sx - VPW / 2) / VPW > Math.abs(sy - VPH / 2) / VPH) {
      // Primarily horizontal
      ax = sx < 0 ? 0 : VPW - 1;
      ay = Math.max(1, Math.min(VPH - 2, Math.round(sy)));
      arrow = sx < 0 ? "<" : ">";
    } else {
      // Primarily vertical
      ax = Math.max(1, Math.min(VPW - 2, Math.round(sx)));
      ay = sy < 0 ? 0 : VPH - 1;
      arrow = sy < 0 ? "^" : "v";
    }

    // Don't overwrite existing arrows — first player wins the slot
    const cell = buf[ay]?.[ax];
    if (cell && !"<>^v".includes(cell.char)) {
      buf[ay]![ax] = { char: arrow, fg: arrowFg, bg: "" };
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
  if (layout.splitLayout) {
    return renderSplitFrame(state, layout);
  }
  return renderStackedFrame(state, layout);
}

// ─── Split layout (desktop) ────────────────────────────────────────────────

function renderSplitFrame(state: GameState, layout: LayoutConfig): string {
  const { sidebarW, mainW, viewportW: VIEWPORT_W, viewportH: VIEWPORT_H, rows: ROWS } = layout;
  const lines: string[] = [];
  const B = c.cyan; // border color
  const R = c.reset;

  // ── Build right panel: viewport frame buffer ──
  const buf = createFrameBuffer(VIEWPORT_W, VIEWPORT_H);
  renderWorldToBuffer(buf, state, layout);
  renderPlayersToBuffer(buf, state, layout);
  renderMinimapToBuffer(buf, state, layout);
  renderBubblesToBuffer(buf, state, layout);
  renderEdgeArrowsToBuffer(buf, state, layout);

  // ── Build right panel status bar ──
  const statusContent = renderStatusBar(state, mainW);

  // ── Build left sidebar content ──
  // Info panel shrinks to fit content, chat grows to fill remaining space
  const innerRows = ROWS - 2;
  const infoLines = renderInfoPanel(state, sidebarW, innerRows); // render without limit
  const actualInfoRows = infoLines.length;

  // Chat gets all remaining rows: inner - info - 2 dividers - 1 input
  const dynamicChatLines = Math.max(2, innerRows - actualInfoRows - 3);
  const chatDisplayLines = renderChatLines(state.chatLog, sidebarW, dynamicChatLines, state);
  const inputContent = renderInputLine(state, sidebarW, layout);

  // ── Assemble sidebar rows ──
  const sidebarContent: string[] = [];

  // Info panel (exact content height)
  for (const line of infoLines) {
    sidebarContent.push(line);
  }
  // Divider between info and chat
  sidebarContent.push("═".repeat(sidebarW));
  // Chat rows
  for (let i = 0; i < dynamicChatLines; i++) {
    const line = chatDisplayLines[i];
    if (line !== undefined) {
      const pad = sidebarW - stripAnsi(line).length;
      sidebarContent.push(line + " ".repeat(Math.max(0, pad)));
    } else {
      sidebarContent.push(" ".repeat(sidebarW));
    }
  }
  // Divider between chat and input
  sidebarContent.push("═".repeat(sidebarW));
  // Input line
  sidebarContent.push(inputContent);

  // Pad sidebar content to fill inner rows
  while (sidebarContent.length < innerRows) {
    sidebarContent.push(" ".repeat(sidebarW));
  }

  // Right panel rows: status(1) + divider(1) + viewport(viewportH)
  // Total right inner rows = innerRows, viewport starts at row 2
  const rightRows: string[] = [];
  // Row 0: status bar
  rightRows.push(statusContent);
  // Row 1: divider
  rightRows.push("═".repeat(mainW));
  // Rows 2+: viewport
  for (let y = 0; y < VIEWPORT_H; y++) {
    rightRows.push(serializeRow(buf[y]!) + R);
  }
  // Pad right panel
  while (rightRows.length < innerRows) {
    rightRows.push(" ".repeat(mainW));
  }

  // ── Top border ──
  lines.push(`${B}╔${"═".repeat(sidebarW)}╦${"═".repeat(mainW)}╗${R}`);

  // ── Inner rows ──
  for (let i = 0; i < innerRows; i++) {
    const leftContent = sidebarContent[i]!;
    const rightContent = rightRows[i]!;

    const leftDiv = i === actualInfoRows || i === actualInfoRows + 1 + dynamicChatLines;
    const rightDiv = i === 1; // status/viewport divider

    // Pick border characters: left edge, center divider, right edge
    let leftEdge: string, center: string, rightEdge: string;
    if (leftDiv && rightDiv) {
      leftEdge = "╠"; center = "╬"; rightEdge = "╣";
    } else if (leftDiv) {
      leftEdge = "╠"; center = "╣"; rightEdge = "║";
    } else if (rightDiv) {
      leftEdge = "║"; center = "╠"; rightEdge = "╣";
    } else {
      leftEdge = "║"; center = "║"; rightEdge = "║";
    }

    lines.push(`${B}${leftEdge}${R}${leftContent}${B}${center}${R}${rightContent}${B}${rightEdge}${R}`);
  }

  // ── Bottom border ──
  lines.push(`${B}╚${"═".repeat(sidebarW)}╩${"═".repeat(mainW)}╝${R}`);

  return hideCursor + "\x1b[H" + lines.join("\n");
}

// ─── Info panel for sidebar ────────────────────────────────────────────────

function renderInfoPanel(state: GameState, width: number, rows: number): string[] {
  const lines: string[] = [];

  // Location
  const playerCx = Math.floor(state.player.worldX / CHUNK_SIZE);
  const playerCy = Math.floor(state.player.worldY / CHUNK_SIZE);
  const biome = getBiome(playerCx, playerCy);
  let loc1 = "";
  let loc2 = "";
  if (biome === "building") {
    const name = getBuildingName(playerCx, playerCy);
    loc1 = name;
    loc2 = `Floor ${state.player.z + 1}`;
  } else if (biome === "plaza") {
    loc1 = "Plaza";
  } else if (biome === "park") {
    loc1 = "Park";
  } else {
    loc1 = "Street";
  }

  lines.push(padLine(` ${c.bold}${c.brightCyan}${loc1}${c.reset}`, width));
  if (loc2) lines.push(padLine(` ${c.dim}${loc2}${c.reset}`, width));
  lines.push(" ".repeat(width)); // blank

  // Nearby items
  const nearby = getNearbyItems(state);
  if (nearby.length > 0) {
    lines.push(padLine(` ${c.dim}nearby:${c.reset}`, width));
    for (const item of nearby) {
      const glyph = item.glyph;
      const label = item.interactable ? `${c.brightCyan}${item.name}${c.reset}` : `${c.dim}${item.name}${c.reset}`;
      const line = `  ${glyph} ${label}`;
      lines.push(padLine(line, width));
    }
  }

  // Blank separator
  if (lines.length < rows - 3) lines.push(" ".repeat(width));

  // People nearby (use their map color)
  const people: Array<{ name: string; color: string }> = [];
  for (const [, rp] of state.remotePlayers) {
    if (rp.z === state.player.z) {
      const d = Math.hypot(rp.worldX - state.player.worldX, rp.worldY - state.player.worldY);
      if (d <= 30) {
        people.push({ name: rp.name, color: rp.color });
      }
    }
  }
  if (people.length > 0) {
    lines.push(padLine(` ${c.dim}people:${c.reset}`, width));
    for (const p of people) {
      lines.push(padLine(`  ${p.color}@${p.name}${c.reset}`, width));
    }
  }

  // Cap at max rows but don't pad — let caller use actual height
  return lines.slice(0, rows);
}

// ─── Status bar builder ────────────────────────────────────────────────────

function renderStatusBar(state: GameState, width: number, layout?: LayoutConfig): string {
  // On mobile in chat mode, show typing input in the status bar (always visible above keyboard)
  if (layout?.mobile && state.inputMode === "chat") {
    const maxInput = width - 8;
    const visibleInput = state.chatInput.length > maxInput
      ? state.chatInput.slice(state.chatInput.length - maxInput)
      : state.chatInput;
    const content = ` ${c.dim}say:${c.reset} ${c.bold}${visibleInput}${c.reset}\u2588`;
    return padLine(content, width);
  }

  const playerCx = Math.floor(state.player.worldX / CHUNK_SIZE);
  const playerCy = Math.floor(state.player.worldY / CHUNK_SIZE);
  const biome = getBiome(playerCx, playerCy);
  let loc: string;
  if (biome === "building") {
    loc = getBuildingName(playerCx, playerCy) + ` - Floor ${state.player.z + 1}`;
  } else if (biome === "plaza") {
    loc = "Plaza";
  } else if (biome === "park") {
    loc = "Park";
  } else {
    loc = "Street";
  }
  const onlineCount = state.remotePlayers.size + 1;

  if (width < 60) {
    const shortLoc = loc.length > width - 14 ? loc.slice(0, width - 17) + "..." : loc;
    let content = ` ${c.bold}${c.brightCyan}♦${c.reset} ${c.dim}${shortLoc}${c.reset}`;
    const rightCompact = `${c.green}${onlineCount}on${c.reset} `;
    const pad = width - stripAnsi(content).length - stripAnsi(rightCompact).length;
    content += " ".repeat(Math.max(1, pad)) + rightCompact;
    return padLine(content, width);
  }

  const lvl = `Lv.${state.player.level}`;
  const xpBar = renderBar(state.player.xp, xpForLevel(state.player.level), 10);
  const hp = "♥".repeat(Math.ceil(state.player.hp / 20));
  const clock = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
  const worldLabel = state.worldSlug === "lobby" ? "" : ` ${c.yellow}[${state.worldSlug}]${c.reset}`;
  const leftStatus = ` ${c.bold}${c.brightCyan}♦ BS-BBS${c.reset}${worldLabel}  ${c.dim}${loc}${c.reset}`;
  const rightStatus = `${c.dim}${lvl}${c.reset} ${c.yellow}${xpBar}${c.reset}  ${c.red}${hp}${c.reset}  ${c.dim}${clock}${c.reset}  ${c.green}${onlineCount} online${c.reset} `;
  const pad = width - stripAnsi(leftStatus).length - stripAnsi(rightStatus).length;
  return padLine(leftStatus + " ".repeat(Math.max(0, pad)) + rightStatus, width);
}

// ─── Input line builder ────────────────────────────────────────────────────

function renderInputLine(state: GameState, width: number, layout: LayoutConfig): string {
  let inputLine: string;
  if (state.inputMode === "chat") {
    const maxInput = width - 7;
    const visibleInput = state.chatInput.length > maxInput
      ? state.chatInput.slice(state.chatInput.length - maxInput)
      : state.chatInput;
    inputLine = ` ${c.dim}say:${c.reset} ${c.bold}${visibleInput}${c.reset}█`;
  } else if (layout.splitLayout) {
    // Nearby items are in the info panel, just show chat hint
    inputLine = ` ${c.dim}/ to chat${c.reset}`;
  } else if (layout.mobile) {
    // Always-visible chat bar with [+] for history
    const left = ` ${c.dim}tap here to chat${c.reset}`;
    const right = `${c.brightCyan}[+]${c.reset} `;
    const gap = width - stripAnsi(left).length - stripAnsi(right).length;
    inputLine = left + " ".repeat(Math.max(1, gap)) + right;
  } else {
    // Stacked desktop: show nearby items in input line
    const nearby = getNearbyItems(state);
    if (nearby.length > 0) {
      const items = nearby.map(item => {
        const glyph = item.glyph;
        const label = item.interactable ? `${c.brightCyan}${item.name}${c.reset}` : `${c.dim}${item.name}${c.reset}`;
        return `${glyph} ${label}`;
      }).join(` ${c.dim}·${c.reset} `);
      inputLine = ` ${c.dim}near:${c.reset} ${items}`;
      const chatHint = `${c.dim}/ to chat${c.reset}`;
      const nearbyLen = stripAnsi(inputLine).length;
      const hintLen = stripAnsi(chatHint).length;
      if (nearbyLen + hintLen + 4 < width) {
        const gap = width - nearbyLen - hintLen - 1;
        inputLine += " ".repeat(Math.max(1, gap)) + chatHint;
      }
    } else {
      inputLine = ` ${c.dim}press ${c.reset}/${c.dim} to say something${c.reset}`;
    }
  }
  return padLine(inputLine, width);
}

/** Pad or truncate an ANSI string to exactly `width` visible characters */
function padLine(content: string, width: number): string {
  const visLen = stripAnsi(content).length;
  if (visLen > width) return truncateAnsi(content, width);
  if (visLen < width) return content + " ".repeat(width - visLen);
  return content;
}

// ─── Stacked layout (mobile / narrow) ──────────────────────────────────────

function renderStackedFrame(state: GameState, layout: LayoutConfig): string {
  const { cols: COLS, viewportW: VIEWPORT_W, viewportH: VIEWPORT_H, chatLines: CHAT_LINES } = layout;
  const lines: string[] = [];

  // ── Top border ──
  lines.push(`${c.cyan}╔${"═".repeat(COLS - 2)}╗${c.reset}`);

  // ── Status bar ──
  const statusContent = renderStatusBar(state, COLS - 2, layout);
  lines.push(`${c.cyan}║${c.reset}${statusContent}${c.cyan}║${c.reset}`);

  // ── Divider ──
  lines.push(`${c.cyan}╠${"═".repeat(COLS - 2)}╣${c.reset}`);

  if (state.showChatHistory) {
    // ── Full-screen chat history ──
    const chatWidth = COLS - 2;
    const totalRows = VIEWPORT_H + (CHAT_LINES > 0 ? CHAT_LINES + 1 : 0); // viewport + chat panel rows
    const wrappedLines = renderChatLines(state.chatLog, chatWidth, totalRows, state);
    for (let i = 0; i < totalRows; i++) {
      const line = wrappedLines[i];
      if (line !== undefined) {
        const padLen = chatWidth - stripAnsi(line).length;
        lines.push(`${c.cyan}║${c.reset}${line}${" ".repeat(Math.max(0, padLen))}${c.cyan}║${c.reset}`);
      } else {
        lines.push(`${c.cyan}║${" ".repeat(chatWidth)}${c.cyan}║${c.reset}`);
      }
    }
  } else {
    // ── Game viewport ──
    const buf = createFrameBuffer(VIEWPORT_W, VIEWPORT_H);
    renderWorldToBuffer(buf, state, layout);
    renderPlayersToBuffer(buf, state, layout);
    renderMinimapToBuffer(buf, state, layout);
    renderBubblesToBuffer(buf, state, layout);
    renderEdgeArrowsToBuffer(buf, state, layout);

    for (let y = 0; y < VIEWPORT_H; y++) {
      lines.push(`${c.cyan}║${c.reset}${serializeRow(buf[y]!)}${c.reset}${c.cyan}║${c.reset}`);
    }

    // ── Chat panel (skip on mobile — messages show as in-world bubbles) ──
    if (CHAT_LINES > 0) {
      lines.push(`${c.cyan}╠${"═".repeat(COLS - 2)}╣${c.reset}`);

      const chatWidth = COLS - 2;
      const wrappedLines = renderChatLines(state.chatLog, chatWidth, CHAT_LINES, state);
      for (let i = 0; i < CHAT_LINES; i++) {
        const line = wrappedLines[i];
        if (line !== undefined) {
          const padLen = chatWidth - stripAnsi(line).length;
          lines.push(`${c.cyan}║${c.reset}${line}${" ".repeat(Math.max(0, padLen))}${c.cyan}║${c.reset}`);
        } else {
          lines.push(`${c.cyan}║${" ".repeat(chatWidth)}${c.cyan}║${c.reset}`);
        }
      }
    }
  }

  // ── Input divider ──
  lines.push(`${c.cyan}╠${"═".repeat(COLS - 2)}╣${c.reset}`);

  // ── Input line ──
  const inputContent = renderInputLine(state, COLS - 2, layout);
  lines.push(`${c.cyan}║${c.reset}${inputContent}${c.cyan}║${c.reset}`);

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
function renderChatLines(chatLog: ChatMessage[], width: number, maxLines: number, state?: GameState): string[] {
  // Build all display lines from messages (newest last)
  // Format: line 1 = time + name, line 2+ = indented message text
  const allLines: string[] = [];
  const indent = "  "; // 2-space indent for message body
  const textWidth = width - indent.length;

  for (const msg of chatLog) {
    const time = new Date(msg.timestamp).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: false });

    // Line 1: header — name on left (in player's map color), time on right
    let playerColor = c.bold; // fallback
    if (state) {
      if (msg.playerId === state.player.id) {
        playerColor = state.player.color || "\x1b[1m\x1b[97m";
      } else {
        const rp = state.remotePlayers.get(msg.playerId);
        if (rp) playerColor = rp.color;
      }
    }
    let leftLabel: string;
    let textColor = "";
    switch (msg.type) {
      case "proximity":
        leftLabel = ` ${playerColor}${msg.playerName}${c.reset}`;
        break;
      case "zone":
        leftLabel = ` ${c.cyan}[zone]${c.reset} ${playerColor}${msg.playerName}${c.reset}`;
        break;
      case "system":
        leftLabel = ` ${c.yellow}★${c.reset} ${c.dim}system${c.reset}`;
        break;
      case "whisper":
        leftLabel = ` ${c.magenta}→ ${playerColor}${msg.playerName}${c.reset}`;
        textColor = c.magenta;
        break;
    }
    const rightTime = `${c.dim}${time}${c.reset} `;
    const labelLen = stripAnsi(leftLabel).length;
    const timeLen = stripAnsi(rightTime).length;
    const headerPad = width - labelLen - timeLen;
    const header = leftLabel + " ".repeat(Math.max(1, headerPad)) + rightTime;
    allLines.push(header);

    // Line 2+: wrapped message text with indent + subtle background
    const msgBg = "\x1b[48;5;234m"; // slightly lighter than default bg
    if (textWidth <= 3) {
      const text = msg.text.slice(0, Math.max(1, width - 2));
      const content = indent + text;
      const pad = width - content.length;
      allLines.push(msgBg + content + " ".repeat(Math.max(0, pad)) + c.reset);
    } else {
      const wrappedText = wrapPlainText(msg.text, textWidth);
      for (const line of wrappedText) {
        const content = indent + line;
        const pad = width - content.length;
        allLines.push(msgBg + textColor + content + " ".repeat(Math.max(0, pad)) + c.reset);
      }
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
