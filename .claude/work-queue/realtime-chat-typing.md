# Real-Time Chat: Live Typing Broadcast

## Problem
Chat feels disconnected — you type a message, hit Enter, and it appears all at once. There's no sense of liveness or presence. In a social space, seeing someone's words appear letter-by-letter creates intimacy and real-time connection.

## Expected Behavior
- When a player starts typing, a speech bubble appears above them immediately
- Each character appears in the bubble as it's typed — other players see it live
- Enter finalizes the message: it gets added to the chat log as a permanent message
- Escape or empty submit cancels: bubble disappears
- The "in-progress" bubble should look slightly different from a finalized bubble (e.g., dimmer, no border, or a blinking cursor)

## Implementation Notes

### Client → Server
- New message type: `{ type: "typing", text: string }` sent on every keystroke (or debounced ~50-100ms)
- Existing `{ type: "chat", text: string }` sent on Enter to finalize

### Server → Client
- New message type: `{ type: "player_typing", id: string, text: string }` broadcast to nearby players
- When `player_chat` arrives, it replaces/removes the typing bubble

### Rendering
- Typing bubbles are a variant of the existing bubble system but:
  - They update in-place (same player = same bubble, text changes)
  - They have a distinct visual style (dimmer, maybe `...` cursor at end)
  - They don't persist — removed when typing stops or message is sent

### Rate Limiting
- Server should throttle typing broadcasts (max ~10/sec per player)
- Client should debounce keystrokes before sending

## Acceptance Criteria
- Local player sees their own bubble update as they type
- Remote players within proximity see the typing bubble with live text
- Enter sends the final message to chat log and converts bubble to normal
- Escape clears the typing bubble
- No noticeable lag or jitter on typing
- Works on both desktop and mobile

## Relevant Files
- `src/scenes/world.ts` — chat input handling, bubble creation
- `src/render.ts` — bubble rendering
- `src/types.ts` — ClientMessage, ServerMessage, Bubble types
- `server/index.ts` — WebSocket relay (local dev)
- `worker/world-do.ts` — Durable Object relay (production)
- `src/net/client.ts` — network client

## Constraints
- Don't break existing chat flow — Enter still posts to chat log
- Keep WebSocket traffic reasonable — debounce, don't send on every keystroke
- Proximity-based: only broadcast typing to nearby players (same as chat)
