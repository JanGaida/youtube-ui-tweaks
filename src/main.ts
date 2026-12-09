import { store } from "./lib/stores/settings.svelte";
import { startRemoteSync, registerUnloadFlush } from "./lib/stores/autosave.svelte";
import { openSettings } from "./lib/app/panel";
import { detectLocale } from "./lib/core/locale";
import log, { isDebugEnabled, setLogLevel, SCOPES } from "./lib/core/log";
import { readStoredLogLevel } from "./lib/core/settings";
import { setCurrentLocale, startObserver, runAll, applyAllLive, requestLayoutRefresh } from "./lib/core/observer";
import { getPageCtx, initPageContext, recomputePageCtx } from "./lib/core/page";
import { registerAllFeatures } from "./lib/core/features";
import {
    captureAllSequential,
    captureSceneOnCurrentPage,
    readCaptureEnv,
    startCaptureFromHash,
} from "./lib/dev/capture";
import { setTweaksEnabled } from "./lib/core/system-toggle";
import { applyAnonymize, setAnonymize } from "./lib/core/anonymize";
import { hasCaptureRequest, showProdCaptureHint } from "./lib/core/capture-launcher";
import "./app.css";

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Clean capture mode (dev-only)
// ─────────────────────────────────────────────────────────────────────────────
// * `npm run fixtures:capture` opens the page with `#yt-tweaks-capture=…`. For THAT page load all
//   user features are suppressed (CSS, DOM runs, observer, anonymize) — but nothing is persisted.
//   Why: a capture must contain pristine YouTube DOM. Otherwise fixtures bake in transform markers
//   (`data-yt-tweaks-dim`), shortened text, hidden guide entries, and the fixture tests assert
//   against our own output.
// * The hash is read at document-start, before YouTube's SPA can rewrite it.
const CAPTURE_ENV = __DEV_CAPTURE__ ? readCaptureEnv() : null;
const CLEAN_CAPTURE = CAPTURE_ENV !== null;

// * Prod guard: a capture launcher hash is useless without the dev build's capture code. Say so
//   loudly instead of doing nothing — otherwise the runner waits its full timeout for a batch
//   that can never arrive (reported 2026-11-23). Dead-code-eliminated in the dev build.
if (!__DEV_CAPTURE__ && hasCaptureRequest()) showProdCaptureHint();

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Boot — @run-at document-start
// ─────────────────────────────────────────────────────────────────────────────
// * R3 / C5: CSS immediately at document-start (document.head may be null → documentElement
//   fallback in `injectCSSString`). Settings + Locale also immediate, so CSS is generated with
//   saved values. Features register + PageContext initializes BEFORE the first CSS injection so
//   the registry can generate the feature-driven CSS. Gated by `system.tweaksEnabled` — when
//   disabled, skip CSS + observer. The kill-switch state lives in the settings JSON (migrated
//   from the legacy separate GM key `ytTweaksEnabled`).
//
// ! Log level FIRST: read the persisted level directly from storage, before feature
//   registration and settings load. Otherwise every debug log emitted during boot is dropped
//   by the "silent" default and the first debug session shows nothing.

setLogLevel(readStoredLogLevel());

registerAllFeatures();

const settings = store.load();

// * Defensive re-apply: the loaded settings are the source of truth if the pre-read shape differed.
setLogLevel(settings.debug?.logLevel ?? "silent");

initPageContext(settings, (ctx) => {
    // * SPA navigation changed page or locale → re-detect locale ref + re-run features.
    //   ! Page-dependent CSS (registry picks behavior per page) must be regenerated on
    //   page-change too — runAll() only runs `run` behaviors, not `css`. Without this,
    //   CSS-only features (e.g. startpage-grid) stay stale after a page switch.
    //   ! Reads store.settings LIVE (not the captured boot-time const): importJson()
    //   REPLACES the settings object, and a stale capture would re-apply old CSS after the
    //   new state was already applied.
    setCurrentLocale(ctx.locale);
    if (!CLEAN_CAPTURE && store.settings.system.tweaksEnabled) {
        // * applyAllLive regenerates the page-dependent CSS immediately; the DOM pass is
        //   scheduled through the observer throttle so the page-change callback and the
        //   observer's own yt-navigate-finish path coalesce into ONE pass (PER-7).
        applyAllLive(store.settings);
        requestLayoutRefresh();
    }
});
const locale = detectLocale();
setCurrentLocale(locale);

