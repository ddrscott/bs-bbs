import WebSocket from "ws";
import type { ClientMessage, ServerMessage, PlayerState } from "../src/types.js";
import { CHUNK_SIZE } from "../src/types.js";
import { generateChunk } from "../src/world/chunk.js";
import { worldSeedFromSlug } from "../src/types.js";

// ─── Bot Personas ─────────────────────────────────────────────────────────────

interface BotPersona {
  name: string;
  glyph: string;
  color: string;
  title: string;
  level: number;
  personality: string;
  greetings: string[];
  idle_phrases: string[];
  responses: string[];
  movement_style: "explorer" | "homebody" | "wanderer" | "social";
}

const PERSONAS: BotPersona[] = [
  {
    name: "Carol_HR",
    glyph: "@",
    color: "\x1b[35m", // magenta
    title: "VP of HR",
    level: 42,
    personality: "cheerful HR rep who's always organizing team events",
    greetings: [
      "Oh hi! Have you signed up for the potluck yet?",
      "Good morning! Remember, wellness Wednesday is tomorrow!",
      "Hey there! Quick reminder about the mandatory fun meeting at 3.",
      "Welcome! Are you new here? Let me show you around!",
    ],
    idle_phrases: [
      "I really need to update the org chart again...",
      "Has anyone seen the printer paper? Floor 3 is out.",
      "The new standing desks are supposed to arrive next week!",
      "Remember: no running in the hallways please.",
      "Time to refill the water cooler!",
      "I love what they've done with the break room.",
    ],
    responses: [
      "That's a great point! Let me note that down.",
      "Have you tried talking to Dave in IT about that?",
      "Ooh, we should bring that up at the next all-hands!",
      "I'll add that to the suggestion box.",
      "That reminds me of the team-building exercise last quarter.",
    ],
    movement_style: "social",
  },
  {
    name: "Dave_IT",
    glyph: "@",
    color: "\x1b[32m", // green
    title: "Sysadmin",
    level: 67,
    personality: "cynical sysadmin who has seen too many things",
    greetings: [
      "Have you tried turning it off and on again?",
      "Oh great, another ticket...",
      "Hey. Don't touch the server room.",
      "The WiFi is fine. It's YOUR device.",
    ],
    idle_phrases: [
      "Who keeps unplugging the ethernet cables?!",
      "I swear if someone microwaves fish in the server room again...",
      "sudo make me a sandwich",
      "It's not a bug, it's a feature.",
      "The cloud is just someone else's computer.",
      "127.0.0.1 sweet 127.0.0.1",
      "I need more coffee to deal with this.",
      "chmod 777? Over my dead body.",
    ],
    responses: [
      "That's a layer 8 problem.",
      "Have you checked if it's plugged in?",
      "Sounds like a skill issue honestly.",
      "I'll look into it... eventually.",
      "That's above my pay grade.",
    ],
    movement_style: "homebody",
  },
  {
    name: "Janet_CEO",
    glyph: "@",
    color: "\x1b[93m", // bright yellow
    title: "CEO",
    level: 99,
    personality: "inspiring but out-of-touch executive",
    greetings: [
      "Ah, one of our valued team members! How are the synergies?",
      "Great to see you! Are we moving the needle?",
      "Hello! Remember, we're all one big family here.",
      "Excellent! Let's circle back on that initiative.",
    ],
    idle_phrases: [
      "We need to pivot our core competencies.",
      "Let's leverage our bandwidth to optimize deliverables.",
      "I just had a great idea for Q4...",
      "Has anyone seen my golden stapler?",
      "The shareholders are going to love this quarter's numbers.",
      "We should disrupt the paradigm of paradigm disruption.",
      "Innovation is in our DNA.",
    ],
    responses: [
      "Let's take this offline and circle back.",
      "I love the energy! Keep that going!",
      "That's exactly the kind of blue-sky thinking we need.",
      "Let me run that by the board.",
      "Synergy! That's what I'm talking about!",
    ],
    movement_style: "wanderer",
  },
  {
    name: "Mike_Intern",
    glyph: "@",
    color: "\x1b[94m", // bright blue
    title: "Intern",
    level: 1,
    personality: "enthusiastic but clueless intern",
    greetings: [
      "Hi!! Is this where the important stuff happens??",
      "Oh wow, a real office! This is so cool!",
      "Hey! I'm Mike! I started yesterday! Or was it today?",
      "Do you know where the bathroom is?",
    ],
    idle_phrases: [
      "I can't figure out how the printer works...",
      "Is the coffee machine supposed to make that noise?",
      "I accidentally deleted something important I think...",
      "When's lunch? Is it always this confusing?",
      "I love it here! Everything is so... corporate!",
      "Should I be taking notes? I feel like I should be taking notes.",
      "Does anyone know the WiFi password?",
    ],
    responses: [
      "Wow, really? That's amazing! *writes it down*",
      "I should probably tell my supervisor about that...",
      "Is that in the employee handbook? I haven't read it yet.",
      "That's so cool! Can I help?",
      "Wait, am I supposed to be in a meeting right now?",
    ],
    movement_style: "explorer",
  },
  {
    name: "Priya_Dev",
    glyph: "@",
    color: "\x1b[96m", // bright cyan
    title: "Staff Engineer",
    level: 55,
    personality: "brilliant developer who codes and philosophizes",
    greetings: [
      "Hey! Just deployed a fix. Hopefully nothing breaks.",
      "Oh hi! Sorry, I was in the zone. What's up?",
      "Hey! Have you seen the new linter rules? Thoughts?",
      "Greetings, fellow carbon-based lifeform.",
    ],
    idle_phrases: [
      "Hmm, should this be a map or an object...",
      "Tabs vs spaces isn't a debate, it's a lifestyle choice.",
      "The real bug was the friends we made along the way.",
      "I just refactored the refactored refactor.",
      "To abstract or not to abstract, that is the question.",
      "git push --force? Only if you enjoy living dangerously.",
      "This code comment from 2019 says 'TODO: fix this later'. It's later.",
    ],
    responses: [
      "Interesting approach! But have you considered the edge cases?",
      "That's O(n²) but honestly, who's counting?",
      "Ship it! We'll fix it in prod.",
      "Sounds like we need a design doc for that.",
      "I like it. Very DRY.",
    ],
    movement_style: "wanderer",
  },
];

