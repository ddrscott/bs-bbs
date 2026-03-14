import type { InputEmitter, LayoutConfig } from "../types.js";
import { DEFAULT_LAYOUT } from "../types.js";
import { c, hideCursor } from "../render.js";

// ─── Office jargon word list ──────────────────────────────────────────────────

const WORDS = [
  "synergy", "bandwidth", "deliverables", "stakeholder", "pipeline",
  "actionable", "leverage", "scalable", "disruptive", "paradigm",
  "ecosystem", "optimize", "streamline", "milestone", "roadmap",
  "sprint", "backlog", "standup", "retrospective", "deployment",
  "refactor", "technical", "interface", "protocol", "framework",
  "agile", "scrum", "kanban", "waterfall", "devops",
  "kubernetes", "docker", "terraform", "ansible", "jenkins",
  "postgres", "redis", "graphql", "websocket", "typescript",
  "compiler", "debugger", "profiler", "linter", "formatter",
  "commit", "branch", "merge", "rebase", "cherry",
  "meeting", "calendar", "deadline", "budget", "report",
  "coffee", "lunch", "breakroom", "elevator", "cubicle",
  "monitor", "keyboard", "ethernet", "firewall", "backup",
  "memo", "inbox", "outbox", "archive", "template",
  "quarterly", "fiscal", "revenue", "overhead", "compliance",
];

export interface TypingGameResult {
  won: boolean;
  score: number;
  wordsTyped: number;
  accuracy: number;
  wpm: number;
}

interface FallingWord {
  word: string;
  x: number;
  y: number;
  speed: number;
  typed: string;
  active: boolean;
}

interface TypingGameState {
  words: FallingWord[];
  score: number;
  wordsTyped: number;
  totalKeystrokes: number;
  correctKeystrokes: number;
  inputBuffer: string;
  targetWord: FallingWord | null;
  timeLeft: number; // ticks
  gameOver: boolean;
  startTick: number;
}

const GAME_DURATION_TICKS = 60 * 20; // 60 seconds at 20fps
const SPAWN_INTERVAL = 40; // Every 2 seconds
const GAME_W = 80;
const GAME_H = 30;

