// ─────────────────────────────────────────────────────────────────────────────
// MARK: Motion — reduced-motion-aware scroll behavior
// ─────────────────────────────────────────────────────────────────────────────
// * The v12 prototype scrolls the chip track and the content smoothly unless the user asks
//   for reduced motion. Keep one helper so every shell scroll behaves identically.

/**
 * Returns the scroll behavior for programmatic shell scrolls.
 *
 * @returns `"smooth"` by default, `"auto"` when `prefers-reduced-motion: reduce` is set.
 */
export function motionBehavior(): ScrollBehavior {
    return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth";
}
