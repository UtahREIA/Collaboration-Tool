// Fires a one-off "task completed" celebration (a unicorn + rainbow flying
// across the screen). Safe to call from any client component; it no-ops during
// SSR. The <Celebration/> overlay, mounted once in the app layout, listens for
// this event and plays the animation. Decoupling via a window event keeps the
// many "mark done" call sites (checkbox, board, dialog) from each needing to
// render their own overlay.
export const CELEBRATE_EVENT = "blueprint:celebrate";

// Hit this many completions in a single day and the next celebration is the
// America's Got Talent "golden buzzer" — a gold confetti deluge. Like the show,
// once you've earned it that day every remaining completion stays golden.
export const GOLDEN_BUZZER_AT = 10;

export type CelebrateDetail = { count: number; golden: boolean };

// Per-day completion tally, kept in localStorage so it survives reloads and is
// shared across tabs. Keyed by local date; old days are harmless and get
// overwritten the next time that date comes round. Any storage failure (private
// window, blocked site data) degrades to a plain, non-golden celebration.
function bumpDailyCount(): number {
  try {
    const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local
    const key = `blueprint:celebrate:count:${today}`;
    const next = (parseInt(window.localStorage.getItem(key) || "0", 10) || 0) + 1;
    window.localStorage.setItem(key, String(next));
    return next;
  } catch {
    return 0;
  }
}

export function celebrate() {
  if (typeof window === "undefined") return;
  try {
    const count = bumpDailyCount();
    const detail: CelebrateDetail = { count, golden: count >= GOLDEN_BUZZER_AT };
    window.dispatchEvent(new CustomEvent(CELEBRATE_EVENT, { detail }));
  } catch {
    /* animation is a nicety; never let it break a completion */
  }
}
