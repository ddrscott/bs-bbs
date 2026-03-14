# Fix Mobile Text Input & Layout

## Problem
Mobile is not playable. Multiple issues visible in screenshot:

1. **Text input invisible**: When typing in chat (and name screen), the typed text doesn't appear. User can't see what they're typing.
2. **Status bar clipped**: Top bar shows "eet" instead of "Street", "Lv.1" and clock cut off on left. The status line content overflows the narrow mobile viewport.
3. **Chat messages truncated**: Chat log lines overflow — timestamps and left content clipped, messages run past right edge ("to peop" instead of "to people").
4. **Input hint area**: Bottom bar shows "tap to interact" but no visible text field when in chat mode.

## Why This Matters
Mobile is the primary use case for a Discord replacement. People use it between errands, chores, and meetings. If they can't type or read, it's not usable.

## Acceptance Criteria
- Name selection screen: typed text is visible on mobile, keyboard doesn't mangle the layout
- Chat input: typed text visible in the input row while composing
- Status bar: content fits within mobile viewport width without clipping (may need abbreviated format)
- Chat log: messages word-wrap or truncate cleanly within the viewport width
- Virtual keyboard appearing/disappearing doesn't break the terminal layout
- Test on a phone-width viewport (~360-400px)

## Relevant Files
- `web/play/main.ts` — browser entry, xterm.js setup, resize handling
- `web/play/touch.ts` — touch gesture controller
- `src/render.ts` — frame rendering, status bar, chat panel, input line
- `src/types.ts` — `computeLayout()`, `computeTerminalSize()`
- `src/scenes/name.ts` — name selection screen
- `src/scenes/world.ts` — chat input handling

## Constraints
- Must not break desktop experience
- Keep the ASCII terminal aesthetic — don't add HTML overlays for input
- Font size must remain readable (don't shrink to fit more cols)
