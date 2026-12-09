import log, { isDebugEnabled, SCOPES } from "./log";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: layout-version — cheap invalidation token for measured passes
// ─────────────────────────────────────────────────────────────────────────────
// * The observer pass can run up to 5×/s on live YouTube. Measured features (title-inset,
//   meta-split, clamp-release marking) force synchronous layout, so they must not do that on
//   every pass. This module carries a monotonic token plus a measure gate:
//
//     observer ──(grid-relevant mutation / resize / SPA nav)──▶ markLayoutDirty()
//                                                                    │  version++
//     measured pass ── createMeasureGate(...).shouldRun(incremental) │
//                       ├─ version changed            → measure
//                       ├─ safety interval elapsed    → measure (attribute-only changes)
//                       └─ otherwise                  → skip (no layout reads at all)
//
// ! Never bump the version for mutations that cannot change grid geometry (e.g. player
//   internals) — that defeats the gate.

let version = 0;

/** Marks the measured layout as dirty: the next incremental pass must re-measure. */
export function markLayoutDirty(): void {
    version++;
}

/** @returns The current layout version. */
export function getLayoutVersion(): number {
    return version;
}

/** Gate returned by {@link createMeasureGate}. */
export interface MeasureGate {
    /**
     * Decides whether a measured pass must run now.
     *
     * @param incremental - When falsy the pass always runs (direct/test callers).
     * @returns True when the caller should measure.
     */
    shouldRun(incremental: boolean | undefined): boolean;
    /** Forces the next incremental pass to run (restore / kill-switch path). */
    reset(): void;
}

/**
 * Creates a gate for one measured pass.
 *
 * @param safetyMs - Maximum staleness for attribute-only changes the observer cannot see
 *                   (e.g. YouTube toggling `hidden`/`class` without a childList mutation).
 * @returns The gate.
 */
export function createMeasureGate(safetyMs: number): MeasureGate {
    let lastVersion = -1;
    let lastRunAt = 0;
    return {
        shouldRun(incremental: boolean | undefined): boolean {
            const now = Date.now();
            if (!incremental) {
                lastVersion = getLayoutVersion();
                lastRunAt = now;
                // * Debug measurement basis: count measured passes and why the gate opened.
                if (isDebugEnabled()) log.debug(SCOPES.RUN, "measure gate open", { safetyMs, reason: "forced" });
                return true;
            }
            const current = getLayoutVersion();
            const versionChanged = current !== lastVersion;
            const safetyElapsed = now - lastRunAt >= safetyMs;
            if (versionChanged || safetyElapsed) {
                lastVersion = current;
                lastRunAt = now;
                if (isDebugEnabled()) {
                    log.debug(SCOPES.RUN, "measure gate open", {
                        safetyMs,
                        reason: versionChanged ? "version" : "safety",
                    });
                }
                return true;
            }
            return false;
        },
        reset(): void {
            lastVersion = -1;
            lastRunAt = 0;
        },
    };
}
