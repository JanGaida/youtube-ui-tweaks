import type { PageCtx } from "../page";
import type { FeatureV2, ScopeId } from "./types";
import { injectCSSString } from "../css";
import { getSettingsRevision } from "../settings-revision";
import log, { isDebugEnabled, SCOPES, toErrorInfo } from "../log";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: next core — dirty-scope router + CSS composer
// ─────────────────────────────────────────────────────────────────────────────
// * One observer, one dirty set, one dispatch per scope. A mutation only wakes the features
//   that declare the affected scope; a feed scroll never touches the guide.
//
// * CSS is regenerated on settings/page change only (debounced), never per observer pass.
//
// * The next core owns its own stylesheet (`#yt-tweaks-next-css`): the legacy core keeps
//   `#yt-tweaks-css`, so both can run side by side during the migration.
//
// ! No module-level feature state. `wasActive` is only a bookkeeping set for dispose calls.

const NEXT_STYLE_ID = "yt-tweaks-next-css";
const MIN_FLUSH_MS = 150;

// * Guide state lives in YT attributes, not only in the tree: `pinned`/`hidden` must react when
//   YT (or the native toggle) changes them. Filtered attributes keep the volume near zero.
const WATCHED_ATTRS = ["guide-persistent-and-visible", "opened", "persistent"];

/** Scope → closest() selector. */
const SCOPE_SELECTOR: Record<ScopeId, string> = {
    content: "#content",
    masthead: "ytd-masthead",
    guide: "tp-yt-app-drawer#guide, ytd-guide-renderer, ytd-mini-guide-renderer",
};

const SCOPE_IDS: ScopeId[] = ["content", "masthead", "guide"];

let features: FeatureV2[] = [];
let getCtx: (() => PageCtx | null) | null = null;
let observer: MutationObserver | null = null;
let started = false;
let dirty = new Set<ScopeId>();
let rafId: number | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let lastFlush = 0;
let cssKey = "";
let wasActive = new Set<string>();
/** Debug measurement basis: mutation records collected since the last flush. */
let pendingRecords = 0;
/**
 * Per-target scope resolution cache.
 *
 * * `onRecords` sees the same container element in many records (a card's subtree churn
 *   reports against the card/row it belongs to). Resolving `closest()` once per target keeps
 *   the router linear in mutations instead of 3 × closest per record.
 * * `null` is a valid cached value, hence the `!== undefined` check.
 */
let scopeCache = new WeakMap<Element, ScopeId | null>();

/** Registers a next-core feature. Duplicate ids are rejected. */
export function registerNextFeature(feature: FeatureV2): void {
    if (features.some((f) => f.id === feature.id)) {
        throw new Error(`Next feature already registered: ${feature.id}`);
    }
    features.push(feature);
    log.debug(SCOPES.REGISTRY, "next feature registered", {
        feature: feature.id,
        scopes: feature.scopes.join(","),
    });
}

/** Test-only: clears the registry and all module state. */
export function resetNextRegistry(): void {
    features = [];
    getCtx = null;
    wasActive.clear();
    dirty.clear();
    cssKey = "";
    pendingRecords = 0;
    scopeCache = new WeakMap<Element, ScopeId | null>();
}

/** Returns a copy of the registered features (tests / debug status). */
export function getNextFeatures(): FeatureV2[] {
    return [...features];
}

/**
 * Starts the router: observes the whole document and applies the current state once.
 *
 * @param provider - Returns the current page context, or null while settings are not loaded.
 */
export function startNextCore(provider: () => PageCtx | null): void {
    getCtx = provider;
    if (started) return;
    started = true;
    observer = new MutationObserver(onRecords);
    // ! ONE observe() call per target: a second call would replace the first options.
    observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: WATCHED_ATTRS,
    });
    window.addEventListener("yt-navigate-finish", scheduleApply);
    log.info(SCOPES.OBSERVER, "next core started");
    applyNow();
}

/** Stops the router (kill-switch disable). Does not dispose features — see {@link resetNextCore}. */
export function stopNextCore(): void {
    if (!started) return;
    started = false;
    observer?.disconnect();
    observer = null;
    window.removeEventListener("yt-navigate-finish", scheduleApply);
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
    dirty.clear();
    pendingRecords = 0;
    scopeCache = new WeakMap<Element, ScopeId | null>();
    log.info(SCOPES.OBSERVER, "next core stopped");
}

/**
 * Applies the full current state now: CSS + one reconcile pass per active feature.
 *
 * Inactive features that were active before are disposed exactly once.
 *
 * @param explicitCtx - Optional context (boot/live-apply paths that run before the router).
 */
export function applyNow(explicitCtx?: PageCtx): void {
    const ctx = explicitCtx ?? getCtx?.() ?? null;
    if (!ctx) return;
    applyCssIfNeeded(ctx);

    const nextActive = new Set<string>();
    const seen = new Set<string>();
    for (const feature of features) {
        if (!isActive(feature, ctx)) continue;
        nextActive.add(feature.id);
        if (seen.has(feature.id) || !feature.apply) continue;
        seen.add(feature.id);
        invoke(feature, "apply", () => feature.apply?.(feature.scopes[0], ctx));
    }
    for (const feature of features) {
        if (nextActive.has(feature.id) || !wasActive.has(feature.id)) continue;
        invoke(feature, "dispose", () => feature.dispose?.());
    }
    wasActive = nextActive;
}