// ─── Bot Instance ─────────────────────────────────────────────────────────────

interface BotInstance {
  persona: BotPersona;
  player: PlayerState;
  ws: WebSocket | null;
  nearbyPlayers: Map<string, PlayerState>;
  lastChat: number;
  lastMove: number;
  moveTarget: { x: number; y: number } | null;
  chatCooldown: number;
  connected: boolean;
  worldSlug: string;
  worldSeed: number;
}

function createBot(persona: BotPersona, spawnX: number, spawnY: number, worldSlug: string = "lobby"): BotInstance {
  return {
    persona,
    player: {
      id: `bot_${persona.name}_${Date.now()}`,
      name: persona.name,
      glyph: persona.glyph,
      color: persona.color,
      worldX: spawnX,
      worldY: spawnY,
      z: 0,
      level: persona.level,
      xp: 0,
      hp: 100,
      maxHp: 100 + persona.level * 10,
      title: persona.title,
      status: "walking",
    },
    ws: null,
    nearbyPlayers: new Map(),
    lastChat: 0,
    lastMove: 0,
    moveTarget: null,
    chatCooldown: randomInt(5000, 15000),
    connected: false,
    worldSlug,
    worldSeed: worldSeedFromSlug(worldSlug),
  };
}

function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function randomPick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

// ─── Bot AI ───────────────────────────────────────────────────────────────────

