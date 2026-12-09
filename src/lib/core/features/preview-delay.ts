import type { Feature, ValidationError } from "../feature.types";
import type { PageCtx } from "../page";
import {
    PREVIEW_DELAY_CUSTOM_MAX,
    PREVIEW_DELAY_CUSTOM_MIN,
    PREVIEW_DELAY_PRESET_MS,
    isPreviewDelayPreset,
    type PreviewDelaySettings,
} from "../settings";
import log, { SCOPES } from "../log";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: preview-delay feature — delay the inline hover-preview player on grid items
// ─────────────────────────────────────────────────────────────────────────────
// * YouTube's inline preview is a GLOBAL element (`#video-preview`, always in the DOM, hidden
//   until hover). On hover, YT's Polymer logic populates a `<video>` inside it ~86ms after the
//   `ytSpecTouchFeedbackShapeHovered` class flips on (measured 2026-08-28 via live traces).
// * This feature ADDS a configurable delay on top of the native ~86ms — it cannot make the
//   preview appear faster.
//
// * Mechanism (first JS-listener feature in this codebase):
//   1. CSS gate: the registry stylesheet emits
//      `html[data-yt-tweaks-preview-gate] #video-preview { visibility: hidden !important; }`.
//      The `applyGate`/`liftGate` helpers only toggle that attribute on `document.documentElement`
//      — this hides the preview while keeping it in the render tree (the <video> can buffer while
//      invisible). Lifted by the timer.
//   2. JS hover-timer: per-item `pointerenter` listeners (capture phase). On enter, apply the
//      gate + start `setTimeout(delayMs)`. On expiry, REMOVE the gate so the preview is visible.
//   3. NO pointerleave re-arm: the inline preview runs as a SEPARATE overlay that intercepts
//      pointer events once it appears (see the always-on hover reveal rationale in dim-watched.ts).
//      A pointerleave handler would fire the instant the overlay shows → re-apply the gate →
//      preview vanishes → stuck. Instead, the gate is re-applied on the NEXT pointerenter of
//      any item (in the enter handler).
//   4. Same-card re-entry guard: the item's capture-phase pointerenter also fires for nested
//      boundary crossings (thumbnail → title → metadata) and when the pointer leaves the
//      `#video-preview` overlay for the same card. Both are ignored — the pending delay or the
//      visible preview keeps running; only an arrival from outside the card restarts it.
//
// * Attribute-driven gate (registry aggregated stylesheet):
//   The CSS rule is constant (one attribute selector), so the registry can re-emit it on every
//   throttled pass without clobbering state. The gate state itself lives on
//   `document.documentElement` as `data-yt-tweaks-preview-gate`, which survives stylesheet
//   regeneration and is removed by `restore()`.
//
// ! Idempotency: `run()` is called repeatedly by the throttled MutationObserver. Each item is
//   marker-guarded (`data-yt-tweaks-preview`) so listeners attach only once. `restore()` tears
//   everything down (markers, listeners via WeakMap, timers, gate attribute). `run()` reconciles
//   too: the off path restores, and an idle on-pass drops a stale gate attribute.

/** Selector for the grid item renderer (regular video lockups, not shorts shelves). */
const ITEM_SELECTOR = "ytd-rich-item-renderer";
/** Selector for YouTube's global inline-preview container (always in the DOM, hidden until hover). */
const PREVIEW_SELECTOR = "#video-preview";

/** Marker attribute on ytd-rich-item-renderer (idempotency: listeners attach only once). */
const MARKER_ATTR = "data-yt-tweaks-preview";
/** Marker values: "armed" = listeners attached, gate-ready; "pending" = timer running; "shown" = gate lifted. */
const MARKER_ARMED = "armed";
const MARKER_PENDING = "pending";
const MARKER_SHOWN = "shown";

/** Document-level gate attribute (`document.documentElement`); hides the preview while gated. */
const GATE_ATTR = "data-yt-tweaks-preview-gate";
/** The CSS rule emitted by `css()`; keyed off the gate attribute (kept in the render tree). */
const GATE_CSS = `html[${GATE_ATTR}] ${PREVIEW_SELECTOR} { visibility: hidden !important; }`;

/**
 * Resolves the effective preview delay from the preset pair.
 *
 * * Unknown/corrupt presets fail safe to 0 (native) — never gate on a value the user did not
 *   pick. A custom value is clamped to the declared stepper range.
 *
 * @param cfg - The previewDelay settings slice.
 * @returns Delay in ms added on top of the native hover delay (0 = off).
 */
export function resolvePreviewDelayMs(cfg: PreviewDelaySettings): number {
    if (cfg.preset === "custom") {
        if (typeof cfg.customMs !== "number" || !Number.isFinite(cfg.customMs)) return 0;
        return Math.min(PREVIEW_DELAY_CUSTOM_MAX, Math.max(PREVIEW_DELAY_CUSTOM_MIN, cfg.customMs));
    }
    if (!isPreviewDelayPreset(cfg.preset)) return 0;
    return PREVIEW_DELAY_PRESET_MS[cfg.preset];
}

