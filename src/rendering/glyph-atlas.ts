// ─── Glyph Atlas Generator ───────────────────────────────────────────────────
// Renders monospace font characters to a canvas texture for use as a Phaser
// tileset. White glyphs on transparent background — Phaser's per-tile tint
// handles coloring.

import Phaser from "phaser";

export interface GlyphAtlas {
  textureKey: string;
  bgTextureKey: string;
  cellW: number;
  cellH: number;
  charToIndex: Map<string, number>;
  spaceIndex: number;
  cols: number; // columns in the atlas grid (needed for tileset config)
}

// Every character used in the game
const CHARSET: string[] = (() => {
  const chars: string[] = [];
  // Printable ASCII 32-126
  for (let i = 32; i <= 126; i++) chars.push(String.fromCharCode(i));
  // Box drawing
  for (const ch of "─│┌┐└┘├┤┬┴┼╔╗╚╝╠╣╦╩╬║═╤╥╧╫") chars.push(ch);
  // Block elements
  for (const ch of "█▌▐▀▄░▒▓▯▬▪▫▲▼") chars.push(ch);
  // Geometric & math
  for (const ch of "◎⊕⊗⊞◙Ωπρ") chars.push(ch);
  // Misc symbols
  for (const ch of "✦♣♨♥★♦□○▣▏") chars.push(ch);
  // Deduplicate
  return [...new Set(chars)];
})();

const FONT_FAMILY = "'Roboto Mono', 'IBM Plex Mono', 'Fira Code', 'Menlo', monospace";
const FONT_SIZE = 20;

export function createGlyphAtlas(scene: Phaser.Scene): GlyphAtlas {
  // Measure character dimensions using the target font
  const tmpCanvas = document.createElement("canvas");
  tmpCanvas.width = 200;
  tmpCanvas.height = 100;
  const tmpCtx = tmpCanvas.getContext("2d")!;
  tmpCtx.font = `${FONT_SIZE}px ${FONT_FAMILY}`;
  const metrics = tmpCtx.measureText("M");
  const cellW = Math.ceil(metrics.width);
  const cellH = Math.ceil(FONT_SIZE * 1.3);

  // Atlas grid dimensions
  const atlasCols = Math.ceil(Math.sqrt(CHARSET.length));
  const atlasRows = Math.ceil(CHARSET.length / atlasCols);
  const atlasW = atlasCols * cellW;
  const atlasH = atlasRows * cellH;

  // ── Glyph texture ──
  const textureKey = "glyph-atlas";
  if (scene.textures.exists(textureKey)) scene.textures.remove(textureKey);

  const glyphTex = scene.textures.createCanvas(textureKey, atlasW, atlasH)!;
  const ctx = glyphTex.getContext();

  ctx.font = `${FONT_SIZE}px ${FONT_FAMILY}`;
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "top";

  const charToIndex = new Map<string, number>();

  for (let i = 0; i < CHARSET.length; i++) {
    const char = CHARSET[i]!;
    const col = i % atlasCols;
    const row = Math.floor(i / atlasCols);
    const x = col * cellW;
    const y = row * cellH;

    // Center glyph in cell
    const charWidth = ctx.measureText(char).width;
    const offsetX = Math.floor((cellW - charWidth) / 2);
    const offsetY = Math.floor((cellH - FONT_SIZE) / 2);

    ctx.fillText(char, x + offsetX, y + offsetY);
    charToIndex.set(char, i);

    // Add frame for this character
    glyphTex.add(i, 0, x, y, cellW, cellH);
  }

  glyphTex.refresh();

  // Set NEAREST filtering for crisp glyphs at any zoom
  const glyphSource = scene.textures.get(textureKey).getSourceImage();
  if (glyphSource instanceof HTMLCanvasElement) {
    const gl = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
    if (gl.gl) {
      const webgl = gl.gl;
      const phaserTex = scene.textures.get(textureKey);
      if (phaserTex.source[0]?.glTexture) {
        webgl.bindTexture(webgl.TEXTURE_2D, phaserTex.source[0].glTexture);
        webgl.texParameteri(webgl.TEXTURE_2D, webgl.TEXTURE_MIN_FILTER, webgl.NEAREST);
        webgl.texParameteri(webgl.TEXTURE_2D, webgl.TEXTURE_MAG_FILTER, webgl.NEAREST);
      }
    }
  }

  // ── Solid background tile texture ──
  const bgTextureKey = "bg-tile";
  if (scene.textures.exists(bgTextureKey)) scene.textures.remove(bgTextureKey);

  const bgTex = scene.textures.createCanvas(bgTextureKey, cellW, cellH)!;
  const bgCtx = bgTex.getContext();
  bgCtx.fillStyle = "#ffffff";
  bgCtx.fillRect(0, 0, cellW, cellH);
  bgTex.add(0, 0, 0, 0, cellW, cellH);
  bgTex.refresh();

  const spaceIndex = charToIndex.get(" ") ?? 0;

  return {
    textureKey,
    bgTextureKey,
    cellW,
    cellH,
    charToIndex,
    spaceIndex,
    cols: atlasCols,
  };
}