// * Cross-tab sync + unload flush are page-scoped (registered once at boot): a remote settings
//   write from another YouTube tab is adopted even while this panel is closed, and a reload
//   within the autosave debounce window flushes instead of losing the change.
//   ! Register AFTER initPageContext: adoption re-runs the features and must not replace the
//     settings object between the boot capture and the PageCtx initialization.
startRemoteSync();
registerUnloadFlush();

let bootPage = "unknown";
try {
    bootPage = getPageCtx().page;
} catch {
    // * PageContext is initialized above — keep the boot log resilient if that ever changes.
}

log.info(SCOPES.BOOT, "document-start", {
    readyState: document.readyState,
    locale,
    page: bootPage,
    logLevel: settings.debug?.logLevel ?? "silent",
    enabled: settings.system.tweaksEnabled,
});

// * Script-manager diagnostics are only useful when debugging — keep them out of the info line.
if (isDebugEnabled()) {
    const gm = typeof GM_info !== "undefined" ? GM_info : null;
    log.debug(SCOPES.BOOT, "script manager info", {
        scriptHandler: gm?.scriptHandler,
        version_topLevel: gm?.version,
        script_version: gm?.script?.version,
        script_fileURL: gm?.script?.fileURL,
        script_updateURL: gm?.script?.updateURL,
        script_downloadURL: gm?.script?.downloadURL,
    });
}

// * Anonymize layer — boot-time apply (independent of the kill-switch). If saved on, mount the
//   blur `<style>` immediately so a reload with anonymize-on is active before first paint.
if (!CLEAN_CAPTURE && settings.system.anonymize) {
    try {
        applyAnonymize(true);
    } catch (e) {
        log.error(SCOPES.BOOT, "applyAnonymize failed", e);
    }
}

