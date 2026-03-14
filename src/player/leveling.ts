import type { PlayerState } from "../types.js";

// ─── Level thresholds ─────────────────────────────────────────────────────────

export function xpForLevel(level: number): number {
  return level * level * 20 + 80;
}

export function totalXpForLevel(level: number): number {
  let total = 0;
  for (let i = 1; i < level; i++) {
    total += xpForLevel(i);
  }
  return total;
}

// ─── Titles ───────────────────────────────────────────────────────────────────

const TITLES: Array<{ level: number; title: string }> = [
  { level: 1, title: "Intern" },
  { level: 2, title: "Junior Dev" },
  { level: 5, title: "Developer" },
  { level: 10, title: "Senior Dev" },
  { level: 15, title: "Tech Lead" },
  { level: 20, title: "Staff Engineer" },
  { level: 30, title: "Principal" },
  { level: 40, title: "Distinguished" },
  { level: 50, title: "VP of Engineering" },
  { level: 75, title: "CTO" },
  { level: 99, title: "CEO" },
];

export function titleForLevel(level: number): string {
  let title = "Intern";
  for (const t of TITLES) {
    if (level >= t.level) title = t.title;
  }
  return title;
}

// ─── XP granting ──────────────────────────────────────────────────────────────

export interface XpEvent {
  type: "explore" | "social" | "minigame" | "quest" | "daily" | "discovery";
  amount: number;
  description: string;
}

export function grantXp(player: PlayerState, amount: number): { leveled: boolean; newLevel: number } {
  player.xp += amount;
  const needed = xpForLevel(player.level);

  if (player.xp >= needed) {
    player.xp -= needed;
    player.level++;
    player.title = titleForLevel(player.level);
    player.maxHp = 100 + player.level * 10;
    player.hp = player.maxHp;
    return { leveled: true, newLevel: player.level };
  }

  return { leveled: false, newLevel: player.level };
}

// ─── XP amounts ───────────────────────────────────────────────────────────────

export const XP_AMOUNTS = {
  NEW_TILES_100: 10,
  CHAT_NEW_PERSON: 25,
  MINIGAME_WIN: 100,
  QUEST_COMPLETE: 200,
  NEW_FLOOR: 15,
  SECRET_ROOM: 50,
  DAILY_LOGIN: 50,
} as const;
