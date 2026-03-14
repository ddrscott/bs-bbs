# Mobile Support: Touch Controls & Responsive ASCII

## Problem
BBS aims to be a Discord replacement in an ASCII world, but currently requires keyboard input for movement and chat. Friends on mobile devices can't participate. Mobile support is essential for the social/chat use case to work.

## Approach
Full ASCII world rendered responsively with touch gesture controls overlaid:
- **Swipe to move** — directional swipes translate to arrow key movement
- **Tap to interact** — tap on doors, players, objects
- **Pinch to zoom** — scale the ASCII viewport
- Keep the same ASCII rendering, just adapt the input layer

## Acceptance Criteria
- [ ] Touch gesture system: swipe (move), tap (interact), pinch (zoom)
- [ ] On-screen chat input that doesn't obscure the game world
- [ ] ASCII viewport scales properly on mobile screen sizes (build on existing responsive layout work)
- [ ] Works in mobile Safari and Chrome
- [ ] No degradation of desktop keyboard experience
- [ ] Friends can join a world via shared link on mobile and immediately chat

## Relevant Files
- Existing responsive layout work: `.claude/work-queue/responsive-layout.md`
- Renderer and input handling in the client code

## Constraints
- Must preserve the ASCII aesthetic — no native mobile UI chrome
- Chat is the primary use case on mobile; navigation is secondary
- Build on the existing responsive terminal layout (cols/rows from font size)
- Keep it lightweight — no heavy mobile framework dependencies
