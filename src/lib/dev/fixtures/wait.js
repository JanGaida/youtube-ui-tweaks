// @ts-check
/**
 * Declarative readiness primitives for the fixture-capture engine.
 *
 * ! JavaScript + JSDoc so the same code runs in the browser bundle and under Vitest without a
 *   build step (see `catalog.js` for the rationale).
 *
 * The old engine waited a fixed 1 s after `yt-navigate-finish`; YouTube grids lazy-load and shed
 * nodes for a while after that event, so new scenes either captured too early or needed code
 * changes. Scenes now declare `waitFor` + `settleMs` and these helpers evaluate that contract.
 */

/**
 * @typedef {import("./types").CaptureRequirement} CaptureRequirement
 * @typedef {import("./types").WaitSpec} WaitSpec
 */

/**
 * Evaluates declarative guards against a document.
 *
 * @param {Document} doc
 * @param {CaptureRequirement[]} [requires]
 * @returns {string[]} Labels of the guards that do NOT hold; empty = all guards passed.
 */
export function evaluateRequires(doc, requires = []) {
    /** @type {string[]} */
    const unmet = [];
    for (const req of requires) {
        const count = doc.querySelectorAll(req.selector).length;
        // * A pure upper bound (e.g. logged-out: maxCount 0) defaults to min 0, not 1.
        const min = req.minCount ?? (req.maxCount !== undefined ? 0 : 1);
        const max = req.maxCount ?? Number.POSITIVE_INFINITY;
        if (count < min || count > max) {
            const expectation =
                max === Number.POSITIVE_INFINITY ? `>= ${min}` : min === max ? `= ${min}` : `${min}..${max}`;
            unmet.push(`${req.label} (${req.selector}: ${count}, erwartet ${expectation})`);
        }
    }
    return unmet;
}

/**
 * Polls guards until they all hold or the timeout elapses.
 *
 * * Guards describe the page state (login avatar, membership badge). Masthead chrome renders
 *   slightly after `yt-navigate-finish`, so an immediate check would block a valid page.
 *
 * @param {Document} doc
 * @param {CaptureRequirement[]} [requires]
 * @param {number} [timeoutMs]
 * @param {number} [pollMs]
 * @returns {Promise<string[]>} Unmet guard labels after the wait (empty = pass).
 */
export async function waitForRequires(doc, requires = [], timeoutMs = 3000, pollMs = 100) {
    if (requires.length === 0) return [];
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const unmet = evaluateRequires(doc, requires);
        if (unmet.length === 0) return [];
        if (Date.now() >= deadline) return unmet;
        await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
}

/**
 * Polls a selector until it reaches `minCount` matches or the timeout elapses.
 *
 * @param {Document} doc
 * @param {WaitSpec} spec
 * @param {number} [pollMs]
 * @returns {Promise<boolean>} True when the condition was met before the timeout.
 */
export function waitFor(doc, spec, pollMs = 100) {
    const min = spec.minCount ?? 1;
    const timeoutMs = spec.timeoutMs ?? 15000;
    const matches = () => doc.querySelectorAll(spec.selector).length >= min;

    return new Promise((resolve) => {
        if (matches()) {
            resolve(true);
            return;
        }
        const deadline = Date.now() + timeoutMs;
        const tick = () => {
            if (matches()) {
                resolve(true);
                return;
            }
            if (Date.now() >= deadline) {
                resolve(false);
                return;
            }
            setTimeout(tick, pollMs);
        };
        setTimeout(tick, pollMs);
    });
}

/**
 * Waits until the given roots have stopped mutating for `quietMs`.
 *
 * Observes only the capture roots (not `document.body`): watch pages and live feeds mutate
 * constantly, so a body-wide observer would never settle. No roots = already settled.
 *
 * @param {Element[]} roots
 * @param {number} quietMs
 * @param {number} [timeoutMs]
 * @returns {Promise<boolean>} True when a quiet window was observed, false on timeout.
 */
export function settle(roots, quietMs, timeoutMs = 10000) {
    if (quietMs <= 0 || roots.length === 0) return Promise.resolve(true);

    return new Promise((resolve) => {
        let settled = false;
        let quietTimer = /** @type {ReturnType<typeof setTimeout> | null} */ (null);
        const observer = new MutationObserver(() => restartQuietTimer());
        const settleNow = () => {
            if (settled) return;
            settled = true;
            observer.disconnect();
            if (quietTimer !== null) clearTimeout(quietTimer);
            clearTimeout(hardTimer);
            resolve(true);
        };
        const restartQuietTimer = () => {
            if (settled) return;
            if (quietTimer !== null) clearTimeout(quietTimer);
            quietTimer = setTimeout(settleNow, quietMs);
        };
        const hardTimer = setTimeout(() => {
            if (settled) return;
            settled = true;
            observer.disconnect();
            if (quietTimer !== null) clearTimeout(quietTimer);
            resolve(false);
        }, timeoutMs);

        for (const root of roots) {
            observer.observe(root, { childList: true, subtree: true, attributes: true, characterData: true });
        }
        restartQuietTimer();
    });
}
