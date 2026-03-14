# Respect Browser Font Size

## Problem
Terminal font size is hardcoded to 14px (desktop) / 10px (mobile). Users who need larger text for readability have no way to adjust it — browser zoom works but is clunky. The game should respect the browser's base font size setting.

## Approach
- Derive terminal font size from the browser's root `rem` value (i.e., `getComputedStyle(document.documentElement).fontSize`)
- Use that as the base, so users who set their browser to 18px or 20px default get a proportionally larger terminal
- The `computeTerminalSize` calculation already adapts cols/rows from font size, so this should flow through naturally
- Pinch-to-zoom on mobile should still work as a delta on top of the base

## Acceptance Criteria
- Terminal font size follows the browser's default font size setting
- Users who increase browser font size see a larger, more readable terminal
- Layout (cols/rows) adapts correctly to the larger font
- Mobile still works (touch zoom still functional)
- No hardcoded px values for the base font size

## Relevant Files
- `web/play/main.ts` — `BASE_FONT_SIZE`, `computeSize()`
- `src/types.ts` — `computeTerminalSize()`

## Constraints
- Don't add custom UI controls — the browser IS the control
- Keep pinch-to-zoom working on mobile as an overlay on top of the base