export function startTypingGame(
  writeFrame: (data: string) => void,
  stdin: InputEmitter,
  onComplete: (result: TypingGameResult) => void,
  layout: LayoutConfig = DEFAULT_LAYOUT,
): { stop: () => void } {
  const COLS = layout.cols;
  const ROWS = layout.rows;
  const state: TypingGameState = {
    words: [],
    score: 0,
    wordsTyped: 0,
    totalKeystrokes: 0,
    correctKeystrokes: 0,
    inputBuffer: "",
    targetWord: null,
    timeLeft: GAME_DURATION_TICKS,
    gameOver: false,
    startTick: 0,
  };

  let tick = 0;
  let wordPool = [...WORDS];
  shuffleArray(wordPool);
  let wordIndex = 0;

  function spawnWord(): void {
    if (wordIndex >= wordPool.length) {
      wordPool = [...WORDS];
      shuffleArray(wordPool);
      wordIndex = 0;
    }
    const word = wordPool[wordIndex++]!;
    state.words.push({
      word,
      x: 2 + Math.floor(Math.random() * (GAME_W - word.length - 4)),
      y: 0,
      speed: 0.3 + Math.random() * 0.4,
      typed: "",
      active: true,
    });
  }

  function gameTick(): void {
    if (state.gameOver) return;

    tick++;
    state.timeLeft = GAME_DURATION_TICKS - tick;

    if (state.timeLeft <= 0) {
      endGame();
      return;
    }

    // Spawn new words
    if (tick % SPAWN_INTERVAL === 0) {
      spawnWord();
    }

    // Move words down
    for (const w of state.words) {
      if (!w.active) continue;
      w.y += w.speed;
      if (w.y >= GAME_H - 2) {
        w.active = false; // Missed
      }
    }

    // Clean up inactive words
    state.words = state.words.filter(w => w.active);

    render();
  }

  function handleKey(key: string): void {
    if (state.gameOver) {
      if (key === "\r" || key === "\n" || key === "\x1b") {
        cleanup();
        const elapsed = tick / 20;
        onComplete({
          won: true,
          score: state.score,
          wordsTyped: state.wordsTyped,
          accuracy: state.totalKeystrokes > 0
            ? Math.round((state.correctKeystrokes / state.totalKeystrokes) * 100)
            : 100,
          wpm: elapsed > 0 ? Math.round((state.wordsTyped / elapsed) * 60) : 0,
        });
      }
      return;
    }

    if (key === "\x1b") {
      // Escape: quit game
      endGame();
      return;
    }

    if (key === "\x7f" || key === "\b") {
      state.inputBuffer = state.inputBuffer.slice(0, -1);
      updateTarget();
      return;
    }

    if (key.length === 1 && key.charCodeAt(0) >= 32) {
      state.inputBuffer += key.toLowerCase();
      state.totalKeystrokes++;

      // Try to match
      updateTarget();

      if (state.targetWord && state.targetWord.word === state.inputBuffer) {
        // Word completed!
        state.targetWord.active = false;
        state.wordsTyped++;
        const speedBonus = Math.max(1, Math.floor((GAME_H - state.targetWord.y) * 10));
        state.score += state.targetWord.word.length * 10 + speedBonus;
        state.correctKeystrokes += state.targetWord.word.length;
        state.inputBuffer = "";
        state.targetWord = null;
      }
    }
  }

  function updateTarget(): void {
    if (state.inputBuffer.length === 0) {
      state.targetWord = null;
      return;
    }
    // Find best matching word
    state.targetWord = null;
    for (const w of state.words) {
      if (!w.active) continue;
      if (w.word.startsWith(state.inputBuffer)) {
        if (!state.targetWord || w.y > state.targetWord.y) {
          state.targetWord = w;
        }
      }
    }
  }

  function endGame(): void {
    state.gameOver = true;
    render();
  }

  function render(): void {
    const lines: string[] = [];

    // Top border
    lines.push(`${c.cyan}╔${"═".repeat(COLS - 2)}╗${c.reset}`);

    // Padding to center the game area
    const padTop = Math.floor((ROWS - 2 - GAME_H - 6) / 2);
    for (let i = 0; i < padTop; i++) lines.push(bLine("", COLS));

    // Game header
    const timeS = Math.ceil(state.timeLeft / 20);
    const header = `  ${c.bold}${c.brightCyan}TYPING SPEED TEST${c.reset}  │  Score: ${c.yellow}${state.score}${c.reset}  │  Words: ${c.green}${state.wordsTyped}${c.reset}  │  Time: ${timeS <= 10 ? c.red : c.white}${timeS}s${c.reset}  `;
    lines.push(bLine(header, COLS));
    lines.push(bLine(`  ${"─".repeat(GAME_W)}`, COLS));

    // Game area
    const gameGrid: string[][] = [];
    for (let y = 0; y < GAME_H; y++) {
      gameGrid.push(new Array(GAME_W).fill(" "));
    }

    // Place words
    for (const w of state.words) {
      if (!w.active) continue;
      const wy = Math.floor(w.y);
      if (wy < 0 || wy >= GAME_H) continue;
      for (let i = 0; i < w.word.length; i++) {
        const wx = w.x + i;
        if (wx >= 0 && wx < GAME_W) {
          gameGrid[wy]![wx] = w.word[i]!;
        }
      }
    }

    // Render game area with highlighting
    for (let y = 0; y < GAME_H; y++) {
      let rowStr = "  │";
      for (let x = 0; x < GAME_W; x++) {
        const ch = gameGrid[y]![x]!;
        // Check if this character belongs to the target word
        let isTarget = false;
        let isTyped = false;
        if (state.targetWord && Math.floor(state.targetWord.y) === y) {
          const wi = x - state.targetWord.x;
          if (wi >= 0 && wi < state.targetWord.word.length) {
            isTarget = true;
            isTyped = wi < state.inputBuffer.length;
          }
        }

        if (isTyped) {
          rowStr += `${c.bgDark}\x1b[42m\x1b[30m${ch}${c.reset}`;
        } else if (isTarget) {
          rowStr += `${c.bold}${c.brightCyan}${ch}${c.reset}`;
        } else if (ch !== " ") {
          rowStr += `${c.dim}${c.white}${ch}${c.reset}`;
        } else {
          rowStr += ch;
        }
      }
      rowStr += "│";
      lines.push(bLine(rowStr, COLS));
    }

    lines.push(bLine(`  ${"─".repeat(GAME_W)}`, COLS));

    // Input line
    const inputDisplay = state.inputBuffer || " ";
    lines.push(bLine(`  Type: ${c.bold}${c.yellow}${inputDisplay}${c.reset}█`, COLS));
    lines.push(bLine("", COLS));

    if (state.gameOver) {
      const elapsed = tick / 20;
      const wpm = elapsed > 0 ? Math.round((state.wordsTyped / elapsed) * 60) : 0;
      const acc = state.totalKeystrokes > 0
        ? Math.round((state.correctKeystrokes / state.totalKeystrokes) * 100)
        : 100;
      lines.push(bLine("", COLS));
      lines.push(bLine(`  ${c.bold}${c.brightCyan}══ GAME OVER ══${c.reset}`, COLS));
      lines.push(bLine(`  Score: ${c.yellow}${state.score}${c.reset}  │  WPM: ${c.green}${wpm}${c.reset}  │  Accuracy: ${c.cyan}${acc}%${c.reset}  │  Words: ${c.white}${state.wordsTyped}${c.reset}`, COLS));
      lines.push(bLine("", COLS));
      lines.push(bLine(`  ${c.dim}Press Enter or Esc to return...${c.reset}`, COLS));
    }

    // Pad remaining rows
    while (lines.length < ROWS - 1) lines.push(bLine("", COLS));

    // Bottom border
    lines.push(`${c.cyan}╚${"═".repeat(COLS - 2)}╝${c.reset}`);

    writeFrame(hideCursor + "\x1b[H" + lines.join("\n"));
  }

  // Start with a brief grace period to ignore stale movement keypresses
  let ready = false;
  spawnWord();
  spawnWord();
  const tickTimer = setInterval(gameTick, 50);

  function handleKeyGuarded(key: string): void {
    if (!ready) return; // Ignore keys during grace period
    handleKey(key);
  }

  stdin.on("data", handleKeyGuarded);
  setTimeout(() => { ready = true; }, 200);

  function cleanup(): void {
    clearInterval(tickTimer);
    stdin.removeListener("data", handleKeyGuarded);
  }

  return {
    stop() {
      cleanup();
    },
  };
}

function bLine(content: string, cols: number): string {
  const stripped = content.replace(/\x1b\[[0-9;]*m/g, "");
  const pad = cols - 2 - stripped.length;
  return `${c.cyan}║${c.reset}${content}${" ".repeat(Math.max(0, pad))}${c.cyan}║${c.reset}`;
}

function shuffleArray<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
}