// ── Module-level live state ───────────────────────────────────────────────────
// * Tracked listeners per item (for teardown in restore). WeakMap so GC can reclaim detached items.
// * pendingTimers: active timers keyed by item, cleared on restore.
// * gateLifted: true once a timer has fired and the gate was removed (preview visible). Stays
//   true until the next pointerenter re-applies the gate for a fresh delay. Prevents the throttled
//   MutationObserver's run() from re-hiding the preview while it's showing.
// * activeItem: the item whose timer is pending or whose preview is currently showing. Used to
//   distinguish a real card change from the preview overlay handing the pointer back to the SAME
//   card (thumbnail → title/metadata), which fires a fresh pointerenter on the item.
const listeners = new WeakMap<HTMLElement, { enter: (e: PointerEvent) => void }>();
const pendingTimers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
let gateLifted = false;
let activeItem: HTMLElement | null = null;

/**
 * Applies the gate (idempotent — the attribute is a set).
 */
function applyGate(): void {
    document.documentElement.setAttribute(GATE_ATTR, "");
}

/**
 * Lifts the gate (idempotent — `removeAttribute` is a no-op when absent).
 */
function liftGate(): void {
    document.documentElement.removeAttribute(GATE_ATTR);
}

/**
 * Validates the preview-delay slice: preset must be a known state; customMs must be a finite
 * number inside the declared stepper range.
 *
 * @param slice - The previewDelay settings slice.
 * @returns Validation errors (empty when all valid).
 */
function validatePreviewDelay(slice: unknown): ValidationError[] {
    const s = slice as PreviewDelaySettings;
    const errors: ValidationError[] = [];
    if (!isPreviewDelayPreset(s.preset)) {
        errors.push({
            path: "previewDelay.preset",
            message: "Must be one of: off, short, normal, long, custom",
        });
    }
    if (
        typeof s.customMs !== "number" ||
        !Number.isFinite(s.customMs) ||
        s.customMs < PREVIEW_DELAY_CUSTOM_MIN ||
        s.customMs > PREVIEW_DELAY_CUSTOM_MAX
    ) {
        errors.push({
            path: "previewDelay.customMs",
            message: `Must be a number between ${PREVIEW_DELAY_CUSTOM_MIN} and ${PREVIEW_DELAY_CUSTOM_MAX} (ms)`,
        });
    }
    return errors;
}

/**
 * Arms a single grid item: attaches pointerenter listener (marker-guarded, once).
 *
 * ! No pointerleave re-arm: the inline preview runs as a SEPARATE overlay that intercepts pointer
 *   events once it appears (see the always-on hover reveal rationale in dim-watched.ts). A pointerleave
 *   handler would fire the instant the overlay shows → re-apply the gate → preview vanishes →
 *   permanently stuck. The gate is re-applied ONLY on the next pointerenter of any item (in the
 *   enter handler below).
 *
 * ! Same-card re-entry: the item's capture-phase pointerenter fires for every nested boundary
 *   crossing (thumbnail → title → metadata), and the preview overlay is outside the item subtree,
 *   so leaving it for the same card also fires a fresh enter. Neither is a real card change.
 *   The enter handler ignores a `relatedTarget` inside the item (any phase) and a `relatedTarget`
 *   inside `#video-preview` (while the gate is lifted for this very item). Only an arrival from
 *   outside the card restarts the delay.
 *
 * @param item  - The ytd-rich-item-renderer element.
 * @param delayMs - The delay in ms to wait before lifting the gate on hover.
 */
function armItem(item: HTMLElement, delayMs: number): void {
    // * Already armed — skip (idempotency).
    if (item.hasAttribute(MARKER_ATTR)) return;

    const enter = (e: PointerEvent): void => {
        // * Capture-phase pointerenter fires for EVERY nested boundary crossing inside this card
        //   (thumbnail → title → metadata). Coming from a descendant means the pointer never left
        //   the card: the pending delay or the visible preview must keep running untouched.
        const from = e.relatedTarget as Node | null;
        if (item === activeItem && from instanceof Node && item.contains(from)) return;
        // * The preview overlay is body-level; leaving it for the same card's metadata fires a
        //   fresh pointerenter on the item with the overlay as relatedTarget. Keep the visible
        //   preview and its lifted gate as well.
        if (gateLifted && item === activeItem && from instanceof Node) {
            const preview = document.querySelector<HTMLElement>(PREVIEW_SELECTOR);
            if (preview && (from === preview || preview.contains(from))) return;
        }

        // * Clear ALL pending timers, not just this item's: the gate is a single GLOBAL element.
        //   Hover item A (timer running), move to item B: A's timer would fire after A's
        //   remaining delay and lift the gate — B's preview would appear early. Every enter
        //   restarts the delay cleanly.
        // ! Reset each cancelled item's marker back to ARMED — a stale "pending" marker makes
        //   debug output lie about the item state even though the listener is still attached.
        for (const [pendingItem, timer] of pendingTimers) {
            clearTimeout(timer);
            pendingItem.setAttribute(MARKER_ATTR, MARKER_ARMED);
        }
        pendingTimers.clear();
        activeItem = item;
        // * Re-apply the gate on every enter (covers: first hover, AND re-hover after a prior
        //   preview showed + mouse left + came back). The gate must be active during the delay.
        applyGate();
        gateLifted = false;
        item.setAttribute(MARKER_ATTR, MARKER_PENDING);

        const timer = setTimeout(() => {
            pendingTimers.delete(item);
            // * Delay elapsed — lift the gate so the preview becomes visible.
            liftGate();
            gateLifted = true;
            item.setAttribute(MARKER_ATTR, MARKER_SHOWN);
            log.debug(SCOPES.PREVIEW, "gate lifted", { delayMs });
        }, delayMs);
        pendingTimers.set(item, timer);
    };

    listeners.set(item, { enter });
    item.addEventListener("pointerenter", enter, true);
    item.setAttribute(MARKER_ATTR, MARKER_ARMED);
}

