import type { Settings } from "./settings";
import log, { isDebugEnabled, SCOPES } from "./log";
import { createMeasureGate } from "./layout-version";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: title-inset — measured symmetric inset for centered grid titles
// ─────────────────────────────────────────────────────────────────────────────
// * Centering a title inside the lockup metadata host is NOT expressible in CSS alone: the text
//   column's left side is narrowed by the avatar and its right side by the host width — both
//   unknown. `text-align: center` centers inside that column, so the visual axis shifts by half
//   the difference between the two side insets.
// * The menu wrapper is ABSOLUTE (`.ytLockupMetadataViewModelMenuButton`, kevlar_base verified
//   2026-12-07): it is an overlay, NOT an in-flow column inset. YouTube reserves its native gutter
//   with `.ytLockupMetadataViewModelHasMenuButton …Title { padding-right: 24px }`; centered CSS
//   zeroes that anchor padding, and the optional `reserveSpace` axis adds the explicit
//   TextContainer gutter instead.
//
//   ┌──────────────── host ────────────────┐
//   │ [avatar] [──── text column ────] [⋮] │
//   │          L                      R    │
//   └──────────────────────────────────────┘
//   axis = L + (W − R − L) / 2            ≠ W / 2   while L ≠ R
//
// * This pass measures the REAL insets of the text column per grid item and pads the SMALLER side up
//   to the larger one → equal effective insets → the text box is centered on the card axis.
// * No ResizeObserver: the insets depend on avatar/button geometry (fixed px or setting-driven),
//   never on the card width. Presence/size changes always arrive as DOM mutations, which already
//   trigger the observer pass that re-runs this one.
// * ADR 0001 deviation: a measured LENGTH cannot travel in a marker attribute, so the value is an
//   inline custom property; the marker only mirrors the raw measurement for debugging.

/** CSS custom property carrying the measured left padding (px). */
export const INSET_LEFT_PROP = "--yt-tweaks-inset-left";

/** CSS custom property carrying the measured right padding (px). */
export const INSET_RIGHT_PROP = "--yt-tweaks-inset-right";

/** Debug marker holding the raw measurement (`<inset-left>|<inset-right>`). */
export const INSET_MARKER = "data-yt-tweaks-title-inset";

/**
 * Gate that keeps the measured pass off the per-mutation hot path.
 *
 * * Incremental calls (registry pass) re-measure only when the layout version changed; the
 *   safety interval covers attribute-only presence changes the observer cannot see.
 */
const measureGate = createMeasureGate(1500);

/** Lockup metadata hosts inside grid cards — the only surface this pass owns. */
const HOST_SELECTOR = "ytd-rich-item-renderer .ytLockupMetadataViewModelHost";

/** Text column between avatar and menu button — the measurement anchor. */
const TEXT_CONTAINER_SELECTOR = ".ytLockupMetadataViewModelTextContainer";

/** One host's raw geometry from the read phase. */
interface Measurement {
    host: HTMLElement;
    left: number;
    right: number;
}

/**
 * Rounds to one decimal — sub-pixel geometry must not be quantized to whole px.
 *
 * @param value - Raw pixel value.
 * @returns Value rounded to 0.1px.
 */
function round1(value: number): number {
    return Math.round(value * 10) / 10;
}

/**
 * Computes the padding needed on each side so both effective insets become equal.
 *
 * * Box math: the text column box is `[L, W − R]`. Padding `A` (left) / `B` (right) centers the
 *   content when `A − B = R − L`, so exactly ONE side is padded by `|R − L|` and the other stays 0.
 *   Symmetric padding on an already asymmetric box would NOT center it.
 *
 * @param left  - Inset from the host's left edge to the text column.
 * @param right - Inset from the text column to the host's right edge.
 * @returns Padding in px for both sides (exactly one of them is 0).
 */
export function computeTitleInsets(left: number, right: number): { left: number; right: number } {
    return {
        left: round1(Math.max(0, right - left)),
        right: round1(Math.max(0, left - right)),
    };
}

/** Removes the measured properties and the debug marker from every host. */
export function restoreTitleInset(): void {
    measureGate.reset();
    document.querySelectorAll<HTMLElement>(`[${INSET_MARKER}]`).forEach((host) => {
        host.style.removeProperty(INSET_LEFT_PROP);
        host.style.removeProperty(INSET_RIGHT_PROP);
        host.removeAttribute(INSET_MARKER);
    });
}

/**
 * Measures every grid item's text-column insets and publishes the symmetric padding.
 *
 * Two phases (all rect reads, then all style writes) so the pass cannot thrash layout between
 * items. Writes only happen when a value actually changes — scroll passes re-measure but do not
 * touch the DOM.
 *
 * * Incremental calls are gated on the layout version (see layout-version.ts): a pass that only
 *   carried unrelated DOM churn skips the 2 rect reads per card entirely.
 *
 * @param settings - The current settings (styling slice decides whether centering is active).
 * @param opts     - `incremental: true` for registry/observer passes (gate applies).
 */
export function runTitleInset(settings: Settings, opts?: { incremental?: boolean }): void {
    const styling = settings.styling;
    const centered = styling.titleAlign === "center" || styling.metaAlign === "center";
    if (!styling.enabled || !centered) {
        restoreTitleInset();
        return;
    }
    if (!measureGate.shouldRun(opts?.incremental)) return;

    const measurements: Measurement[] = [];
    for (const host of document.querySelectorAll<HTMLElement>(HOST_SELECTOR)) {
        const column = host.querySelector<HTMLElement>(TEXT_CONTAINER_SELECTOR);
        if (!column) continue;
        const hostRect = host.getBoundingClientRect();
        // * Offscreen/unrendered hosts (display:none, virtualization) measure 0 — keep their last
        //   value; the next pass after they render updates it.
        if (hostRect.width <= 0) continue;
        const columnRect = column.getBoundingClientRect();
        measurements.push({
            host,
            left: columnRect.left - hostRect.left,
            right: hostRect.right - columnRect.right,
        });
    }

    let changed = 0;
    for (const { host, left, right } of measurements) {
        const pad = computeTitleInsets(left, right);
        const nextLeft = `${pad.left}px`;
        const nextRight = `${pad.right}px`;
        if (host.style.getPropertyValue(INSET_LEFT_PROP) !== nextLeft) {
            host.style.setProperty(INSET_LEFT_PROP, nextLeft);
            changed++;
        }
        if (host.style.getPropertyValue(INSET_RIGHT_PROP) !== nextRight) {
            host.style.setProperty(INSET_RIGHT_PROP, nextRight);
            changed++;
        }
        const nextMarker = `${round1(left)}|${round1(right)}`;
        if (host.getAttribute(INSET_MARKER) !== nextMarker) host.setAttribute(INSET_MARKER, nextMarker);
    }

    if (isDebugEnabled()) {
        log.debug(SCOPES.RUN, "title inset measured", { hosts: measurements.length, changed });
    }
}
