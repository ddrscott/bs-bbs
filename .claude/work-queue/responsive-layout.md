# Responsive Terminal Layout

## Problem
Layout is hardcoded at 200x120 (COLS/ROWS) which is too ambitious for most screens. Font size gets scaled down to fit, making text unreadable. Need to flip the equation: start from a readable font size, then calculate how many cols/rows fit.

## Acceptance Criteria
- Pick a readable font size (e.g. 14-16px) as the baseline, not a fixed col/row count
- Calculate COLS and ROWS dynamically based on window dimensions and the chosen font size
- Keep the main viewport (game view) approximately square in character cells (accounting for ~0.6 char width:height ratio, so roughly 2:1 cols:rows)
- All layout constants (VIEWPORT_W, VIEWPORT_H, CHAT_LINES, etc.) derived from the dynamic COLS/ROWS
- Recalculate on window resize
- Scenes and render.ts must use the dynamic values instead of imported constants

## Relevant Files
- `src/types.ts` — hardcoded COLS=200, ROWS=120, VIEWPORT_W/H, CHAT_LINES, etc.
- `web/play/main.ts` — Terminal setup, computeFontSize(), resize handler, SceneContext
- `src/render.ts` — uses VIEWPORT_W, VIEWPORT_H, layout constants
- `src/scenes/world.ts` — uses layout constants
- `src/scenes/title.ts` — uses COLS/ROWS
- `src/scenes/help.ts` — uses COLS/ROWS
- `src/minigames/typing.ts` — uses layout constants

## Constraints
- Minimum viable size should be enforced (e.g. 80x24) so the game doesn't break on tiny screens
- Font size should have a sane range (12-20px)
- Character aspect ratio is roughly 0.6:1 (width:height) — a "square" viewport needs ~2x cols for each row