/** Coalesces a full apply into the next frame (settings changes / SPA nav). */
export function scheduleApply(): void {
    if (!started) return;
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
        rafId = null;
        applyNow();
    });
}

/** Coalesces a scope dispatch with the minimum flush interval. */
function scheduleFlush(): void {
    if (flushTimer !== null) return;
    const wait = Math.max(0, MIN_FLUSH_MS - (Date.now() - lastFlush));
    flushTimer = setTimeout(() => {
        flushTimer = null;
        lastFlush = Date.now();
        const scopes = Array.from(dirty);
        dirty.clear();
        flush(scopes);
    }, wait);
}

/** Dispatches the dirty scopes to the features that own them (one call per feature). */
function flush(scopes: ScopeId[]): void {
    const ctx = getCtx?.();
    if (!ctx) return;
    const t0 = isDebugEnabled() ? performance.now() : 0;
    const records = pendingRecords;
    pendingRecords = 0;
    const seen = new Set<string>();
    for (const scope of scopes) {
        for (const feature of features) {
            if (seen.has(feature.id)) continue;
            if (!feature.scopes.includes(scope)) continue;
            if (!isActive(feature, ctx)) continue;
            seen.add(feature.id);
            if (!feature.apply) continue;
            invoke(feature, "apply", () => feature.apply?.(scope, ctx));
        }
    }
    if (isDebugEnabled()) {
        log.debug(SCOPES.OBSERVER, "next flush", {
            dirtyScopes: scopes.join(","),
            featuresApplied: seen.size,
            records,
            durationMs: Number((performance.now() - t0).toFixed(3)),
        });
    }
}

/**
 * Resolves the nearest scope of one mutation target (cached per element).
 *
 * @param target - Mutation target element.
 * @returns The first matching scope in {@link SCOPE_IDS} order, or null outside every scope.
 */
function scopeForTarget(target: Element): ScopeId | null {
    const cached = scopeCache.get(target);
    if (cached !== undefined) return cached;
    let found: ScopeId | null = null;
    for (const scope of SCOPE_IDS) {
        if (target.closest(SCOPE_SELECTOR[scope])) {
            found = scope;
            break;
        }
    }
    scopeCache.set(target, found);
    return found;
}

/** Maps mutation records to the scopes they touch. */
function onRecords(records: MutationRecord[]): void {
    pendingRecords += records.length;
    let any = false;
    for (const record of records) {
        const target = record.target instanceof Element ? record.target : null;
        if (target === null) continue;
        // * ytd-app contains the masthead, #content and the guide drawer — a child swap there
        //   affects every scope.
        if (target === document.documentElement || target.matches("ytd-app")) {
            for (const scope of SCOPE_IDS) dirty.add(scope);
            any = true;
            continue;
        }
        const scope = scopeForTarget(target);
        if (scope !== null) {
            dirty.add(scope);
            any = true;
        }
    }
    if (any) scheduleFlush();
}

/** Regenerates the stylesheet only when settings/page/locale or the active set changed. */
function applyCssIfNeeded(ctx: PageCtx): void {
    const active = features.filter((feature) => isActive(feature, ctx));
    // * Revision instead of JSON.stringify(ctx.settings): every store mutation path bumps it
    //   through setCurrentSettings, so an unchanged key costs one Number, not a full tree
    //   serialization on each observer/live-apply/page flush.
    const key = [ctx.page, ctx.locale, ...active.map((f) => f.id), getSettingsRevision()].join("|");
    if (key === cssKey) return;
    cssKey = key;
    const rules: string[] = [];
    for (const feature of active) {
        if (!feature.css) continue;
        try {
            rules.push(...feature.css(ctx));
        } catch (e) {
            log.error(SCOPES.REGISTRY, "next feature css failed", {
                feature: feature.id,
                error: toErrorInfo(e),
            });
        }
    }
    injectCSSString(rules.join("\n"), NEXT_STYLE_ID);
}

/**
 * Disposes every feature and removes the next stylesheet.
 *
 * @param removeStyle - When true the stylesheet element is removed (kill-switch clean state).
 */
export function resetNextCore(removeStyle = false): void {
    for (const feature of features) {
        if (!wasActive.has(feature.id)) continue;
        invoke(feature, "dispose", () => feature.dispose?.());
    }
    wasActive.clear();
    cssKey = "";
    if (removeStyle) document.getElementById(NEXT_STYLE_ID)?.remove();
    else injectCSSString("", NEXT_STYLE_ID);
}

/** Page/active gate. */
function isActive(feature: FeatureV2, ctx: PageCtx): boolean {
    if (feature.pages && feature.pages !== "*" && !feature.pages.includes(ctx.page)) return false;
    try {
        return feature.active(ctx);
    } catch (e) {
        log.error(SCOPES.REGISTRY, "next feature active() failed", {
            feature: feature.id,
            error: toErrorInfo(e),
        });
        return false;
    }
}

/** Runs one feature callback with isolated error handling. */
function invoke(feature: FeatureV2, phase: string, fn: () => void): void {
    try {
        fn();
    } catch (e) {
        log.error(SCOPES.REGISTRY, `next feature ${phase} failed`, {
            feature: feature.id,
            error: toErrorInfo(e),
        });
    }
}
