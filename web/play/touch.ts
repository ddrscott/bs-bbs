/**
 * Touch gesture system for mobile BBS.
 *
 * Translates touch events into the same key strings that xterm.js produces,
 * so the rest of the game is completely unaware of touch input.
 *
 * Gestures:
 *   Drag anywhere                 → virtual joystick (arrow keys, continuous)
 *   Tap anywhere                  → "e" (interact)
 *   Two-finger tap                → "/" (open chat)
 *   Pinch                         → zoom (adjusts font size)
 */

export interface TouchController {
  destroy(): void;
}

export interface TouchOptions {
  /** Element to attach listeners to */
  element: HTMLElement;
  /** Called with xterm-compatible key strings */
  onInput: (key: string) => void;
  /** Called when pinch zoom changes font size */
  onZoom?: (delta: number) => void;
  /** Called on single tap with screen coordinates (for hit-testing UI zones) */
  onTap?: (screenX: number, screenY: number) => boolean;
}

// ─── Joystick config ────────────────────────────────────────────────────────

const JOYSTICK_RADIUS = 50;       // Max radius of the joystick area (px)
const JOYSTICK_DEADZONE = 12;     // px — inside this radius, no movement
const MOVE_INTERVAL = 100;        // ms between movement ticks
const TAP_MAX_MOVE = 15;          // px — finger can drift this much and still be a tap
const TAP_MAX_MS = 250;           // ms — held longer than this is not a tap

// Joystick visual styling
const JOYSTICK_BASE_SIZE = 100;   // px diameter of the base circle
const JOYSTICK_KNOB_SIZE = 44;    // px diameter of the knob

