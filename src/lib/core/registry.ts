import type { PageCtx, PageType } from "./page";
import type { Settings } from "./settings";
import type { Feature, ValidationError } from "./feature.types";
import log, { SCOPES, isDebugEnabled, toErrorInfo, warnOnce } from "./log";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: FeatureRegistry — dispatches tweaks per page-context
// ─────────────────────────────────────────────────────────────────────────────
// * Replaces observer.runOnce (hardcoded 4 calls), observer.scheduleLiveApply key switch, and
//   css.generateCSS (monolith). Features register once; the registry dispatches run/css/restore
//   based on the current PageCtx.page, with "*" as a page wildcard fallback.

const features: Feature[] = [];

// * Repeated feature failures (e.g. a DOM selector broken on every observer tick) would emit
//   one error per tick — flooding the console. We emit the first failure and every 50th,
//   in between downgrade to debug. Counts are keyed by `${phase}:${featureId}`.
const errorCounts = new Map<string, number>();
const ERROR_LOG_EVERY = 50;

function logFeatureError(featureId: string, phase: string, err: unknown): void {
    const key = `${phase}:${featureId}`;
    const count = (errorCounts.get(key) ?? 0) + 1;
    errorCounts.set(key, count);
    const data = { feature: featureId, phase, count, error: toErrorInfo(err) };
    if (count === 1 || count % ERROR_LOG_EVERY === 0) {
        log.error(SCOPES.REGISTRY, `feature ${phase} failed (${count}x)`, data);
    } else {
        log.debug(SCOPES.REGISTRY, `feature ${phase} failed (${count}x, suppressed)`, data);
    }
}

/**
 * Registers a feature. Duplicate ids are rejected.
 *
 * @param f - The feature to register.
 * @throws {Error} If a feature with the same id is already registered.
 */
export function registerFeature(f: Feature): void {
    if (features.some((x) => x.id === f.id)) {
        throw new Error(`Feature already registered: ${f.id}`);
    }
    features.push(f);
    log.debug(SCOPES.REGISTRY, "feature registered", {
        feature: f.id,
        pages: Object.keys(f.pages).join(",") || "none",
    });
}

/** Page of the last completed runAll pass (drives the page-EXIT restore). */
let lastPage: PageType | null = null;

/** Resets the registry (test-only — clears all registered features, counters, page memory). */
export function resetRegistry(): void {
    features.length = 0;
    errorCounts.clear();
    lastPage = null;
}

/**
 * Returns all registered features (for Debug-tab status display and tests).
 *
 * @returns A copy of the feature list.
 */
export function getFeatures(): Feature[] {
    return [...features];
}

/**
 * Resolves the page behavior for a feature on a given page: `pages[page]` or `pages["*"]` fallback.
 *
 * @param f    - The feature.
 * @param page - The current page type.
 * @returns The matching PageBehavior, or undefined if the feature has no behavior for the page.
 */
export function resolveBehavior(f: Feature, page: PageType): Feature["pages"][PageType] | undefined {
    return f.pages[page] ?? f.pages["*"];
}

/**
 * Reads a settings slice at a dot-path.
 *
 * Never throws: a missing intermediate segment yields `undefined` (callers decide how to
 * treat it — see `generateCSS`, which warns once per feature instead of crashing the pass).
 *
 * @param settings - The full settings.
 * @param path     - Dot-notation path (e.g. "styling.titleAlign" or "styling" for the whole slice).
 * @returns The value at the path, or undefined.
 */
export function getSlice(settings: Settings, path: string): unknown {
    return path.split(".").reduce<unknown>(
        (o, k) => {
            if (o === null || typeof o !== "object") return undefined;
            return (o as Record<string, unknown>)[k];
        },
        settings as unknown as Record<string, unknown>,
    );
}

