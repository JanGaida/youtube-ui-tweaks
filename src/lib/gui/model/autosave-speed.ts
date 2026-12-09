// ─────────────────────────────────────────────────────────────────────────────
// MARK: Autosave speed — canonical steps + nearest/next mapping
// ─────────────────────────────────────────────────────────────────────────────
// * Three canonical delays drive the header stopwatch; the persisted value stays
//   `gui.autosaveDelayMs`, so imports and profiles with custom values keep working.
// * Legacy/custom values stay valid: the control maps them to the nearest step, and the next
//   click advances from that step (ties round up to the calmer autosave).

/** The three speed states, in cycle order. */
export const AUTOSAVE_SPEEDS = [
    { id: "fast", ms: 1000 },
    { id: "normal", ms: 2000 },
    { id: "slow", ms: 5000 },
] as const;

/** Identifier of one canonical speed step. */
export type AutosaveSpeedId = (typeof AUTOSAVE_SPEEDS)[number]["id"];
/** One canonical speed step. */
export type AutosaveSpeedStep = (typeof AUTOSAVE_SPEEDS)[number];

/**
 * Nearest canonical step for a persisted delay.
 *
 * * Ties prefer the LATER step (1500 → normal, 3500 → slow) — a custom value in the middle
 *   rounds up to the calmer autosave.
 *
 * @param ms - Persisted `gui.autosaveDelayMs` (any value; non-numbers map to "normal").
 * @returns The nearest canonical step.
 */
export function nearestAutosaveSpeed(ms: unknown): AutosaveSpeedStep {
    if (typeof ms !== "number" || !Number.isFinite(ms)) return AUTOSAVE_SPEEDS[1];
    let best: AutosaveSpeedStep = AUTOSAVE_SPEEDS[0];
    for (const step of AUTOSAVE_SPEEDS) {
        if (Math.abs(step.ms - ms) <= Math.abs(best.ms - ms)) best = step;
    }
    return best;
}

/**
 * Delay of the step AFTER the nearest one (slow wraps to fast).
 *
 * @param ms - Persisted `gui.autosaveDelayMs` (any value).
 * @returns The next canonical delay in ms.
 */
export function nextAutosaveDelay(ms: unknown): number {
    const current = nearestAutosaveSpeed(ms);
    const index = AUTOSAVE_SPEEDS.indexOf(current);
    return AUTOSAVE_SPEEDS[(index + 1) % AUTOSAVE_SPEEDS.length].ms;
}
