// Fires a one-off "task completed" celebration (a unicorn + rainbow flying
// across the screen). Safe to call from any client component; it no-ops during
// SSR. The <Celebration/> overlay, mounted once in the app layout, listens for
// this event and plays the animation. Decoupling via a window event keeps the
// many "mark done" call sites (checkbox, board, dialog) from each needing to
// render their own overlay.
export const CELEBRATE_EVENT = "blueprint:celebrate";

export function celebrate() {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(CELEBRATE_EVENT));
  } catch {
    /* animation is a nicety; never let it break a completion */
  }
}