/**
 * Runs the preview-delay listener-attachment pass on all grid items.
 *
 * ! Reconciling: the off path actively restores (markers/listeners/timers/attribute) instead of
 *   early-returning, so a live-apply that disables the feature leaves no mutation behind.
 * Idempotent per item via the marker attribute.
 *
 * @param ctx - The page context (provides settings).
 */
function previewDelayRun(ctx: PageCtx): void {
    const delayMs = resolvePreviewDelayMs(ctx.settings.previewDelay);
    if (delayMs === 0) {
        restorePreviewDelay();
        return;
    }
    // * The gate only matters while a timer is pending or the preview is showing. With neither,
    //   an attribute left over from a previous page/settings state is stale. ! The throttled
    //   MutationObserver calls run() repeatedly; a blind applyGate() here would re-hide a preview
    //   after its timer lifted the gate.
    if (!gateLifted && pendingTimers.size === 0) liftGate();
    document.querySelectorAll<HTMLElement>(ITEM_SELECTOR).forEach((item) => {
        armItem(item, delayMs);
    });
}

/**
 * Restores all preview-delay state: removes markers, listeners, timers, and the gate attribute.
 *
 * Called before a re-run on settings change (live-apply) or when the feature is disabled.
 * ~ Note: listeners are stored in a WeakMap; detached/GC'd items are naturally reclaimed. For
 *   items still in the DOM, the marker attribute identifies armed items for explicit cleanup.
 * ! The gate attribute lives on `document.documentElement` outside `#yt-tweaks-css`, so it also
 *   survives stylesheet regeneration and must be removed here explicitly.
 */
export function restorePreviewDelay(): void {
    // * Clear all pending timers.
    for (const timer of pendingTimers.values()) clearTimeout(timer);
    pendingTimers.clear();
    gateLifted = false;
    activeItem = null;

    // * Remove listeners from all currently-marked items still in the DOM.
    document.querySelectorAll<HTMLElement>(`[${MARKER_ATTR}]`).forEach((item) => {
        const l = listeners.get(item);
        if (l) {
            item.removeEventListener("pointerenter", l.enter, true);
            listeners.delete(item);
        }
        item.removeAttribute(MARKER_ATTR);
    });

    // * Remove the gate attribute.
    liftGate();
}

/**
 * preview-delay CSS behavior: emits the attribute-keyed gate rule.
 *
 * * The rule is constant, so re-emitting it on every registry pass is safe; the gate STATE is
 *   the document attribute (see module header), not the stylesheet.
 *
 * @returns The single gate rule.
 */
function previewDelayCss(): string[] {
    return [GATE_CSS];
}

/**
 * Preview-delay feature: delays YouTube's inline hover-preview player by a configurable duration.
 *
 * * DOM-Fixture: __fixtures__/home-grid-item.fixture.html (yt-touch-feedback-shape → hover class).
 * * First JS-listener feature: per-item pointerenter + setTimeout gate control (NO pointerleave —
 *   the preview overlay would instantly re-trigger it; see armItem). Internal boundary crossings
 *   and overlay re-entries onto the same card are ignored, so thumbnail ↔ title/metadata never
 *   restarts the delay.
 * * Gate is a document attribute (`data-yt-tweaks-preview-gate`) keyed into a constant registry
 *   CSS rule; the attribute survives stylesheet regeneration, so re-emits cannot clobber it.
 */
export const previewDelayFeature: Feature = {
    id: "preview-delay",
    settingsPath: "previewDelay",
    areaKey: "zones.thumbnail",
    pages: {
        home: { css: previewDelayCss, run: previewDelayRun, restore: restorePreviewDelay },
        subscriptions: { css: previewDelayCss, run: previewDelayRun, restore: restorePreviewDelay },
        channel: { css: previewDelayCss, run: previewDelayRun, restore: restorePreviewDelay },
    },
    liveApplyKeys: ["previewDelay.preset", "previewDelay.customMs"],
    validate: validatePreviewDelay,
};