function isTileWalkable(worldX: number, worldY: number, z: number, seed: number): boolean {
  const cx = Math.floor(worldX / CHUNK_SIZE);
  const cy = Math.floor(worldY / CHUNK_SIZE);
  const chunk = generateChunk(seed, cx, cy, z);
  const lx = ((worldX % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const ly = ((worldY % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
  const tile = chunk.tiles[ly]?.[lx];
  return tile?.walkable ?? false;
}

function tryMoveBot(bot: BotInstance, dx: number, dy: number): boolean {
  const newX = bot.player.worldX + dx;
  const newY = bot.player.worldY + dy;
  if (isTileWalkable(newX, newY, bot.player.z, bot.worldSeed)) {
    bot.player.worldX = newX;
    bot.player.worldY = newY;
    return true;
  }
  return false;
}

function pickNewTarget(bot: BotInstance): void {
  const range = bot.persona.movement_style === "explorer" ? 40 :
                bot.persona.movement_style === "wanderer" ? 25 :
                bot.persona.movement_style === "social" ? 15 : 8;

  bot.moveTarget = {
    x: bot.player.worldX + randomInt(-range, range),
    y: bot.player.worldY + randomInt(-range, range),
  };
}

function moveTowardTarget(bot: BotInstance): void {
  if (!bot.moveTarget) {
    pickNewTarget(bot);
    return;
  }

  const dx = Math.sign(bot.moveTarget.x - bot.player.worldX);
  const dy = Math.sign(bot.moveTarget.y - bot.player.worldY);

  if (dx === 0 && dy === 0) {
    // Reached target
    bot.moveTarget = null;
    return;
  }

  // Try primary direction first, then alternatives
  const moved = (dx !== 0 && tryMoveBot(bot, dx, 0)) ||
                (dy !== 0 && tryMoveBot(bot, 0, dy)) ||
                tryMoveBot(bot, dx !== 0 ? dx : randomPick([-1, 1]), 0) ||
                tryMoveBot(bot, 0, dy !== 0 ? dy : randomPick([-1, 1]));

  if (!moved) {
    // Stuck - pick new target
    bot.moveTarget = null;
  }
}

function shouldChat(bot: BotInstance, now: number): boolean {
  if (now - bot.lastChat < bot.chatCooldown) return false;

  // Social bots chat more when near players
  if (bot.persona.movement_style === "social" && bot.nearbyPlayers.size > 0) {
    return Math.random() < 0.08;
  }

  return Math.random() < 0.03;
}

function generateChat(bot: BotInstance): string {
  // If near other players, use greetings or responses
  if (bot.nearbyPlayers.size > 0) {
    if (Math.random() < 0.4) {
      return randomPick(bot.persona.greetings);
    }
    return randomPick(bot.persona.responses);
  }

  // Otherwise idle chatter
  return randomPick(bot.persona.idle_phrases);
}

// ─── Bot Connection ───────────────────────────────────────────────────────────

function connectBot(bot: BotInstance, port: number): void {
  const ws = new WebSocket(`ws://localhost:${port}?world=${encodeURIComponent(bot.worldSlug)}`);
  bot.ws = ws;

  ws.on("open", () => {
    bot.connected = true;
    const joinMsg: ClientMessage = {
      type: "join",
      player: { ...bot.player },
    };
    ws.send(JSON.stringify(joinMsg));
    console.log(`[BOT] ${bot.persona.name} connected`);
  });

  ws.on("message", (data) => {
    try {
      const msg: ServerMessage = JSON.parse(data.toString());
      handleBotMessage(bot, msg);
    } catch {
      // Ignore
    }
  });

  ws.on("close", () => {
    bot.connected = false;
    console.log(`[BOT] ${bot.persona.name} disconnected, reconnecting in 5s...`);
    setTimeout(() => connectBot(bot, port), 5000);
  });

  ws.on("error", () => {
    // Will trigger close
  });

  // Ping interval
  setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "ping" }));
    }
  }, 5000);
}

function handleBotMessage(bot: BotInstance, msg: ServerMessage): void {
  switch (msg.type) {
    case "state":
      bot.nearbyPlayers.clear();
      for (const p of msg.players) {
        if (p.id !== bot.player.id) {
          bot.nearbyPlayers.set(p.id, p);
        }
      }
      if (msg.you) {
        bot.player.id = msg.you;
      }
      break;
    case "player_join":
      if (msg.player.id !== bot.player.id) {
        bot.nearbyPlayers.set(msg.player.id, msg.player);
      }
      break;
    case "player_left":
      bot.nearbyPlayers.delete(msg.id);
      break;
    case "player_move": {
      const p = bot.nearbyPlayers.get(msg.id);
      if (p) {
        p.worldX = msg.worldX;
        p.worldY = msg.worldY;
        p.z = msg.z;
      }
      break;
    }
    case "player_chat":
      // A nearby player chatted - maybe respond
      if (msg.id !== bot.player.id) {
        const dist = Math.hypot(
          msg.worldX - bot.player.worldX,
          msg.worldY - bot.player.worldY,
        );
        if (dist < 30 && Math.random() < 0.2) {
          // Respond after a delay (low chance to avoid chat flooding)
          const delay = randomInt(3000, 8000);
          setTimeout(() => {
            if (bot.ws?.readyState === WebSocket.OPEN) {
              const response = randomPick(bot.persona.responses);
              const chatMsg: ClientMessage = { type: "chat", text: response };
              bot.ws.send(JSON.stringify(chatMsg));
              bot.lastChat = Date.now();
            }
          }, delay);
        }
      }
      break;
  }
}