/**
 * True when the feature's zone gate is off (`areaKey` resolves to `false`).
 *
 * * Features without an `areaKey` are never area-gated. A missing path counts as on —
 *   the gate must fail open so a partial settings object can never silence a whole zone.
 *
 * @param f        - The feature.
 * @param settings - The current settings.
 * @returns True when the feature must be skipped.
 */
function isAreaOff(f: Feature, settings: Settings): boolean {
    if (!f.areaKey) return false;
    return getSlice(settings, f.areaKey) === false;
}

/**
 * Runs all features' `run` behaviors for the current page (in registration order).
 *
 * @param ctx - The current page context.
 */
export function runAll(ctx: PageCtx): void {
    // * Page-EXIT restore: a feature that had a behavior on the previous page but none on the
    //   new one keeps its listeners/observers/markers alive otherwise — YouTube is an SPA and
    //   e.g. the watch tree stays cached after navigating away (PER-3). Restore only the
    //   feature's own artifacts (its registered restore fns).
    if (lastPage !== null && lastPage !== ctx.page) {
        const previous = lastPage;
        const exited = features.filter(
            (f) => resolveBehavior(f, previous) !== undefined && resolveBehavior(f, ctx.page) === undefined,
        );
        if (exited.length > 0) runUniqueRestores(exited, "pageExit");
    }
    lastPage = ctx.page;

    let ran = 0;
    const skipped: string[] = [];
    for (const f of features) {
        if (isAreaOff(f, ctx.settings)) {
            skipped.push(f.id);
            continue;
        }
        const behavior = resolveBehavior(f, ctx.page);
        if (behavior?.run) {
            ran++;
            try {
                behavior.run(ctx);
            } catch (e) {
                logFeatureError(f.id, "run", e);
            }
        } else {
            skipped.push(f.id);
        }
    }
    // * One aggregate line per pass instead of one per feature — keeps debug output readable.
    if (skipped.length > 0 && isDebugEnabled()) {
        log.debug(SCOPES.REGISTRY, "runAll pass complete", { page: ctx.page, ran, skipped });
    }
}

/**
 * Generates the aggregated CSS string from all features' `css` behaviors for the current page.
 *
 * @param settings - The current settings.
 * @param ctx      - The current page context.
 * @returns A newline-joined CSS string.
 */
export function generateCSS(settings: Settings, ctx: PageCtx): string {
    const rules: string[] = [];
    for (const f of features) {
        if (isAreaOff(f, settings)) continue;
        const behavior = resolveBehavior(f, ctx.page);
        if (behavior?.css) {
            try {
                const slice = f.settingsPath === undefined ? undefined : getSlice(settings, f.settingsPath);
                if (f.settingsPath !== undefined && slice === undefined) {
                    warnOnce(
                        SCOPES.REGISTRY,
                        `slice:${f.id}:${f.settingsPath}`,
                        `settingsPath "${f.settingsPath}" resolved to undefined — feature receives an empty slice`,
                        { feature: f.id },
                    );
                }
                rules.push(...behavior.css(slice, ctx));
            } catch (e) {
                logFeatureError(f.id, "css", e);
            }
        }
    }
    return rules.join("\n");
}

/**
 * Schedules a debounced live-apply: for each feature whose `liveApplyKeys` contains the changed
 * key, runs its restore (if any) for the current page, then re-runs all features and re-applies
 * CSS. Batches rapid input (typing) into one update after `delayMs`.
 *
 * ! Key matching is PREFIX-based: a changed key matches a registered `liveApplyKeys` entry when
 *   it is equal OR a child path of it ("guide.entries.hidden.<entryId>" matches the registered
 *   "guide.entries.hidden"). Exact equality alone would silently drop every dynamic sub-path
 *   mutation. The timer body additionally re-runs ALL features unconditionally (not only matched
 *   ones) — this unconditional re-run is what makes per-entry guide toggles apply live.
 *
 * @param settings   - The current settings.
 * @param changedKey - The dot-path that changed.
 * @param ctx        - The current page context.
 * @param applyCss   - Callback to apply the generated CSS to the DOM.
 * @param delayMs    - Debounce delay in milliseconds (default 150).
 * @returns A cancel function (clears the pending timer).
 */
