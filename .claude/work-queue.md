# Work Queue

- [x] Camera deadzone: only scroll viewport when player reaches 20% from edge, reducing full-screen redraws on every step
- [x] Worlds system: isolated world instances at /w/$slug, shareable invite links, each world has its own seed/players/chat — the Discord server equivalent ([detail](work-queue/worlds-system.md))
- [x] Player identity system: anonymous start, Discord-style names (name#tag), optional auth.ljs.app registration for cross-device persistence ([detail](work-queue/player-identity.md))
- [x] Inline player avatars: render as `@name` on the same tile row instead of floating name above, saving vertical space
- [x] ASCII art paintings in the world: fetch from CDN, place in buildings and outdoors, easy to add new art without redeploy ([detail](work-queue/ascii-art-paintings.md))
- [x] Responsive terminal layout: compute cols/rows from readable font size, keep main viewport square ([detail](work-queue/responsive-layout.md))