if (!CLEAN_CAPTURE && settings.system.tweaksEnabled) {
    try {
        // * applyAllLive covers BOTH cores: the legacy stylesheet and the next-core stylesheet
        //   (`#yt-tweaks-next-css`, currently the guide). It also runs the next-core reconcile,
        //   which is a no-op before the DOM exists.
        applyAllLive(settings);
    } catch (e) {
        log.error(SCOPES.BOOT, "applyAllLive failed", e);
    }
} else if (!CLEAN_CAPTURE) {
    log.info(SCOPES.BOOT, "tweaks disabled (clean state) — skipping CSS + observer");
} else {
    log.info(SCOPES.BOOT, "fixture capture mode — pristine page, features suppressed");
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: DOMContentLoaded — initial run + observer start
// ─────────────────────────────────────────────────────────────────────────────

function onDCL(): void {
    const dclLocale = detectLocale();
    setCurrentLocale(dclLocale);
    // * documentElement.lang may have been absent/wrong at document-start — re-detect the
    //   PageContext so features dispatch with the corrected LOCALE_PATTERNS. Notifies (and
    //   re-dispatches) only when the locale actually changed.
    recomputePageCtx();
    log.info(SCOPES.BOOT, "DOMContentLoaded — initial run + observer start", {
        locale: dclLocale,
        enabled: settings.system.tweaksEnabled,
    });
    if (!CLEAN_CAPTURE && settings.system.tweaksEnabled) {
        runAll();
        startObserver();
    }
    // * Auto-open settings (debug) — async after observer start
    if (!CLEAN_CAPTURE && settings.debug.autoOpen) {
        setTimeout(() => {
            try {
                openSettings();
            } catch (e) {
                log.error(SCOPES.BOOT, "autoOpen failed", e);
            }
        }, 300);
    }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", onDCL, { once: true });
} else {
    onDCL();
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Settings-GUI (lazy via GM_registerMenuCommand)
// ─────────────────────────────────────────────────────────────────────────────
// * openSettings/closeSettings from src/lib/app/panel.ts — central panel orchestration.

// * Menu registration — openSettings lazy. Label follows the content locale (German UIs get
//   the German label, everything else English).
GM_registerMenuCommand(locale === "de" ? "Einstellungen" : "Settings", openSettings);

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Global enable/disable + anonymize toggles — dev-only TM-menu entries
// ─────────────────────────────────────────────────────────────────────────────
// * Dev-only: the kill-switch + anonymize TM-menu entries are only visible in the dev-build
//   (build:dev). In prod this block is dead-code-eliminated via the __DEV_CAPTURE__ flag.
// * Rationale: end users control both toggles via the System tab in the settings panel (prod);
//   the TM-menu entries are a convenience for fixture-capture sessions (clean state).
// * The kill-switch state lives in `system.tweaksEnabled` (settings JSON). `setTweaksEnabled`
//   persists immediately (store.save) + applies the effect (observer start/stop, CSS, restoreAll).
// * The anonymize state lives in `system.anonymize`. `setAnonymize` persists + applies.
// * ! Tampermonkey can't update existing command labels — the label reflects the state at
//   registration time; reload the page for the label to flip.

if (__DEV_CAPTURE__) {
    // * Labels reflect the boot snapshot (TM cannot relabel an existing command). The ACTION
    //   reads the live store state, so it flips the current value — not the boot value.
    const tweaksEnabledAtBoot = Boolean(store.getByPath("system.tweaksEnabled"));
    GM_registerMenuCommand(`${tweaksEnabledAtBoot ? "Disable" : "Enable"} Tweaks`, () => {
        const enabled = Boolean(store.getByPath("system.tweaksEnabled"));
        setTweaksEnabled(!enabled);
        alert(
            `Tweaks ${!enabled ? "enabled" : "disabled (clean state)"}. Reload the page for a full clean state + TM-menu label update.`,
        );
    });

    const anonymizeAtBoot = Boolean(store.getByPath("system.anonymize"));
    GM_registerMenuCommand(`${anonymizeAtBoot ? "Disable" : "Enable"} Anonymize`, () => {
        const enabled = Boolean(store.getByPath("system.anonymize"));
        setAnonymize(!enabled);
        alert(`Anonymize ${!enabled ? "enabled" : "disabled"}. Reload the page for TM-menu label update.`);
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// MARK: Dev-only — fixture capture (build:dev only, stripped in prod)
// ─────────────────────────────────────────────────────────────────────────────
// ! Gated by __DEV_CAPTURE__ (compile-time). Static import — YouTube's CSP blocks dynamic
//   import(). In prod the import + this block are dead-code-eliminated (if(false) + unused import).
//
// * Two entry points:
//   1. Auto-start: `npm run fixtures:capture` opens youtube.com/#yt-tweaks-capture=<port>.<token>.
//      The hash is read HERE at document-start (the SPA may rewrite it later); the batch then
//      fetches the catalog from the local ingest server and POSTs every fixture — no file moving.
//   2. TM menu "Capture All Fixtures": manual fallback, embedded catalog + browser downloads
//      (identical to the pre-automation behaviour), used when no ingest server is running.
if (__DEV_CAPTURE__) {
    GM_registerMenuCommand("Capture All Fixtures", () => {
        captureAllSequential().catch((e) => log.error(SCOPES.BOOT, "capture-all failed", e));
    });
    GM_registerMenuCommand("Capture Scene (current page)…", () => {
        captureSceneOnCurrentPage();
    });
    startCaptureFromHash();
}