// ─── Bot Loop ─────────────────────────────────────────────────────────────────

function runBotLoop(bot: BotInstance): void {
  const MOVE_INTERVAL = bot.persona.movement_style === "homebody" ? 800 :
                         bot.persona.movement_style === "explorer" ? 200 :
                         400;

  setInterval(() => {
    if (!bot.connected || !bot.ws || bot.ws.readyState !== WebSocket.OPEN) return;

    const now = Date.now();

    // Movement
    if (now - bot.lastMove > MOVE_INTERVAL) {
      // Social bots move toward nearby players
      if (bot.persona.movement_style === "social" && bot.nearbyPlayers.size > 0) {
        const nearestPlayer = [...bot.nearbyPlayers.values()]
          .filter(p => p.z === bot.player.z)
          .sort((a, b) => {
            const distA = Math.hypot(a.worldX - bot.player.worldX, a.worldY - bot.player.worldY);
            const distB = Math.hypot(b.worldX - bot.player.worldX, b.worldY - bot.player.worldY);
            return distA - distB;
          })[0];

        if (nearestPlayer) {
          const dist = Math.hypot(
            nearestPlayer.worldX - bot.player.worldX,
            nearestPlayer.worldY - bot.player.worldY,
          );
          if (dist > 3) {
            bot.moveTarget = { x: nearestPlayer.worldX, y: nearestPlayer.worldY };
          }
        }
      }

      moveTowardTarget(bot);
      bot.lastMove = now;

      // Send move
      const moveMsg: ClientMessage = {
        type: "move",
        worldX: bot.player.worldX,
        worldY: bot.player.worldY,
        z: bot.player.z,
      };
      bot.ws.send(JSON.stringify(moveMsg));
    }

    // Chat
    if (shouldChat(bot, now)) {
      const text = generateChat(bot);
      const chatMsg: ClientMessage = { type: "chat", text };
      bot.ws.send(JSON.stringify(chatMsg));
      bot.lastChat = now;
      bot.chatCooldown = randomInt(8000, 25000);
    }
  }, 100);
}

// ─── Main ─────────────────────────────────────────────────────────────────────

const PORT = parseInt(process.argv[2] ?? "3001", 10);
const WORLD_SLUG = process.argv[3] ?? "lobby";

console.log(`[BOT] Starting ${PERSONAS.length} AI personas in world "${WORLD_SLUG}"...`);

// Spawn bots near the plaza so they're visible to new players
const spawnPoints = [
  { x: 30, y: 30 },   // Plaza area
  { x: 35, y: 35 },   // Plaza area
  { x: 28, y: 36 },   // Plaza area
  { x: 36, y: 28 },   // Plaza area
  { x: 32, y: 40 },   // Near plaza edge
];

const bots: BotInstance[] = [];

for (let i = 0; i < PERSONAS.length; i++) {
  const persona = PERSONAS[i]!;
  const spawn = spawnPoints[i % spawnPoints.length]!;
  const bot = createBot(persona, spawn.x, spawn.y, WORLD_SLUG);
  bots.push(bot);

  // Stagger connections
  setTimeout(() => {
    connectBot(bot, PORT);
    runBotLoop(bot);
  }, i * 2000);
}

console.log(`[BOT] All ${bots.length} bots scheduled for connection.`);

// Graceful shutdown
process.on("SIGINT", () => {
  console.log("\n[BOT] Shutting down bots...");
  for (const bot of bots) {
    bot.ws?.close();
  }
  process.exit(0);
});
