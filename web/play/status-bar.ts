// ─── Status Bar Overlay ──────────────────────────────────────────────────────
// HTML overlay for the top status bar, showing location, level, HP, and online count.

import type { GameState } from "../../src/types.js";
import type { StatusBarAPI } from "../../src/scenes/phaser/world-scene.js";
import { getCityBiome, getBuildingNameAt } from "../../src/world/chunk.js";

export function createStatusBar(container: HTMLElement): StatusBarAPI {
  const bar = document.createElement("div");
  bar.id = "status-bar";
  container.appendChild(bar);

  let lastText = "";

  return {
    update(state: GameState): void {
      // Only update every ~10 ticks to avoid excessive DOM writes
      if (state.tick % 10 !== 0) return;

      const biome = getCityBiome(state.player.worldX, state.player.worldY);
      let loc: string;
      if (biome === "street") {
        loc = "Street";
      } else {
        loc = getBuildingNameAt(state.player.worldX, state.player.worldY);
        if (biome === "building" || biome === "apartment") {
          loc += ` - Floor ${state.player.z + 1}`;
        }
      }

      const onlineCount = state.remotePlayers.size + 1;
      const lvl = `Lv.${state.player.level}`;
      const xpMax = state.player.level * state.player.level * 20 + 80;
      const xpPct = Math.round((state.player.xp / xpMax) * 100);
      const hp = state.player.hp;
      const clock = new Date().toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).toLowerCase();

      const text = `BS-BBS  ${loc}  |  ${lvl} ${xpPct}%  |  HP:${hp}  |  ${clock}  |  ${onlineCount} online`;

      if (text !== lastText) {
        bar.textContent = text;
        lastText = text;
      }
    },
  };
}