export function scheduleLiveApply(
    settings: Settings,
    changedKey: string,
    ctx: PageCtx,
    applyCss: (css: string) => void,
    delayMs = 150,
): () => void {
    if (liveApplyTimer) clearTimeout(liveApplyTimer);
    pendingCtx = ctx;
    pendingSettings = settings;
    pendingKeys.add(changedKey);
    log.debug(SCOPES.REGISTRY, "live-apply scheduled", { key: changedKey, delayMs });
    liveApplyTimer = setTimeout(() => {
        liveApplyTimer = null;
        const s = pendingSettings;
        const c = pendingCtx;
        const keys = pendingKeys;
        pendingSettings = null;
        pendingCtx = null;
        pendingKeys = new Set();
        if (!s || !c) return;
        log.debug(SCOPES.REGISTRY, "live-apply executing", { keys: [...keys] });
        executeLiveApply(s, c, keys, applyCss);
    }, delayMs);
    return () => {
        if (liveApplyTimer) {
            clearTimeout(liveApplyTimer);
            liveApplyTimer = null;
        }
    };
}

let liveApplyTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSettings: Settings | null = null;
let pendingCtx: PageCtx | null = null;
let pendingKeys = new Set<string>();

/** True when the changed key is equal to, or a dynamic child path of, the registered key. */
function keyMatches(changed: string, registered: string): boolean {
    return changed === registered || changed.startsWith(`${registered}.`);
}

/**
 * Runs each unique restore function across the given features exactly once.
 *
 * * Dedup is necessary because page-scoped features register the same `restore` under multiple
 *   `pages[<page>]` entries — without it `restoreText` would run up to 5x.
 *
 * @param list     - The features to restore.
 * @param logPhase - Phase label for error + summary logs ("restoreAll" logs at info, every
 *                   incremental phase logs at debug).
 */
function runUniqueRestores(list: Feature[], logPhase: string): void {
    const seen = new Set<() => void>();
    const seenFeatures: string[] = [];
    const t0 = isDebugEnabled() ? performance.now() : 0;
    for (const f of list) {
        for (const behavior of Object.values(f.pages)) {
            const restore = behavior?.restore;
            if (restore && !seen.has(restore)) {
                seen.add(restore);
                try {
                    restore();
                    seenFeatures.push(f.id);
                } catch (e) {
                    logFeatureError(f.id, logPhase, e);
                }
            }
        }
    }
    const summary: Record<string, unknown> = { restored: seenFeatures.length };
    if (isDebugEnabled()) summary.durationMs = Number((performance.now() - t0).toFixed(1));
    if (logPhase === "restoreAll") log.info(SCOPES.REGISTRY, `${logPhase} complete`, summary);
    else log.debug(SCOPES.REGISTRY, `${logPhase} complete`, summary);
}

/**
 * Runs the global restore pass for features whose liveApplyKeys (or areaKey) match a changed key.
 *
 * ! Restore is page-independent: a feature without a behavior for the current page still gets
 *   restored. Restore functions are marker-based and global (see `restoreAll`), so resolving
 *   them through `pages[ctx.page]` would leave mutations behind after a cross-page change.
 */
function restoreForKeySet(keys: Set<string>): void {
    const matched: Feature[] = [];
    for (const f of features) {
        // * A zone switch must undo the feature's DOM/CSS even though it is not one of the
        //   feature's own settings keys — otherwise turning a zone off would leave the
        //   mutation in place until reload.
        const areaChanged = f.areaKey !== undefined && keys.has(f.areaKey);
        const keyMatched = f.liveApplyKeys.some((reg) => {
            for (const k of keys) {
                if (keyMatches(k, reg)) return true;
            }
            return false;
        });
        if (!keyMatched && !areaChanged) continue;
        matched.push(f);
    }
    if (matched.length > 0) runUniqueRestores(matched, "restoreForKeySet");
}

