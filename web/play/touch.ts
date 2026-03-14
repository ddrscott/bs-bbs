/**
 * Touch gesture system for mobile BBS.
 *
 * Translates touch events into the same key strings that xterm.js produces,
 * so the rest of the game is completely unaware of touch input.
 *
 * Gestures:
 *   Swipe         → arrow key (repeating while held)
 *   Tap           → "e" (interact)
 *   Two-finger tap → "/" (open chat)
 *   Pinch         → zoom (adjusts font size)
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
}

const SWIPE_THRESHOLD = 20; // px minimum to register a swipe
const TAP_MAX_MOVE = 12;    // px — finger can drift this much and still be a tap
const TAP_MAX_MS = 300;     // ms — held longer than this is not a tap
const REPEAT_INITIAL = 200; // ms before first repeat
const REPEAT_INTERVAL = 80; // ms between repeats (fast walk)

export function createTouchController(opts: TouchOptions): TouchController {
  const { element, onInput, onZoom } = opts;

  // ─── State ──────────────────────────────────────────────────────────
  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;
  let touchCount = 0;
  let swiped = false;

  // Movement repeat (virtual d-pad while finger is held)
  let repeatTimer: ReturnType<typeof setTimeout> | null = null;
  let repeatKey: string | null = null;

  // Pinch zoom state
  let pinchStartDist = 0;
  let isPinching = false;

  // ─── Helpers ────────────────────────────────────────────────────────

  function dist(x1: number, y1: number, x2: number, y2: number): number {
    return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
  }

  function directionKey(dx: number, dy: number): string {
    if (Math.abs(dx) > Math.abs(dy)) {
      return dx > 0 ? "\x1b[C" : "\x1b[D"; // right / left
    }
    return dy > 0 ? "\x1b[B" : "\x1b[A"; // down / up
  }

  function startRepeat(key: string): void {
    stopRepeat();
    repeatKey = key;
    onInput(key);
    repeatTimer = setTimeout(() => {
      repeatTimer = setInterval(() => {
        if (repeatKey) onInput(repeatKey);
      }, REPEAT_INTERVAL);
    }, REPEAT_INITIAL);
  }

  function stopRepeat(): void {
    if (repeatTimer !== null) {
      clearTimeout(repeatTimer);
      clearInterval(repeatTimer);
      repeatTimer = null;
    }
    repeatKey = null;
  }

  function pinchDistance(touches: TouchList): number {
    if (touches.length < 2) return 0;
    const t0 = touches[0]!;
    const t1 = touches[1]!;
    return dist(t0.clientX, t0.clientY, t1.clientX, t1.clientY);
  }

  // ─── Event handlers ─────────────────────────────────────────────────

  function onTouchStart(e: TouchEvent): void {
    // Don't interfere with input fields
    if ((e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "TEXTAREA") return;

    touchCount = e.touches.length;

    if (touchCount === 2) {
      // Start pinch tracking
      isPinching = true;
      pinchStartDist = pinchDistance(e.touches);
      stopRepeat();
      e.preventDefault();
      return;
    }

    if (touchCount === 1) {
      const touch = e.touches[0]!;
      touchStartX = touch.clientX;
      touchStartY = touch.clientY;
      touchStartTime = Date.now();
      swiped = false;
      isPinching = false;
    }

    e.preventDefault();
  }

  function onTouchMove(e: TouchEvent): void {
    if ((e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "TEXTAREA") return;

    if (isPinching && e.touches.length >= 2) {
      const currentDist = pinchDistance(e.touches);
      if (pinchStartDist > 0) {
        const ratio = currentDist / pinchStartDist;
        if (Math.abs(ratio - 1) > 0.1) {
          onZoom?.(ratio > 1 ? 1 : -1);
          pinchStartDist = currentDist; // reset for continuous zoom
        }
      }
      e.preventDefault();
      return;
    }

    if (e.touches.length !== 1) return;

    const touch = e.touches[0]!;
    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;
    const d = Math.sqrt(dx * dx + dy * dy);

    if (d > SWIPE_THRESHOLD && !swiped) {
      swiped = true;
      const key = directionKey(dx, dy);
      startRepeat(key);
    } else if (swiped && d > SWIPE_THRESHOLD) {
      // Update direction if finger changes direction significantly
      const key = directionKey(dx, dy);
      if (key !== repeatKey) {
        startRepeat(key);
      }
    }

    e.preventDefault();
  }

  function onTouchEnd(e: TouchEvent): void {
    if ((e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "TEXTAREA") return;

    stopRepeat();

    if (isPinching) {
      isPinching = false;
      e.preventDefault();
      return;
    }

    const elapsed = Date.now() - touchStartTime;

    // Two-finger tap → open chat
    if (touchCount >= 2 && elapsed < TAP_MAX_MS) {
      onInput("/");
      e.preventDefault();
      return;
    }

    if (!swiped && elapsed < TAP_MAX_MS && e.changedTouches.length === 1) {
      const touch = e.changedTouches[0]!;
      const d = dist(touchStartX, touchStartY, touch.clientX, touch.clientY);
      if (d < TAP_MAX_MOVE) {
        // Single tap → interact
        onInput("e");
      }
    }

    touchCount = e.touches.length;
    e.preventDefault();
  }

  // ─── Attach ─────────────────────────────────────────────────────────

  element.addEventListener("touchstart", onTouchStart, { passive: false });
  element.addEventListener("touchmove", onTouchMove, { passive: false });
  element.addEventListener("touchend", onTouchEnd, { passive: false });
  element.addEventListener("touchcancel", onTouchEnd, { passive: false });

  return {
    destroy() {
      stopRepeat();
      element.removeEventListener("touchstart", onTouchStart);
      element.removeEventListener("touchmove", onTouchMove);
      element.removeEventListener("touchend", onTouchEnd);
      element.removeEventListener("touchcancel", onTouchEnd);
    },
  };
}
