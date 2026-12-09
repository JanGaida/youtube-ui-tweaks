import type { Settings } from "./settings";
import type { PageCtx } from "./page";
import { getPageCtx, updatePageCtxSettings, buildPageCtx } from "./page";
import {
    runAll as registryRunAll,
    generateCSS as registryGenerateCSS,
    scheduleLiveApply as registryScheduleLiveApply,
    flushLiveApply as registryFlushLiveApply,
    restoreAll as registryRestoreAll,
} from "./registry";
import log, { isDebugEnabled, SCOPES, nextRunId, withLogContext, toErrorInfo } from "./log";
import { injectCSSString } from "./css";
import { markLayoutDirty } from "./layout-version";
import { bumpSettingsRevision } from "./settings-revision";
import { applyNow, resetNextCore, scheduleApply, startNextCore, stopNextCore } from "./next";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Observer — thin dispatcher over the FeatureRegistry + PageContext
// ─────────────────────────────────────────────────────────────────────────────
// * Replaces the hardcoded runOnce body and live-apply key switch with registry dispatch.
//   runAll() builds a PageCtx from the current settings + page, then delegates to
//   registry.runAll. scheduleLiveApply delegates to registry.scheduleLiveApply (key-driven
//   restore via feature liveApplyKeys). The legacy currentSettings/currentLocale refs are kept
//   for the Debug-tab status display and store sync.

/** Mutable ref holding the current settings; updated by the store, read for status display. */
export let currentSettings: Settings | null = null;
/** Mutable ref holding the current content locale; kept in sync with the PageContext. */
export let currentLocale = "de";

/** Updates the observer's current-settings reference and the PageContext settings. */
export function setCurrentSettings(s: Settings): void {
    currentSettings = s;
    updatePageCtxSettings(s);
    // * Single choke point for every store mutation path (setByPath/load/import/snapshot/
    //   remote adopt) — invalidates the next-core CSS key without serializing the tree.
    bumpSettingsRevision();
}

/** Updates the observer's current-locale reference (display only — PageContext owns the truth). */
export function setCurrentLocale(l: string): void {
    currentLocale = l;
}

let observer: MutationObserver | null = null;

/**
 * Builds the context handed to the next core (settings are the live ref).
 *
 * @returns The page context, or null while settings are not loaded.
 */
function nextCtx(): PageCtx | null {
    if (!currentSettings) return null;
    try {
        return { ...getPageCtx(), settings: currentSettings };
    } catch {
        return buildPageCtx(currentSettings);
    }
}

/**
 * Reports whether the MutationObserver is currently observing.
 *
 * @returns True if the observer is running.
 */
export function isObserverRunning(): boolean {
    return observer !== null;
}

// * requestIdleCallback with setTimeout fallback — runs when idle, never blocks rendering.
function runIdle(fn: () => void): void {
    if (typeof requestIdleCallback === "function") requestIdleCallback(fn, { timeout: 300 });
    else setTimeout(fn, 100);
}

// * Throttle with leading+trailing edge and max-wait. A pure trailing debounce would never fire
//   during continuous scrolling, leaving lazy-loaded promo shelves visible.
// * Module-level timer state (not a closure) so stopObserver() can cancel a pending
//   trailing-edge pass — otherwise a mutation queued just before the kill-switch flips
//   re-mutates the DOM AFTER restoreAll().
const THROTTLE_MS = 200;
let throttleTimer: ReturnType<typeof setTimeout> | null = null;
let lastRun = 0;
const runOnce = (): void => {
    runIdle(() => {
        // * Kill-switch gate: a pass scheduled before setTweaksEnabled(false) must not fire
        //   after stopObserver() + restoreAll() and re-mutate the "clean" DOM.
        if (!currentSettings || currentSettings.system.tweaksEnabled === false) return;
        runAll();
    });
};
function throttledRunAll(): void {
    if (!document.body) return;
    const now = Date.now();
    const remaining = THROTTLE_MS - (now - lastRun);
    if (remaining <= 0) {
        if (throttleTimer) {
            clearTimeout(throttleTimer);
            throttleTimer = null;
        }
        lastRun = now;
        runOnce();
    } else if (!throttleTimer) {
        throttleTimer = setTimeout(() => {
            throttleTimer = null;
            lastRun = Date.now();
            runOnce();
        }, remaining);
    }
}