/** Full live-apply pass: matched restores → CSS re-apply → unconditional feature re-run. */
function executeLiveApply(settings: Settings, ctx: PageCtx, keys: Set<string>, applyCss: (css: string) => void): void {
    restoreForKeySet(keys);
    const nextCtx = { ...ctx, settings };
    applyCss(generateCSS(settings, nextCtx));
    runAll(nextCtx);
}

/**
 * Flushes any pending debounced live-apply immediately — by EXECUTING it, not discarding it.
 *
 * ! A pending restore pass must not be dropped: a feature toggled off within the debounce
 *   window would stay mutated (shortened text, hidden ads) until the next reload. The pending
 *   changed keys decide WHICH features get restored; the CALLER's settings/ctx decide what is
 *   re-applied afterwards (save/import always pass the new state they are about to
 *   persist). With no pending pass, only the CSS is refreshed.
 *
 * @param settings - The current settings.
 * @param ctx      - The current page context.
 * @param applyCss - Callback to apply the generated CSS to the DOM.
 */
export function flushLiveApply(settings: Settings, ctx: PageCtx, applyCss: (css: string) => void): void {
    if (liveApplyTimer) {
        clearTimeout(liveApplyTimer);
        liveApplyTimer = null;
    }
    const keys = pendingKeys;
    const hadPending = pendingSettings !== null;
    pendingSettings = null;
    pendingCtx = null;
    pendingKeys = new Set();
    if (hadPending && keys.size > 0) {
        executeLiveApply(settings, ctx, keys, applyCss);
        return;
    }
    applyCss(generateCSS(settings, ctx));
}

/**
 * Restores ALL registered features' DOM mutations, regardless of the current page.
 *
 * Delegates to `runUniqueRestores` — the same global, deduplicated restore path used by the
 * key-driven live-apply.
 *
 * ! Used by the global kill-switch (`system.tweaksEnabled=false`): restore-Fns are all
 *   marker-based + global, so no PageCtx is required (unlike `runAll`, which needs the current
 *   page to pick the right `run`/`css` behavior). All markers (`[data-yt-tweaks-*]`,
 *   `[data-yt-tweaks-*]`, `.yt-tweaks-*`) are removed, returning the DOM to YouTube's original
 *   state. The anonymize layer's `<style>` is NOT touched (independent feature).
 */
export function restoreAll(): void {
    runUniqueRestores(features, "restoreAll");
}

/**
 * Validates the full settings by aggregating every feature's `validate` over its slice.
 *
 * * Identical `path`/`message` pairs are reported once: several features can resolve to the SAME
 *   shared slice (e.g. `chipSettings.uniform`) and would otherwise produce triplicate errors.
 *
 * @param settings - The current settings.
 * @returns An array of validation errors (empty if all valid).
 */
export function validateSettings(settings: Settings): ValidationError[] {
    const errors: ValidationError[] = [];
    const seen = new Set<string>();
    for (const f of features) {
        if (!f.validate || f.settingsPath === undefined) continue;
        const slice = getSlice(settings, f.settingsPath);
        try {
            for (const error of f.validate(slice, settings)) {
                const key = `${error.path}\u0000${error.message}`;
                if (seen.has(key)) continue;
                seen.add(key);
                errors.push(error);
            }
        } catch (e) {
            const info = toErrorInfo(e);
            const error = { path: f.settingsPath, message: `validator threw: ${info.name}: ${info.message}` };
            const key = `${error.path}\u0000${error.message}`;
            if (!seen.has(key)) {
                seen.add(key);
                errors.push(error);
            }
            // * A throwing validator blocks persistence globally (autosave gate). Surface it
            //   at warn — at debug-only the user would never learn why "invalid" pauses.
            log.warn(SCOPES.REGISTRY, "validator threw", { feature: f.id, error: info });
        }
    }
    return errors;
}