export function createTouchController(opts: TouchOptions): TouchController {
  const { element, onInput, onZoom, onTap } = opts;

  // ─── Joystick state ──────────────────────────────────────────────
  let joystickActive = false;
  let joystickOriginX = 0;
  let joystickOriginY = 0;
  let joystickTouchId: number | null = null;
  let moveTimer: ReturnType<typeof setInterval> | null = null;
  let currentMoveKey: string | null = null;

  // ─── Tap state ──────────────────────────────────────────────────
  let tapTouchId: number | null = null;
  let tapStartX = 0;
  let tapStartY = 0;
  let tapStartTime = 0;

  // ─── Pinch state ─────────────────────────────────────────────────
  let pinchStartDist = 0;
  let isPinching = false;
  let touchCount = 0;

  // ─── Joystick DOM elements ───────────────────────────────────────
  let joystickBase: HTMLDivElement | null = null;
  let joystickKnob: HTMLDivElement | null = null;

  function createJoystickUI(x: number, y: number): void {
    removeJoystickUI();

    joystickBase = document.createElement("div");
    Object.assign(joystickBase.style, {
      position: "fixed",
      left: `${x - JOYSTICK_BASE_SIZE / 2}px`,
      top: `${y - JOYSTICK_BASE_SIZE / 2}px`,
      width: `${JOYSTICK_BASE_SIZE}px`,
      height: `${JOYSTICK_BASE_SIZE}px`,
      borderRadius: "50%",
      border: "2px solid rgba(0, 255, 255, 0.3)",
      backgroundColor: "rgba(0, 255, 255, 0.05)",
      pointerEvents: "none",
      zIndex: "9999",
      transition: "opacity 0.15s",
    });

    joystickKnob = document.createElement("div");
    Object.assign(joystickKnob.style, {
      position: "fixed",
      left: `${x - JOYSTICK_KNOB_SIZE / 2}px`,
      top: `${y - JOYSTICK_KNOB_SIZE / 2}px`,
      width: `${JOYSTICK_KNOB_SIZE}px`,
      height: `${JOYSTICK_KNOB_SIZE}px`,
      borderRadius: "50%",
      backgroundColor: "rgba(0, 255, 255, 0.25)",
      border: "2px solid rgba(0, 255, 255, 0.5)",
      pointerEvents: "none",
      zIndex: "10000",
    });

    document.body.appendChild(joystickBase);
    document.body.appendChild(joystickKnob);
  }

  function updateJoystickKnob(dx: number, dy: number): void {
    if (!joystickKnob) return;
    // Clamp to radius
    const d = Math.sqrt(dx * dx + dy * dy);
    const clampedD = Math.min(d, JOYSTICK_RADIUS);
    const angle = Math.atan2(dy, dx);
    const cx = clampedD * Math.cos(angle);
    const cy = clampedD * Math.sin(angle);
    joystickKnob.style.left = `${joystickOriginX + cx - JOYSTICK_KNOB_SIZE / 2}px`;
    joystickKnob.style.top = `${joystickOriginY + cy - JOYSTICK_KNOB_SIZE / 2}px`;
  }

  function removeJoystickUI(): void {
    if (joystickBase) { joystickBase.remove(); joystickBase = null; }
    if (joystickKnob) { joystickKnob.remove(); joystickKnob = null; }
  }

  // ─── Helpers ──────────────────────────────────────────────────────

  function dist(x1: number, y1: number, x2: number, y2: number): number {
    return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
  }

  function directionKey(dx: number, dy: number): string {
    // 8-directional: use diagonals when both axes are significant
    const ratio = Math.abs(dx) / (Math.abs(dy) + 0.001);
    if (ratio > 2) return dx > 0 ? "\x1b[C" : "\x1b[D"; // clearly horizontal
    if (ratio < 0.5) return dy > 0 ? "\x1b[B" : "\x1b[A"; // clearly vertical
    // Diagonal: Q/X/Z/C keys
    if (dx < 0 && dy < 0) return "q";
    if (dx > 0 && dy < 0) return "x";
    if (dx < 0 && dy > 0) return "z";
    return "c"; // dx > 0 && dy > 0
  }

  function startMoving(key: string): void {
    if (key === currentMoveKey && moveTimer) return; // already moving this direction
    stopMoving();
    currentMoveKey = key;
    onInput(key); // immediate first step
    moveTimer = setInterval(() => {
      if (currentMoveKey) onInput(currentMoveKey);
    }, MOVE_INTERVAL);
  }

  function stopMoving(): void {
    if (moveTimer !== null) {
      clearInterval(moveTimer);
      moveTimer = null;
    }
    currentMoveKey = null;
  }

  function pinchDistance(touches: TouchList): number {
    if (touches.length < 2) return 0;
    const t0 = touches[0]!;
    const t1 = touches[1]!;
    return dist(t0.clientX, t0.clientY, t1.clientX, t1.clientY);
  }

  function getTouchById(touches: TouchList, id: number): Touch | null {
    for (let i = 0; i < touches.length; i++) {
      if (touches[i]!.identifier === id) return touches[i]!;
    }
    return null;
  }

  // ─── Event handlers ───────────────────────────────────────────────

  function onTouchStart(e: TouchEvent): void {
    if ((e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "TEXTAREA") return;

    touchCount = e.touches.length;

    // Pinch zoom: two fingers
    if (touchCount === 2) {
      isPinching = true;
      pinchStartDist = pinchDistance(e.touches);
      stopMoving();
      removeJoystickUI();
      joystickActive = false;
      e.preventDefault();
      return;
    }

    if (touchCount !== 1) { e.preventDefault(); return; }

    const touch = e.changedTouches[0]!;

    // Any single touch starts both a joystick and a potential tap.
    // If the finger lifts quickly without moving, it's a tap.
    // If the finger drags, it's a joystick.
    joystickActive = true;
    joystickTouchId = touch.identifier;
    joystickOriginX = touch.clientX;
    joystickOriginY = touch.clientY;

    tapTouchId = touch.identifier;
    tapStartX = touch.clientX;
    tapStartY = touch.clientY;
    tapStartTime = Date.now();

    e.preventDefault();
  }

  function onTouchMove(e: TouchEvent): void {
    if ((e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "TEXTAREA") return;

    // Pinch handling
    if (isPinching && e.touches.length >= 2) {
      const currentDist = pinchDistance(e.touches);
      if (pinchStartDist > 0) {
        const ratio = currentDist / pinchStartDist;
        if (Math.abs(ratio - 1) > 0.1) {
          onZoom?.(ratio > 1 ? 1 : -1);
          pinchStartDist = currentDist;
        }
      }
      e.preventDefault();
      return;
    }

    // Joystick drag
    if (joystickActive && joystickTouchId !== null) {
      const touch = getTouchById(e.touches, joystickTouchId);
      if (!touch) return;

      const dx = touch.clientX - joystickOriginX;
      const dy = touch.clientY - joystickOriginY;
      const d = Math.sqrt(dx * dx + dy * dy);

      if (d > JOYSTICK_DEADZONE) {
        // Show joystick UI on first drag past deadzone
        if (!joystickBase) {
          createJoystickUI(joystickOriginX, joystickOriginY);
        }
        updateJoystickKnob(dx, dy);
        const key = directionKey(dx, dy);
        startMoving(key);
      } else {
        stopMoving();
      }
    }

    e.preventDefault();
  }

  function onTouchEnd(e: TouchEvent): void {
    if ((e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "TEXTAREA") return;

    if (isPinching) {
      if (e.touches.length < 2) {
        isPinching = false;
      }
      e.preventDefault();
      return;
    }

    for (let i = 0; i < e.changedTouches.length; i++) {
      const touch = e.changedTouches[i]!;

      if (touch.identifier === joystickTouchId) {
        const elapsed = Date.now() - tapStartTime;
        const d = dist(tapStartX, tapStartY, touch.clientX, touch.clientY);
        const wasDragging = currentMoveKey !== null;

        // Stop joystick
        joystickActive = false;
        joystickTouchId = null;
        stopMoving();
        removeJoystickUI();

        // If finger barely moved and was quick, it's a tap
        if (!wasDragging && d < TAP_MAX_MOVE && elapsed < TAP_MAX_MS) {
          if (touchCount >= 2) {
            onInput("/");   // Two-finger tap → chat
          } else {
            // Let onTap handle zone-specific taps; fall back to interact
            const handled = onTap?.(touch.clientX, touch.clientY);
            if (!handled) {
              onInput("e"); // Single tap → interact
            }
          }
        }

        tapTouchId = null;
      }
    }

    touchCount = e.touches.length;
    e.preventDefault();
  }

  // ─── Attach ───────────────────────────────────────────────────────

  element.addEventListener("touchstart", onTouchStart, { passive: false });
  element.addEventListener("touchmove", onTouchMove, { passive: false });
  element.addEventListener("touchend", onTouchEnd, { passive: false });
  element.addEventListener("touchcancel", onTouchEnd, { passive: false });

  return {
    destroy() {
      stopMoving();
      removeJoystickUI();
      element.removeEventListener("touchstart", onTouchStart);
      element.removeEventListener("touchmove", onTouchMove);
      element.removeEventListener("touchend", onTouchEnd);
      element.removeEventListener("touchcancel", onTouchEnd);
    },
  };
}