/**
 * Requests a full layout refresh: marks the measured passes dirty and schedules a throttled
 * run-all.
 *
 * * Explicit API for features that restructure layout-relevant DOM. They used to dispatch a
 *   synthetic `window.resize`, which also re-triggered every unrelated resize listener
 *   (startpage grid, meta-split, toast). This keeps the coupling in one place and respects
 *   the kill-switch gate inside `runOnce`.
 */
export function requestLayoutRefresh(): void {
    markLayoutDirty();
    throttledRunAll();
}

/** Grid cards whose geometry the measured passes depend on. */
const GRID_CARD_SELECTOR = "ytd-rich-item-renderer";

/** Renderers that own card geometry (their own childList changes re-measure). */
const GRID_RENDERER_SELECTOR = "ytd-rich-grid-renderer, ytd-rich-shelf-renderer";

/** Subtrees no feature owns on a pass — their mutations never need one. */
const PLAYER_SUBTREE_SELECTOR = "#movie_player, ytd-player, .html5-video-player";

/**
 * Reports whether a node belongs to the video-player subtree.
 *
 * @param node     - Added/removed node.
 * @param fallback - Mutation target (used for detached removed nodes).
 * @returns True when the node lives inside the player.
 */
function insidePlayer(node: Node, fallback: Element | null): boolean {
    if (node instanceof Element && node.closest(PLAYER_SUBTREE_SELECTOR)) return true;
    return fallback !== null && fallback.closest(PLAYER_SUBTREE_SELECTOR) !== null;
}

/**
 * Reports whether a mutation batch touches ONLY the video-player subtree.
 *
 * @param records - Mutation records of one callback.
 * @returns True when the pass can be skipped entirely.
 */
function isPlayerOnlyBatch(records: MutationRecord[]): boolean {
    if (records.length === 0) return false;
    for (const record of records) {
        const target = record.target instanceof Element ? record.target : null;
        if (target !== null && !target.closest(PLAYER_SUBTREE_SELECTOR)) return false;
        for (const node of record.addedNodes) if (!insidePlayer(node, target)) return false;
        for (const node of record.removedNodes) if (!insidePlayer(node, target)) return false;
    }
    return true;
}

/**
 * Reports whether a node is a grid card or contains one.
 *
 * @param node - Added/removed node.
 * @returns True for a relevant subtree.
 */
function containsGridCard(node: Node): boolean {
    if (!(node instanceof Element)) return false;
    if (node.matches(GRID_CARD_SELECTOR)) return true;
    return node.firstElementChild !== null && node.querySelector(GRID_CARD_SELECTOR) !== null;
}

/**
 * Reports whether a batch can change the geometry the measured passes read.
 *
 * * ONLY card insertions/removals and childList changes on the grid/shelf renderer count.
 *   In-card text/badge updates are live-apply-driven: a settings change resets the measure
 *   gates (`restore*` in title-inset / meta-split / grid-styling), and YouTube's own text
 *   churn is covered by the safety interval. Treating every in-card text swap as a geometry
 *   change forced layout in all three measured passes on every observer tick.
 *
 * @param records - Mutation records of one callback.
 * @returns True when measured passes must re-run.
 */
export function touchesMeasuredLayout(records: MutationRecord[]): boolean {
    for (const record of records) {
        if (record.target instanceof Element && record.target.matches(GRID_RENDERER_SELECTOR)) return true;
        for (const node of record.addedNodes) if (containsGridCard(node)) return true;
        for (const node of record.removedNodes) if (containsGridCard(node)) return true;
    }
    return false;
}

/** SPA navigation swaps the whole grid → force a full re-measure on the next pass. */
function onNavigate(): void {
    markLayoutDirty();
    throttledRunAll();
}

