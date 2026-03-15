# Work Queue

- [ ] Server-authoritative position: server validates moves, persists position, prevents teleportation ([detail](work-queue/server-position-authority.md))
- [x] Add Open Graph meta tags: title "Office Hangout at the BBS Office", image `./public/card.png`, add to `web/play/index.html` and `web/index.html`
- [x] Mobile thumbstick: allow drag-to-move from anywhere on screen, not just lower-left (`web/play/touch.ts`)
- [x] Real-time chat: broadcast live typing letter-by-letter via WebSocket, speech bubbles update as users type ([detail](work-queue/realtime-chat-typing.md))
- [x] Fix mobile text input & layout: text input invisible, status bar clipped, chat truncated — mobile is unplayable ([detail](work-queue/mobile-text-input.md))
- [x] Respect browser font size: derive terminal font from the browser's default font size (rem-based) instead of hardcoded px, so users control readability via browser settings
- [x] Browser session persistence: unregistered users keep their identity in localStorage so they don't re-enter a name on every visit
- [x] Camera deadzone: only scroll viewport when player reaches 20% from edge, reducing full-screen redraws on every step
- [x] Worlds system: isolated world instances at /w/$slug, shareable invite links, each world has its own seed/players/chat — the Discord server equivalent ([detail](work-queue/worlds-system.md))
- [x] Player identity system: anonymous start, Discord-style names (name#tag), optional auth.ljs.app registration for cross-device persistence ([detail](work-queue/player-identity.md))
- [x] Inline player avatars: render as `@name` on the same tile row instead of floating name above, saving vertical space
- [x] Office biomes: multi-layered noise for varied office sizes, layouts, and furnishings so every office feels unique and explorable ([detail](work-queue/office-biomes.md))
- [x] Mobile support: touch gestures (swipe/tap/pinch) over responsive ASCII, making BBS usable as a Discord replacement on phones ([detail](work-queue/mobile-support.md))
- [x] Fix minimap: show building boundaries instead of sporadic dots ([detail](work-queue/minimap-buildings.md))
- [x] Non-rectangular buildings: multi-chunk building footprints (L, T, U shapes) AND irregular interior rooms (merged rooms, alcoves, columns, curved walls) for ultimate city variety ([detail](work-queue/non-rectangular-buildings.md))
- [x] ASCII art paintings in the world: fetch from CDN, place in buildings and outdoors, easy to add new art without redeploy ([detail](work-queue/ascii-art-paintings.md))
- [x] Responsive terminal layout: compute cols/rows from readable font size, keep main viewport square ([detail](work-queue/responsive-layout.md))