/** Viewport resize changes widths without a DOM mutation → force a re-measure. */
function onViewportResize(): void {
    markLayoutDirty();
    throttledRunAll();
}

/**
 * Starts the MutationObserver on `#content` (falling back to `documentElement`) and registers
 * the `yt-navigate-finish` SPA listener. No-op if already running.
 */
export function startObserver(): void {
    if (observer) return;
    const target = document.querySelector("#content") || document.documentElement;
    observer = new MutationObserver((records) => {
        // * Debug measurement basis: batch size + filter cost + layout-dirty decision. Guarded
        //   so the info-level hot path pays nothing (ADR 0005).
        const t0 = isDebugEnabled() ? performance.now() : 0;
        // * Player internals churn every frame and no feature owns them → skip the whole pass.
        if (isPlayerOnlyBatch(records)) {
            if (isDebugEnabled()) {
                log.debug(SCOPES.OBSERVER, "mutation batch", {
                    records: records.length,
                    durationMs: Number((performance.now() - t0).toFixed(3)),
                    layoutDirty: false,
                    playerOnly: true,
                });
            }
            return;
        }
        // * Only grid-geometry-relevant changes re-run the measured passes (forced layout is
        //   the expensive part of a pass; see layout-version.ts).
        const layoutDirty = touchesMeasuredLayout(records);
        if (layoutDirty) markLayoutDirty();
        throttledRunAll();
        if (isDebugEnabled()) {
            log.debug(SCOPES.OBSERVER, "mutation batch", {
                records: records.length,
                durationMs: Number((performance.now() - t0).toFixed(3)),
                layoutDirty,
                playerOnly: false,
            });
        }
    });
    observer.observe(target, { childList: true, subtree: true, attributes: false });
    // ! yt-navigate-finish bonus (observer is primary)
    window.addEventListener("yt-navigate-finish", onNavigate);
    window.addEventListener("resize", onViewportResize, { passive: true });
    markLayoutDirty();
    // * Next core: dirty-scope routing for migrated features (currently the guide domain).
    startNextCore(nextCtx);
    log.info(SCOPES.OBSERVER, "observer started", { target: target.id ? `#${target.id}` : "documentElement" });
}

/** Stops the observer, removes the SPA navigation listener, and cancels any pending pass. */
export function stopObserver(): void {
    const wasRunning = observer !== null;
    stopNextCore();
    if (observer) {
        observer.disconnect();
        observer = null;
        window.removeEventListener("yt-navigate-finish", onNavigate);
        window.removeEventListener("resize", onViewportResize);
    }
    // * Cancel the pending trailing-edge throttle pass too (see throttledRunAll) — runOnce's
    //   kill-switch gate covers the in-flight requestIdleCallback as a second line of defense.
    const pendingCancelled = throttleTimer !== null;
    if (throttleTimer) {
        clearTimeout(throttleTimer);
        throttleTimer = null;
    }
    if (wasRunning) log.info(SCOPES.OBSERVER, "observer stopped", { pendingThrottleCancelled: pendingCancelled });
}

/**
 * Runs one full registry dispatch pass against the current page context. Logs timing and the
 * tweak-marker counts for status display.
 *
 * ! Gated on `system.tweaksEnabled` as a defense-in-depth: scheduled callers (throttle, idle
 *   callback, live-apply timers) may race the kill-switch toggle.
 */
export function runAll(): void {
    if (!document.body) {
        log.warn(SCOPES.RUN, "no document.body — skipping");
        return;
    }
    if (!currentSettings) {
        log.debug(SCOPES.RUN, "settings not loaded — skipping");
        return;
    }
    if (currentSettings.system.tweaksEnabled === false) {
        log.debug(SCOPES.RUN, "tweaks disabled — skipping runAll");
        return;
    }
    let ctx: PageCtx;
    try {
        ctx = getPageCtx();
    } catch (e) {
        // * PageContext not initialized yet (early boot) — build an ad-hoc ctx.
        log.debug(SCOPES.RUN, "PageContext unavailable — using ad-hoc context", { error: toErrorInfo(e) });
        ctx = buildPageCtx(currentSettings);
    }
    const runCtx = { ...ctx, settings: currentSettings };
    const runId = nextRunId();
    const t0 = isDebugEnabled() ? performance.now() : 0;

    withLogContext({ runId, page: runCtx.page, locale: runCtx.locale }, () => {
        try {
            registryRunAll(runCtx);
        } catch (e) {
            log.error(SCOPES.RUN, "dispatch failed", { error: toErrorInfo(e) });
        }
        // * Debug-status queries (marker counts) run ONLY in debug mode — two full-document
        //   querySelectorAll per observer tick are pure overhead at info level.
        if (isDebugEnabled()) {
            const textCount = document.querySelectorAll('[data-yt-tweaks-processed="1"]').length;
            const hiddenCount = document.querySelectorAll("[data-yt-tweaks-hidden]").length;
            log.debug(SCOPES.RUN, "dispatch done", {
                durationMs: Number((performance.now() - t0).toFixed(1)),
                textShortened: textCount,
                adsHidden: hiddenCount,
            });
        }
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Live-Apply — CSS + selective restore+rerun via registry
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Applies all live-updatable effects (CSS) immediately for the given settings via the registry.
 *
 * @param settings - The current settings.
 */
export function applyAllLive(settings: Settings): void {
    let ctx: PageCtx;
    try {
        ctx = getPageCtx();
    } catch (e) {
        log.debug(SCOPES.RUN, "PageContext unavailable for live-apply — using ad-hoc context", {
            error: toErrorInfo(e),
        });
        ctx = buildPageCtx(settings);
    }
    const liveCtx = { ...ctx, settings };
    applyCSSFromRegistry(liveCtx);
    // * Next-core features re-derive their CSS and reconcile once (idempotent).
    applyNow(liveCtx);
}

/**
 * Restores every feature's DOM mutation, then re-applies CSS + re-runs all features.
 *
 * ! Conservative whole-state reset (used after a wholesale settings replacement such as
 *   import or snapshot restore): there is no per-key
 *   diff for a wholesale settings replacement, so everything is restored and re-applied from
 *   scratch. Rare operation (explicit user action) — the brief flicker is acceptable.
 *
 * @param settings - The settings now in effect.
 */
export function restoreAndRunAll(settings: Settings): void {
    resetNextCore();
    registryRestoreAll();
    applyAllLive(settings);
    runAll();
}

/** Generates CSS via the registry and injects it via the shared injector. */
function applyCSSFromRegistry(ctx: PageCtx): void {
    const css = registryGenerateCSS(ctx.settings, ctx);
    injectCSSString(css);
}

/**
 * Schedules a debounced live-apply via the registry (key-driven restore over feature
 * liveApplyKeys), then re-runs all features and re-applies CSS.
 *
 * @param settings   - The current settings.
 * @param changedKey - Optional dot-path of the changed key.
 */
export function scheduleLiveApply(settings: Settings, changedKey?: string): void {
    if (!changedKey) {
        applyAllLive(settings);
        return;
    }
    let ctx: PageCtx;
    try {
        ctx = getPageCtx();
    } catch (e) {
        log.debug(SCOPES.RUN, "PageContext unavailable for live-apply — using ad-hoc context", {
            error: toErrorInfo(e),
        });
        ctx = buildPageCtx(settings);
    }
    registryScheduleLiveApply(settings, changedKey, ctx, (css) => injectCSSString(css));
    // * Next core coalesces its own CSS + reconcile pass (frame-batched).
    scheduleApply();
}

/** Flushes any pending debounced live-apply immediately (used on save/import). */
export function flushLiveApply(): void {
    if (!currentSettings) return;
    let ctx: PageCtx;
    try {
        ctx = getPageCtx();
    } catch (e) {
        log.debug(SCOPES.RUN, "PageContext unavailable for live-apply flush — using ad-hoc context", {
            error: toErrorInfo(e),
        });
        ctx = buildPageCtx(currentSettings);
    }
    registryFlushLiveApply(currentSettings, ctx, (css) => injectCSSString(css));
    applyNow({ ...ctx, settings: currentSettings });
}
